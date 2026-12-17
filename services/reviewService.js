const parsePrUrl = require("../utils/parsePrUrl");
const parseDiff = require("../utils/parseDiff");
const parseFunctions = require("../utils/parseFunctions");
const analyzeRepositoryDependencies = require("../utils/analyzeRepositoryDependencies");
const buildReviewContext = require("../utils/buildReviewContext");
const buildLlmReviewPrompt = require("../utils/buildLlmReviewPrompt");
const verifyFindings = require("../utils/verifyFindings");
const github = require("./githubService");
const llm = require("./llmService");

const CODE_FILE = /\.(js|jsx|mjs|cjs)$/i;

async function reviewPullRequestUrl(url) {
    const repo = parsePrUrl(url);
    const pullRequest = await github.fetchPullRequest(repo.owner, repo.repo, repo.prNumber);
    const changedFiles = await github.fetchPullRequestFiles(repo.owner, repo.repo, repo.prNumber);
    const repositoryResult = await github.fetchRepositoryJavaScriptFiles(repo.owner, repo.repo, pullRequest.headSha);
    const repositoryFiles = repositoryResult.files;
    const fileMap = new Map(repositoryFiles.map(file => [file.path, file]));
    const changedFunctions = [];
    const changedFileDetails = [];
    const unsupportedFiles = [];

    for (const file of changedFiles) {
        const detail = { ...file, parsedDiff: file.patch ? parseDiff(file.patch) : { additions: [], deletions: [] }, functions: [] };
        changedFileDetails.push(detail);
        if (!CODE_FILE.test(file.filename)) { unsupportedFiles.push(file.filename); continue; }
        if (file.status === "removed") continue; // nothing to map for deleted files
        const sourceFile = fileMap.get(file.filename);
        if (!sourceFile) { unsupportedFiles.push(file.filename); continue; }
        // only added lines matter: they are the ones that exist in the head version
        const changedLines = detail.parsedDiff.additions.map(item => item.lineNumber);
        const functions = parseFunctions(sourceFile.content);
        const matching = new Map();
        for (const line of changedLines) {
            const fn = functions.find(item => line >= item.startLine && line <= item.endLine);
            if (fn) matching.set(fn.name, fn);
        }
        detail.functions = [...matching.values()].map(fn => ({ name: fn.name, startLine: fn.startLine, endLine: fn.endLine }));
        for (const fn of matching.values()) changedFunctions.push({ filePath: file.filename, functionName: fn.name });
    }

    // same function can show up in several hunks, so dedupe by file + name
    const allChangedFunctions = [...new Map(changedFunctions.map(item => [`${item.filePath}::${item.functionName}`, item])).values()];
    const maxChangedFunctions = Number(process.env.MAX_CHANGED_FUNCTIONS || 20);
    const uniqueChangedFunctions = allChangedFunctions.slice(0, maxChangedFunctions);
    let dependencyAnalysis = { totalFilesAnalyzed: repositoryFiles.length, callGraph: {}, reverseCallGraph: {}, callSites: [], impactResults: [], unresolvedImports: [] };
    let contexts = [];
    if (uniqueChangedFunctions.length) {
        dependencyAnalysis = analyzeRepositoryDependencies(repositoryFiles, uniqueChangedFunctions);
        const globalFunctionBudget = Number(process.env.MAX_CONTEXT_FUNCTIONS || 12);
        const globalTokenBudget = Number(process.env.MAX_CONTEXT_TOKENS || 6000);
        const perChangeFunctionBudget = Math.max(1, Math.floor(globalFunctionBudget / uniqueChangedFunctions.length));
        const perChangeTokenBudget = Math.max(300, Math.floor(globalTokenBudget / uniqueChangedFunctions.length));
        contexts = buildReviewContext(repositoryFiles, dependencyAnalysis.impactResults, dependencyAnalysis.callSites, {
            maxFunctions: perChangeFunctionBudget,
            maxTokens: perChangeTokenBudget
        });
    }

    // one prompt section per changed function, joined into a single LLM request
    const promptParts = contexts.map(context => buildLlmReviewPrompt(context).prompt);
    const prompt = promptParts.join("\n\n--- NEXT CHANGED FUNCTION ---\n\n");
    let aiResult = { provider: "not-configured", review: null };
    if (prompt && llm.isConfigured()) aiResult = await llm.reviewPullRequest(prompt);

    const rawFindings = aiResult.review?.findings || [];
    const verification = verifyFindings(rawFindings, repositoryFiles);
    const review = aiResult.review ? {
        ...aiResult.review,
        findings: verification.findings,
        rejectedFindings: verification.rejectedCount,
        verification: { verified: verification.verifiedCount, rejected: verification.rejectedCount }
    } : null;

    return {
        pullRequest,
        changedFiles: changedFileDetails,
        analysis: {
            repositoryFilesAnalyzed: dependencyAnalysis.totalFilesAnalyzed,
            changedFunctions: uniqueChangedFunctions,
            impactResults: dependencyAnalysis.impactResults,
            callSites: dependencyAnalysis.callSites,
            unresolvedImports: dependencyAnalysis.unresolvedImports,
            context: contexts.map(({ evidence, ...summary }) => summary),
            repositoryScanTruncated: repositoryResult.truncated,
            repositoryFilesDiscovered: repositoryResult.totalDiscovered,
            changedFunctionsOmitted: Math.max(0, allChangedFunctions.length - uniqueChangedFunctions.length),
            unsupportedFiles: [...new Set(unsupportedFiles)]
        },
        review,
        ai: { configured: llm.isConfigured(), reviewed: Boolean(aiResult.review), provider: aiResult.provider },
        limitations: [
            ...(!llm.isConfigured() ? ["AI findings are disabled until OPENAI_API_KEY is configured; structural and change-impact analysis is still available."] : []),
            ...(repositoryResult.truncated ? ["Repository scan reached the configured file limit; impact analysis may omit files beyond that limit."] : []),
            ...(allChangedFunctions.length > uniqueChangedFunctions.length ? [`Review context was capped at ${maxChangedFunctions} changed functions; ${allChangedFunctions.length - uniqueChangedFunctions.length} additional changed functions were omitted.`] : []),
            ...(changedFiles.some(file => !file.patch) ? ["GitHub did not provide a patch for one or more changed files; those files could not be mapped to changed functions."] : [])
        ]
    };
}

module.exports = { reviewPullRequestUrl };
