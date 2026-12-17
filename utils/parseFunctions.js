
const Parser = require("tree-sitter");
const JavaScript = require("tree-sitter-javascript");

function parseFunctions(sourceCode) {

    const parser = new Parser();
    parser.setLanguage(JavaScript);

    // Convert source code into AST
    const tree = parser.parse(sourceCode);

    const functions = [];

    // Identify supported function types
    function isFunction(node) {
        return (
            node.type === "function_declaration" ||
            node.type === "arrow_function" ||
            node.type === "function_expression" ||
            node.type === "method_definition"
        );
    }

    // Extract function name
    function getFunctionName(node) {

        const ownName = node.childForFieldName("name");

        const parent = node.parent;
        if (node.type === "method_definition" && parent?.type === "class_body") {
            const classNode = parent.parent;
            const className = classNode?.childForFieldName("name");
            if (className && ownName) return `${className.text}.${ownName.text}`;
        }
        if (ownName) return ownName.text;

        if (parent && parent.type === "variable_declarator") {
            const variableName = parent.childForFieldName("name");
            if (variableName) return variableName.text;
        }
        if (parent && parent.type === "pair") {
            const key = parent.childForFieldName("key");
            if (key) return key.text;
        }
        return "Anonymous function";
    }

    // Extract function information
    function extractFunction(node) {

        const functionName = getFunctionName(node);

        const parameters =
            node.childForFieldName("parameters") ||
            node.childForFieldName("parameter");

        const startLine = node.startPosition.row + 1;

        const endLine = node.endPosition.column === 0
            ? node.endPosition.row
            : node.endPosition.row + 1;

        functions.push({
            name: functionName,
            type: node.type,
            parameters: parameters ? parameters.text : "",
            startLine,
            endLine,
            code: node.text
        });
    }

    // Traverse the AST
    function traverse(node) {

        if (isFunction(node)) {
            extractFunction(node);
        }

        for (let i = 0; i < node.namedChildCount; i++) {
            traverse(node.namedChild(i));
        }
    }

    traverse(tree.rootNode);

    return functions;
}

module.exports = parseFunctions;
