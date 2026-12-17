const test = require('node:test');
const assert = require('node:assert/strict');
const parsePrUrl = require('../utils/parsePrUrl');
const parseDiff = require('../utils/parseDiff');
const parseFunctions = require('../utils/parseFunctions');
const analyzeDependencies = require('../utils/analyzeDependencies');
const verifyFindings = require('../utils/verifyFindings');

test('accepts canonical GitHub pull request URLs and ignores query strings', () => {
    assert.deepEqual(parsePrUrl('https://github.com/acme/shop/pull/42?tab=files'), { owner: 'acme', repo: 'shop', prNumber: '42' });
});
test('rejects non-GitHub and non-PR URLs', () => {
    for (const value of ['https://example.com/a/b/pull/1', 'http://github.com/a/b/pull/1', 'https://github.com/a/b/issues/1', 'not a url']) assert.throws(() => parsePrUrl(value));
});
test('parses added and deleted diff lines across multiple hunks', () => {
    const parsed = parseDiff('@@ -1,2 +1,2 @@\n a\n-old\n+new\n@@ -8 +8,2 @@\n+next\n z');
    assert.deepEqual(parsed.additions.map(x => x.lineNumber), [2, 8]);
    assert.deepEqual(parsed.deletions.map(x => x.lineNumber), [2]);
});
test('maps functions and call sites with Tree-sitter', () => {
    const source = 'function compute(x) { return x * 2; }\nfunction run() { return compute(3); }';
    assert.equal(parseFunctions(source).length, 2);
    const result = analyzeDependencies(source);
    assert.equal(result.callSites[0].callee, 'compute');
    assert.equal(result.callSites[0].line, 2);
});
test('rejects unsupported or fabricated AI evidence', () => {
    const files = [{ path: 'src/a.js', content: 'function add(a, b) { return a + b; }' }];
    const result = verifyFindings([
        { file: 'src/a.js', line: 1, evidence: 'return a + b', title: 'Evidence match' },
        { file: 'src/a.js', line: 1, evidence: 'return a - b', title: 'Fabricated evidence' },
        { file: 'missing.js', line: 1, evidence: 'return a + b', title: 'Missing file' }
    ], files);
    assert.equal(result.verifiedCount, 1);
    assert.equal(result.rejectedCount, 2);
});
test('rejects findings whose cited line does not overlap the evidence', () => {
    const source = 'function add(a, b) {\n  return a + b;\n}\n';
    const result = verifyFindings([{ file: 'src/a.js', line: 1, evidence: 'return a + b', title: 'Wrong line' }], [{ path: 'src/a.js', content: source }]);
    assert.equal(result.verifiedCount, 0);
    assert.match(result.rejected[0].reason, /does not overlap/);
});
test('extracts class methods with stable qualified names', () => {
    const source = 'class Cart {\n  total(price, quantity) { return price * quantity; }\n}\n';
    const functions = parseFunctions(source);
    assert.equal(functions.length, 1);
    assert.equal(functions[0].name, 'Cart.total');
    assert.equal(functions[0].startLine, 2);
});
