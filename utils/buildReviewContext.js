
const parseFunctions = require("./parseFunctions");

function normalizePath(filePath) {
    return filePath.replace(/\\/g, "/").replace(/^\.\//, "");
}

function buildReviewContext(
    repositoryFiles,
    impactResults,
    callSites = [],
    options = {}
) {
    // Configurable context limits.
    const MAX_FUNCTIONS = options.maxFunctions ?? 12;
    const MAX_TOKENS = options.maxTokens ?? 6000;

    const functionMap = new Map();

    // STEP 1: Index every function in the repository.
    for (const file of repositoryFiles) {

        const filePath = normalizePath(file.path || file.filename);
        const functions = parseFunctions(file.content);

        for (const fn of functions) {

            const functionId = `${filePath}::${fn.name}`;

            functionMap.set(functionId, {
                file: filePath,
                name: fn.name,
                startLine: fn.startLine,
                endLine: fn.endLine,
                code: fn.code
            });
        }
    }

    // STEP 2: Build a reverse dependency map from call sites.
    // This allows us to calculate how far each caller is
    // from the changed function.
    const reverseDependencies = new Map();

    for (const site of callSites) {

        if (!reverseDependencies.has(site.calleeId)) {
            reverseDependencies.set(site.calleeId, []);
        }

        const callers = reverseDependencies.get(site.calleeId);

        if (!callers.includes(site.callerId)) {
            callers.push(site.callerId);
        }
    }

    const reviewContexts = [];

    // STEP 3: Build context for each changed function.
    for (const impact of impactResults) {

        const changedId =
            `${normalizePath(impact.file)}::${impact.changedFunction}`;

        const affectedIds = new Set([
            changedId,
            ...impact.allCallers
        ]);

        // STEP 4: Calculate dependency distance using BFS.
        const distances = new Map();

        distances.set(changedId, 0);

        const queue = [changedId];

        while (queue.length > 0) {

            const currentId = queue.shift();
            const currentDistance = distances.get(currentId);

            const callers =
                reverseDependencies.get(currentId) || [];

            for (const callerId of callers) {

                if (
                    affectedIds.has(callerId) &&
                    !distances.has(callerId)
                ) {

                    distances.set(
                        callerId,
                        currentDistance + 1
                    );

                    queue.push(callerId);
                }
            }
        }

        // STEP 5: Create candidates and assign priorities.
        const candidates = [];

        for (const functionId of affectedIds) {

            const fn = functionMap.get(functionId);

            if (!fn) {
                continue;
            }

            const distance = distances.has(functionId)
                ? distances.get(functionId)
                : Number.MAX_SAFE_INTEGER;

            let role;
            let priority;

            if (functionId === changedId) {

                role = "changed function";
                priority = "highest";

            } else if (distance === 1) {

                role = "direct caller";
                priority = "high";

            } else {

                role = "indirect caller";
                priority = "medium";
            }

            // Approximate token count.
            const estimatedTokens = Math.ceil(
                fn.code.length / 4
            );

            candidates.push({
                functionId,
                role,
                priority,
                dependencyDistance: distance,
                estimatedTokens,
                fn
            });
        }

        // STEP 6: Sort by relevance.
        candidates.sort((a, b) => {

            if (a.dependencyDistance !== b.dependencyDistance) {
                return a.dependencyDistance - b.dependencyDistance;
            }

            return a.functionId.localeCompare(b.functionId);
        });

        // STEP 7: Select functions within context limits.
        const selectedEvidence = [];

        let usedTokens = 0;
        let excludedFunctions = 0;

        for (const candidate of candidates) {

            const isChangedFunction =
                candidate.functionId === changedId;

            const exceedsFunctionLimit =
                selectedEvidence.length >= MAX_FUNCTIONS;

            const exceedsTokenLimit =
                usedTokens + candidate.estimatedTokens > MAX_TOKENS;

            // Never exclude the changed function.
            if (
                !isChangedFunction &&
                (exceedsFunctionLimit || exceedsTokenLimit)
            ) {

                excludedFunctions++;
                continue;
            }

            // Find call sites connecting this function
            // to another function in the affected chain.
            const relevantCallSites = callSites
                .filter(site =>
                    site.callerId === candidate.functionId &&
                    affectedIds.has(site.calleeId)
                )
                .map(site => ({
                    callee: site.callee,
                    calleeFile: site.calleeFile,
                    line: site.line,
                    column: site.column,
                    expression: site.expression
                }));

            selectedEvidence.push({

                functionId: candidate.functionId,

                role: candidate.role,
                priority: candidate.priority,

                dependencyDistance:
                    candidate.dependencyDistance,

                estimatedTokens:
                    candidate.estimatedTokens,

                file: candidate.fn.file,
                functionName: candidate.fn.name,

                startLine: candidate.fn.startLine,
                endLine: candidate.fn.endLine,

                code: candidate.fn.code,

                callSites: relevantCallSites
            });

            usedTokens += candidate.estimatedTokens;
        }

        // STEP 8: Build final review context.
        reviewContexts.push({

            changedFunction: impact.changedFunction,
            changedFile: normalizePath(impact.file),

            totalAffectedFunctions: candidates.length,

            totalEvidenceItems: selectedEvidence.length,

            excludedFunctions,

            totalCallSites: selectedEvidence.reduce(
                (total, item) => total + item.callSites.length,
                0
            ),

            estimatedTokens: usedTokens,

            maxTokens: MAX_TOKENS,

            evidence: selectedEvidence
        });
    }

    return reviewContexts;
}

module.exports = buildReviewContext;
