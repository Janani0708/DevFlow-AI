
const assert = require("assert");

const analyzeRepositoryDependencies =
    require("../../utils/analyzeRepositoryDependencies");

const buildReviewContext =
    require("../../utils/buildReviewContext");

// Three files representing a real dependency chain.
const repositoryFiles = [
    {
        path: "tax.js",
        content: `
export function calculateTax(amount) {
    return amount * 0.18;
}
`
    },
    {
        path: "calculator.js",
        content: `
import { calculateTax } from "./tax";

export function calculateTotal(amount) {
    return amount + calculateTax(amount);
}
`
    },
    {
        path: "checkout.js",
        content: `
import { calculateTotal } from "./calculator";

export function checkout(amount) {
    return calculateTotal(amount);
}
`
    }
];

// Treat calculateTax as the changed function.
const changedFunctions = [
    {
        filePath: "tax.js",
        functionName: "calculateTax"
    }
];

console.log("\n===== DAY 12: CROSS-FILE CALL-SITE TEST =====");

// STEP 1: Analyze the repository.
const analysis = analyzeRepositoryDependencies(
    repositoryFiles,
    changedFunctions
);

console.log("\nFiles analyzed:", analysis.totalFilesAnalyzed);

// STEP 2: Verify repository analysis.
assert.strictEqual(analysis.totalFilesAnalyzed, 3);

const taxId = "tax.js::calculateTax";
const calculatorId = "calculator.js::calculateTotal";
const checkoutId = "checkout.js::checkout";

// STEP 3: Verify dependency relationships.
assert(
    analysis.callGraph[calculatorId].includes(taxId),
    "calculateTotal must call calculateTax"
);

assert(
    analysis.callGraph[checkoutId].includes(calculatorId),
    "checkout must call calculateTotal"
);

// STEP 4: Verify direct and indirect callers.
const impact = analysis.impactResults[0];

assert(
    impact.directCallers.includes(calculatorId),
    "calculateTotal must be a direct caller"
);

assert(
    impact.indirectCallers.includes(checkoutId),
    "checkout must be an indirect caller"
);

console.log("\nDirect callers:", impact.directCallers);
console.log("Indirect callers:", impact.indirectCallers);

// STEP 5: Verify exact call-site records.
assert.strictEqual(
    analysis.callSites.length,
    2,
    "Expected exactly two resolved cross-file call sites"
);

const taxCallSite = analysis.callSites.find(
    site => site.callerId === calculatorId
);

const calculatorCallSite = analysis.callSites.find(
    site => site.callerId === checkoutId
);

assert(taxCallSite, "Missing calculateTax call-site record");
assert(calculatorCallSite, "Missing calculateTotal call-site record");

assert.strictEqual(taxCallSite.calleeId, taxId);
assert.strictEqual(calculatorCallSite.calleeId, calculatorId);

for (const site of analysis.callSites) {
    assert(site.line > 0, "Call-site line must be positive");
    assert(site.column > 0, "Call-site column must be positive");
    assert(site.expression, "Call-site expression must exist");
    assert(site.callerFile, "Caller file must exist");
    assert(site.calleeFile, "Callee file must exist");
}

console.log("\nCall-site records:");
console.log(JSON.stringify(analysis.callSites, null, 2));

// STEP 6: Build review context with call-site evidence.
const reviewContexts = buildReviewContext(
    repositoryFiles,
    analysis.impactResults,
    analysis.callSites
);

assert.strictEqual(reviewContexts.length, 1);

const context = reviewContexts[0];

assert.strictEqual(
    context.totalEvidenceItems,
    3,
    "Expected changed function and two affected callers"
);

assert.strictEqual(
    context.totalCallSites,
    2,
    "Expected two relevant call sites in review context"
);

// STEP 7: Verify evidence for each function.
const calculatorEvidence = context.evidence.find(
    item => item.functionName === "calculateTotal"
);

const checkoutEvidence = context.evidence.find(
    item => item.functionName === "checkout"
);

const taxEvidence = context.evidence.find(
    item => item.functionName === "calculateTax"
);

assert(calculatorEvidence, "Missing calculateTotal evidence");
assert(checkoutEvidence, "Missing checkout evidence");
assert(taxEvidence, "Missing calculateTax evidence");

assert.strictEqual(calculatorEvidence.callSites.length, 1);
assert.strictEqual(checkoutEvidence.callSites.length, 1);

console.log("\nReview context:");
console.log(JSON.stringify(context, null, 2));

console.log("\n======================================");
console.log("DAY 12 CROSS-FILE TEST PASSED!");
console.log("======================================");
