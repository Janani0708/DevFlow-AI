const test = require('node:test');
const assert = require('node:assert/strict');
const { reviewPullRequestUrl } = require('../services/reviewService');

test('runs a complete PR analysis against a mocked GitHub API snapshot', async () => {
    const originalFetch = global.fetch;
    const source = 'function calculateTotal(price, quantity) {\n  return price + quantity;\n}\n';
    const blob = Buffer.from(source).toString('base64');
    global.fetch = async url => {
        const value = String(url);
        let data;
        if (value.endsWith('/pulls/5')) data = {
            number: 5, title: 'Fix total calculation', body: '', user: { login: 'demo', avatar_url: null }, state: 'open', draft: false,
            html_url: 'https://github.com/acme/shop/pull/5', created_at: '2026-01-01', updated_at: '2026-01-02',
            base: { ref: 'main', sha: 'base123' }, head: { ref: 'fix-total', sha: 'head123' }, additions: 1, deletions: 1, changed_files: 1, commits: 1
        };
        else if (value.includes('/pulls/5/files')) data = [{ filename: 'calculator.js', status: 'modified', additions: 1, deletions: 1, changes: 2, patch: '@@ -1,3 +1,3 @@\n function calculateTotal(price, quantity) {\n-  return price * quantity;\n+  return price + quantity;\n }' }];
        else if (value.endsWith('/git/commits/head123')) data = { tree: { sha: 'tree123' } };
        else if (value.includes('/git/trees/tree123')) data = { truncated: false, tree: [{ type: 'blob', path: 'calculator.js', sha: 'blob123', size: source.length }] };
        else if (value.endsWith('/git/blobs/blob123')) data = { encoding: 'base64', content: blob };
        else throw new Error(`Unexpected mocked GitHub request: ${value}`);
        return { ok: true, status: 200, json: async () => data };
    };
    try {
        const result = await reviewPullRequestUrl('https://github.com/acme/shop/pull/5');
        assert.equal(result.pullRequest.headSha, 'head123');
        assert.equal(result.changedFiles.length, 1);
        assert.deepEqual(result.analysis.changedFunctions, [{ filePath: 'calculator.js', functionName: 'calculateTotal' }]);
        assert.equal(result.analysis.repositoryFilesAnalyzed, 1);
        assert.equal(result.ai.configured, false);
        assert.equal(result.review, null);
    } finally { global.fetch = originalFetch; }
});
