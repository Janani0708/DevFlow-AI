
const assert = require("node:assert/strict");

const analyzeRepositoryDependencies =
    require("../../utils/analyzeRepositoryDependencies");

const repositoryFiles = [

    // Named export
    {
        path: "tax.js",
        content: `
export function calculateTax(amount) {
    return amount * 0.18;
}
`
    },

    // Named import with alias + default export
    {
        path: "calculator.js",
        content: `
import { calculateTax as tax } from "./tax";

export default function calculateTotal(price, quantity) {
    const subtotal = price * quantity;
    const taxAmount = tax(subtotal);
    return subtotal + taxAmount;
}
`
    },

    // Default import
    {
        path: "checkout.js",
        content: `
import calculateTotal from "./calculator";

export function checkout() {
    return calculateTotal(100, 2);
}
`
    },

    // CommonJS named export
    {
        path: "legacyTax.cjs",
        content: `
function calculateLegacyTax(amount) {
    return amount * 0.10;
}

module.exports = { calculateLegacyTax };
`
    },

    // CommonJS destructured import
    {
        path: "legacyCheckout.cjs",
        content: `
const { calculateLegacyTax: tax } = require("./legacyTax");

function legacyCheckout() {
    return tax(100);
}
`
    }
];

const changedFunctions = [
    {
        filePath: "tax.js",
        functionName: "calculateTax"
    },
    {
        filePath: "legacyTax.cjs",
        functionName: "calculateLegacyTax"
    }
];

console.log("\n===== DAY 9 MODULE RESOLUTION TEST =====");

const result = analyzeRepositoryDependencies(
    repositoryFiles,
    changedFunctions
);

console.log("\nCROSS-FILE CALL GRAPH:");
console.log(JSON.stringify(result.callGraph, null, 2));

console.log("\nCHANGE IMPACT:");

for (const impact of result.impactResults) {

    console.log("\nChanged:", impact.changedFunction);
    console.log("File:", impact.file);
    console.log("Direct:", impact.directCallers);
    console.log("Indirect:", impact.indirectCallers);
    console.log("All callers:", impact.allCallers);
}

// Verify named import, alias and default import chain.
assert.deepEqual(
    result.impactResults[0].directCallers,
    ["calculator.js::calculateTotal"]
);

assert.deepEqual(
    result.impactResults[0].indirectCallers,
    ["checkout.js::checkout"]
);

// Verify CommonJS destructured import.
assert.deepEqual(
    result.impactResults[1].directCallers,
    ["legacyCheckout.cjs::legacyCheckout"]
);

assert.equal(result.unresolvedImports.length, 0);

console.log("\nAll module resolution assertions passed!");
console.log("===== DAY 9 TEST COMPLETED =====");
