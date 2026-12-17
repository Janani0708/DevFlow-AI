function parsePrUrl(value) {
    if (typeof value !== "string" || value.length > 2048) throw new Error("Please provide a valid GitHub Pull Request URL");
    let parsed;
    try { parsed = new URL(value.trim()); } catch { throw new Error("Please provide a valid GitHub Pull Request URL"); }
    if (parsed.protocol !== "https:" || !["github.com", "www.github.com"].includes(parsed.hostname.toLowerCase()) || parsed.username || parsed.password) {
        throw new Error("Only public GitHub HTTPS pull request URLs are supported");
    }
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length !== 4 || parts[2] !== "pull" || !/^\d+$/.test(parts[3])) throw new Error("URL must look like https://github.com/owner/repository/pull/123");
    const [owner, repo, , prNumber] = parts;
    if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo) || owner === "." || repo === "..") throw new Error("Invalid GitHub owner or repository name");
    return { owner, repo: repo.replace(/\.git$/i, ""), prNumber };
}
module.exports = parsePrUrl;
