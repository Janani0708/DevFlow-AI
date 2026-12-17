require("dotenv").config();
const path = require("node:path");
const express = require("express");
const prRoutes = require("./routes/prRoutes");
const reviewRateLimit = require("./middleware/reviewRateLimit");

const app = express();
const PORT = Number(process.env.PORT || 5000);
const publicDir = path.join(__dirname, "public");

app.disable("x-powered-by");
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
});
app.use(express.json({ limit: "32kb" }));
app.get("/api/health", (req, res) => res.json({ status: "ok", service: "DevFlow AI", version: "1.0.0", aiConfigured: Boolean(process.env.OPENAI_API_KEY) }));
app.use("/api/pr/review", reviewRateLimit());
app.use("/api/pr", prRoutes);
app.use(express.static(publicDir, { extensions: ["html"] }));
app.get("*path", (req, res, next) => {
    if (req.path.startsWith("/api/")) return next();
    return res.sendFile(path.join(publicDir, "index.html"));
});
// Central error handler: turns errors from GitHub / the LLM into clean JSON responses
app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    const isBadJson = error instanceof SyntaxError && error.status === 400;
    let status = 502; // default: something upstream (GitHub / AI provider) failed
    let message = error.message || "Unexpected server error";

    if (isBadJson) {
        status = 400;
        message = "Request body contains invalid JSON";
    } else if (error.status === 401) {
        status = 401;
        message = "GitHub authentication failed. Check GITHUB_TOKEN.";
    } else if (error.status === 404) {
        status = 404;
        message = "Pull request or repository not found, or it is not accessible.";
    } else if (error.status === 403) {
        status = 403;
        if (/rate limit/i.test(error.message)) message = "GitHub API rate limit reached. Add a GITHUB_TOKEN and retry.";
    } else if (error.status === 422 || error.status === 429) {
        status = error.status;
    }

    if (process.env.NODE_ENV !== "test") console.error(`[${new Date().toISOString()}] ${req.method} ${req.path}:`, error.message);
    return res.status(status).json({ error: message });
});

if (require.main === module) {
    const server = app.listen(PORT, () => console.log(`DevFlow AI ready at http://localhost:${PORT}`));
    const shutdown = signal => server.close(() => { console.log(`${signal}: server closed`); process.exit(0); });
    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
}
module.exports = app;
