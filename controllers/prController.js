const parsePrUrl = require("../utils/parsePrUrl");
const { fetchPullRequest, fetchPullRequestFiles } = require("../services/githubService");
const parseDiff = require("../utils/parseDiff");
const { reviewPullRequestUrl } = require("../services/reviewService");

function getUrl(req) { return req.query.url || req.body?.url; }
function badRequest(res, error) { return res.status(400).json({ error: error.message }); }

async function getPullRequest(req, res, next) {
    const url = getUrl(req);
    if (!url) return res.status(400).json({ error: "Please provide a GitHub Pull Request URL" });
    let info;
    try { info = parsePrUrl(url); } catch (error) { return badRequest(res, error); }
    try { return res.json({ data: await fetchPullRequest(info.owner, info.repo, info.prNumber) }); }
    catch (error) { return next(error); }
}

async function getPullRequestFiles(req, res, next) {
    const url = getUrl(req);
    if (!url) return res.status(400).json({ error: "Please provide a GitHub Pull Request URL" });
    let info;
    try { info = parsePrUrl(url); } catch (error) { return badRequest(res, error); }
    try {
        const files = await fetchPullRequestFiles(info.owner, info.repo, info.prNumber);
        return res.json({ data: files.map(file => ({ ...file, parsedDiff: file.patch ? parseDiff(file.patch) : { additions: [], deletions: [] } })) });
    } catch (error) { return next(error); }
}

async function reviewPullRequest(req, res, next) {
    const url = getUrl(req);
    if (!url) return res.status(400).json({ error: "Please provide a GitHub Pull Request URL" });
    try { parsePrUrl(url); } catch (error) { return badRequest(res, error); }
    try { return res.json({ data: await reviewPullRequestUrl(url) }); }
    catch (error) { return next(error); }
}

module.exports = { getPullRequest, getPullRequestFiles, reviewPullRequest };
