const GITHUB_API = "https://api.github.com";
const REQUEST_TIMEOUT_MS = Number(process.env.GITHUB_TIMEOUT_MS || 15000);

function getHeaders() {
    const headers = {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "DevFlow-AI/1.0"
    };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    return headers;
}

async function githubRequest(url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        const response = await fetch(url, { headers: getHeaders(), signal: controller.signal });
        if (!response.ok) {
            let detail = "GitHub API request failed";
            try { detail = (await response.json()).message || detail; } catch { /* non-JSON error */ }
            const error = new Error(detail);
            error.status = response.status;
            throw error;
        }
        return await response.json();
    } catch (error) {
        if (error.name === "AbortError") throw new Error("GitHub API request timed out. Please retry.");
        throw error;
    } finally {
        clearTimeout(timeout);
    }
}

function mapPullRequest(data) {
    return {
        number: data.number,
        title: data.title,
        body: data.body || "",
        author: data.user?.login || "unknown",
        authorAvatar: data.user?.avatar_url || null,
        state: data.state,
        draft: Boolean(data.draft),
        htmlUrl: data.html_url,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
        baseBranch: data.base.ref,
        headBranch: data.head.ref,
        baseSha: data.base.sha,
        headSha: data.head.sha,
        additions: data.additions,
        deletions: data.deletions,
        changedFiles: data.changed_files,
        commits: data.commits
    };
}

async function fetchPullRequest(owner, repo, prNumber) {
    const data = await githubRequest(`${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}`);
    return mapPullRequest(data);
}

async function fetchPullRequestFiles(owner, repo, prNumber) {
    const allFiles = [];
    for (let page = 1; page <= 10; page += 1) {
        const files = await githubRequest(`${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}/files?per_page=100&page=${page}`);
        allFiles.push(...files);
        if (files.length < 100) return allFiles.map(file => ({
            filename: file.filename,
            status: file.status,
            additions: file.additions,
            deletions: file.deletions,
            changes: file.changes,
            patch: file.patch || null,
            previousFilename: file.previous_filename || null
        }));
    }
    throw new Error("Pull request contains more than 1,000 changed files. Narrow the PR before reviewing.");
}

async function fetchFileContent(owner, repo, filePath, commitSha) {
    const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
    const data = await githubRequest(`${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(commitSha)}`);
    if (data.encoding !== "base64") throw new Error(`Unsupported content encoding for ${filePath}`);
    return { filename: filePath.split("/").pop(), path: filePath, sha: data.sha, content: Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8") };
}

async function fetchRepositoryJavaScriptFiles(owner, repo, commitSha, options = {}) {
    const maxFiles = options.maxFiles || Number(process.env.MAX_REPOSITORY_FILES || 150);
    const commit = await githubRequest(`${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/commits/${encodeURIComponent(commitSha)}`);
    const treeData = await githubRequest(`${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${commit.tree.sha}?recursive=1`);
    if (treeData.truncated) throw new Error("GitHub truncated this repository tree. Repository-wide impact analysis would be incomplete.");
    const allPaths = treeData.tree
        .filter(item => item.type === "blob" && /\.(js|jsx|mjs|cjs)$/.test(item.path))
        .filter(item => !/(^|\/)(node_modules|dist|build|coverage|vendor)\//.test(item.path))
        .filter(item => item.size <= 500000); // skip very large files
    const paths = allPaths.slice(0, maxFiles);
    const files = [];
    const batchSize = 6;
    for (let i = 0; i < paths.length; i += batchSize) {
        const batch = paths.slice(i, i + batchSize);
        const results = await Promise.all(batch.map(async item => {
            const blob = await githubRequest(`${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/blobs/${item.sha}`);
            if (blob.encoding !== "base64") return null;
            return { filename: item.path.split("/").pop(), path: item.path, sha: item.sha, content: Buffer.from(blob.content.replace(/\n/g, ""), "base64").toString("utf8") };
        }));
        files.push(...results.filter(Boolean));
    }
    return { files, truncated: allPaths.length > maxFiles, totalDiscovered: allPaths.length };
}

module.exports = { fetchPullRequest, fetchPullRequestFiles, fetchFileContent, fetchRepositoryJavaScriptFiles };
