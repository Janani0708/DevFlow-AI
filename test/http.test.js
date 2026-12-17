const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server');

test('health endpoint reports service status without exposing secrets', async () => {
    const server = app.listen(0);
    try {
        const address = server.address();
        const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
        const data = await response.json();
        assert.equal(response.status, 200);
        assert.equal(data.status, 'ok');
        assert.equal(typeof data.aiConfigured, 'boolean');
        assert.equal('apiKey' in data, false);
    } finally { await new Promise(resolve => server.close(resolve)); }
});

test('review endpoint validates input before making external requests', async () => {
    const server = app.listen(0);
    try {
        const address = server.address();
        const response = await fetch(`http://127.0.0.1:${address.port}/api/pr/review`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://example.com/not-a-pr' })
        });
        const data = await response.json();
        assert.equal(response.status, 400);
        assert.match(data.error, /GitHub/);
    } finally { await new Promise(resolve => server.close(resolve)); }
});
