require("dotenv").config();
const { reviewPullRequestUrl } = require("../services/reviewService");

async function main() {
    const url = process.argv[2];
    if (!url) {
        console.error("Usage: npm run review -- https://github.com/owner/repository/pull/123");
        process.exitCode = 2;
        return;
    }
    try {
        const report = await reviewPullRequestUrl(url);
        console.log(JSON.stringify(report, null, 2));
        if (report.review?.findings?.some(finding => ["high", "critical"].includes(finding.severity))) process.exitCode = 1;
    } catch (error) {
        console.error(`Review failed: ${error.message}`);
        process.exitCode = 1;
    }
}
main();
