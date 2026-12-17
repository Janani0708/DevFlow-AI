
const Parser = require("tree-sitter");
const JavaScript = require("tree-sitter-javascript");

function analyzeDependencies(sourceCode, changedFunction = null) {

    const parser = new Parser();
    parser.setLanguage(JavaScript);

    const tree = parser.parse(sourceCode);

    const functions = [];
    const callGraph = {};
    const reverseCallGraph = {};
    const callSites = [];

    let anonymousCount = 0;

    function isFunction(node) {
        return (
            node.type === "function_declaration" ||
            node.type === "arrow_function" ||
            node.type === "function_expression" ||
            node.type === "method_definition"
        );
    }

    function getFunctionName(node) {

        const nameNode = node.childForFieldName("name");

        const parent = node.parent;
        if (node.type === "method_definition" && parent?.type === "class_body") {
            const classNode = parent.parent;
            const className = classNode?.childForFieldName("name");
            if (className && nameNode) return `${className.text}.${nameNode.text}`;
        }
        if (nameNode) return nameNode.text;

        if (parent && parent.type === "variable_declarator") {
            const variableName = parent.childForFieldName("name");
            if (variableName) return variableName.text;
        }
        if (parent && parent.type === "pair") {
            const key = parent.childForFieldName("key");
            if (key) return key.text;
        }
        anonymousCount++;
        return `Anonymous function ${anonymousCount}`;
    }

    function ensureFunction(name) {

        if (!callGraph[name]) {
            callGraph[name] = [];
        }

        if (!reverseCallGraph[name]) {
            reverseCallGraph[name] = [];
        }
    }

    function traverse(node, currentFunction = null) {

        if (isFunction(node)) {

            currentFunction = getFunctionName(node);

            const parameters =
                node.childForFieldName("parameters") ||
                node.childForFieldName("parameter");

            const endLine = node.endPosition.column === 0
                ? node.endPosition.row
                : node.endPosition.row + 1;

            functions.push({
                name: currentFunction,
                type: node.type,
                parameters: parameters ? parameters.text : "",
                startLine: node.startPosition.row + 1,
                endLine,
                code: node.text
            });

            ensureFunction(currentFunction);
        }

        if (node.type === "call_expression" && currentFunction) {

            const functionNode = node.childForFieldName("function");

            if (functionNode) {

                const callee = functionNode.text;

                ensureFunction(currentFunction);
                ensureFunction(callee);

                if (!callGraph[currentFunction].includes(callee)) {
                    callGraph[currentFunction].push(callee);
                }

                if (!reverseCallGraph[callee].includes(currentFunction)) {
                    reverseCallGraph[callee].push(currentFunction);
                }

                callSites.push({
                    caller: currentFunction,
                    callee,
                    line: node.startPosition.row + 1,
                    column: node.startPosition.column + 1,
                    expression: node.text
                });
            }
        }

        for (let i = 0; i < node.namedChildCount; i++) {
            traverse(node.namedChild(i), currentFunction);
        }
    }

    traverse(tree.rootNode);

    function findAllCallers(functionName) {

        const visited = new Set([functionName]);
        const allCallers = [];

        function explore(currentFunction) {

            const callers = reverseCallGraph[currentFunction] || [];

            for (const caller of callers) {

                if (!visited.has(caller)) {
                    visited.add(caller);
                    allCallers.push(caller);
                    explore(caller);
                }
            }
        }

        explore(functionName);

        return allCallers;
    }

    let impact = null;

    if (changedFunction) {

        const directCallers =
            reverseCallGraph[changedFunction] || [];

        const allCallers = findAllCallers(changedFunction);

        const indirectCallers = allCallers.filter(
            caller => !directCallers.includes(caller)
        );

        impact = {
            changedFunction,
            directCallers,
            indirectCallers,
            allCallers
        };
    }

    return {
        functions,
        callGraph,
        reverseCallGraph,
        callSites,
        impact
    };
}

module.exports = analyzeDependencies;
