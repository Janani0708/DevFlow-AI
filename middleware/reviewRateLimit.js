const buckets = new Map();

function reviewRateLimit(options = {}) {
    const windowMs = options.windowMs || Number(process.env.REVIEW_RATE_LIMIT_WINDOW_MS || 600000);
    const max = options.max || Number(process.env.REVIEW_RATE_LIMIT_MAX || 10);
    return (req, res, next) => {
        const now = Date.now();
        const key = req.ip || req.socket.remoteAddress || "unknown";
        let bucket = buckets.get(key);
        if (!bucket || now >= bucket.resetAt) bucket = { count: 0, resetAt: now + windowMs };
        bucket.count += 1;
        buckets.set(key, bucket);
        if (buckets.size > 5000) {
            for (const [address, value] of buckets) if (now >= value.resetAt) buckets.delete(address);
        }
        res.setHeader("RateLimit-Limit", String(max));
        res.setHeader("RateLimit-Remaining", String(Math.max(0, max - bucket.count)));
        res.setHeader("RateLimit-Reset", String(Math.ceil(bucket.resetAt / 1000)));
        if (bucket.count > max) {
            res.setHeader("Retry-After", String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
            return res.status(429).json({ error: "Review limit reached. Please wait before submitting another pull request." });
        }
        return next();
    };
}

module.exports = reviewRateLimit;
