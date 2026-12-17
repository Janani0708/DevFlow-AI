
const analyze = require("../../utils/analyzeDependencies");

const source = `
function calculateTotal(price, quantity) {
    return price * quantity;
}

function checkout() {
    const total = calculateTotal(100, 2);
    return total;
}
`;

const result = analyze(source);

console.log("\n===== CALL-SITE ANALYSIS =====");

console.log(
    JSON.stringify(result.callSites, null, 2)
);

const site = result.callSites.find(
    item => item.callee === "calculateTotal"
);

if (!site) {
    throw new Error("calculateTotal call site not found");
}

if (site.line !== 7) {
    throw new Error(`Wrong line number: ${site.line}`);
}

if (site.column !== 19) {
    throw new Error(`Wrong column: ${site.column}`);
}

if (site.expression !== "calculateTotal(100, 2)") {
    throw new Error("Incorrect call expression");
}

console.log("\nDAY 11 CALL-SITE TEST PASSED!");
