
const assert = require("assert");

const analyzeRepositoryDependencies =
    require("../../utils/analyzeRepositoryDependencies");

const buildReviewContext =
    require("../../utils/buildReviewContext");

// Generate a function with a predictable amount of code.
function createFunction(name, body) {
    return `
export function ${name}(amount) {
    ${body}
}
`;
}

const repositoryFiles = [
    {
        path: "tax.js",
        content: createFunction(
            "calculateTax",
            "return amount * 0.18;"
        )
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
    },
    {
        path: "audit.js",
        content: `
import { checkout } from "./checkout";

export function auditPayment(amount) {
    return checkout(amount);
}
`
    }
];

const changedFunctions = [
    {
        filePath: "tax.js",
        functionName: "calculateTax"
    }
];

console.log("\n===== DAY 14: CONTEXT BUDGET STRESS TEST =====");

// STEP 1: Analyze the repository.
const analysis = analyzeRepositoryDependencies(
    repositoryFiles,
    changedFunctions
);

assert.strictEqual(analysis.totalFilesAnalyzed, 4);

console.log("\nRepository files:", analysis.totalFilesAnalyzed);

// STEP 2: Test function-count limit.
console.log("\n===== TEST 1: FUNCTION LIMIT =====");

const functionLimitedContext = buildReviewContext(
    repositoryFiles,
    analysis.impactResults,
    analysis.callSites,
    {
        maxFunctions: 2,
        maxTokens: 6000
    }
)[0];

assert.strictEqual(functionLimitedContext.totalEvidenceItems, 2);
assert.strictEqual(functionLimitedContext.excludedFunctions, 2);

assert.strictEqual(
    functionLimitedContext.evidence[0].functionName,
    "calculateTax"
);

assert.strictEqual(
    functionLimitedContext.evidence[1].functionName,
    "calculateTotal"
);

console.log("Selected functions:",
    functionLimitedContext.evidence.map(item => item.functionName)
);

console.log("Excluded functions:",
    functionLimitedContext.excludedFunctions
);

// STEP 3: Test token-count limit.
console.log("\n===== TEST 2: TOKEN LIMIT =====");

const tokenLimitedContext = buildReviewContext(
    repositoryFiles,
    analysis.impactResults,
    analysis.callSites,
    {
        maxFunctions: 12,
        maxTokens: 20
    }
)[0];

assert(
    tokenLimitedContext.estimatedTokens <= 20,
    "Selected context should remain within the token budget"
);

assert.strictEqual(
    tokenLimitedContext.evidence[0].functionName,
    "calculateTax"
);

console.log("Estimated tokens:",
    tokenLimitedContext.estimatedTokens
);

console.log("Selected functions:",
    tokenLimitedContext.evidence.map(item => item.functionName)
);

console.log("Excluded functions:",
    tokenLimitedContext.excludedFunctions
);

// STEP 4: Test that changed function is never excluded.
console.log("\n===== TEST 3: CHANGED FUNCTION PROTECTION =====");

const protectedContext = buildReviewContext(
    repositoryFiles,
    analysis.impactResults,
    analysis.callSites,
    {
        maxFunctions: 0,
        maxTokens: 1
    }
)[0];

assert.strictEqual(
    protectedContext.totalEvidenceItems,
    1,
    "Changed function must always be included"
);

assert.strictEqual(
    protectedContext.evidence[0].functionName,
    "calculateTax"
);

console.log(
    "Changed function retained:",
    protectedContext.evidence[0].functionName
);

console.log(
    "Estimated tokens:",
    protectedContext.estimatedTokens
);

// STEP 5: Test normal selection.
console.log("\n===== TEST 4: NORMAL SELECTION =====");

const normalContext = buildReviewContext(
    repositoryFiles,
    analysis.impactResults,
    analysis.callSites,
    {
        maxFunctions: 12,
        maxTokens: 6000
    }
)[0];

assert.strictEqual(normalContext.totalEvidenceItems, 4);
assert.strictEqual(normalContext.excludedFunctions, 0);
assert.strictEqual(normalContext.totalCallSites, 3);

console.log(
    "Selected functions:",
    normalContext.evidence.map(item => item.functionName)
);

console.log(
    "Relevant call sites:",
    normalContext.totalCallSites
);

// FINAL RESULT.
console.log("\n======================================");
console.log("DAY 14 CONTEXT BUDGET TESTS PASSED!");
console.log("======================================");
