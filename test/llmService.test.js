const test = require('node:test');
const assert = require('node:assert/strict');
const llm = require('../services/llmService');

test('uses structured JSON mode and validates provider response', async () => {
    const previousKey = process.env.OPENAI_API_KEY;
    const previousFetch = global.fetch;
    process.env.OPENAI_API_KEY = 'test-key';
    let requestBody;
    global.fetch = async (url, options) => {
        assert.match(String(url), /chat\/completions$/);
        requestBody = JSON.parse(options.body);
        return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ summary: 'No actionable issues found.', riskLevel: 'low', findings: [] }) } }] }) };
    };
    try {
        const result = await llm.reviewPullRequest('Review the provided evidence.');
        assert.equal(result.review.riskLevel, 'low');
        assert.equal(requestBody.response_format.type, 'json_object');
        assert.equal(requestBody.temperature, 0);
    } finally {
        global.fetch = previousFetch;
        if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
        else process.env.OPENAI_API_KEY = previousKey;
    }
});

test('rejects malformed provider findings', async () => {
    const previousKey = process.env.OPENAI_API_KEY;
    const previousFetch = global.fetch;
    process.env.OPENAI_API_KEY = 'test-key';
    global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ summary: 'bad', riskLevel: 'low', findings: [{ title: 'x' }] }) } }] }) });
    try { await assert.rejects(() => llm.reviewPullRequest('test'), /expected review structure/); }
    finally {
        global.fetch = previousFetch;
        if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
        else process.env.OPENAI_API_KEY = previousKey;
    }
});
