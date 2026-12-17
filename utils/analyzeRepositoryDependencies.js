
const path = require("path");

const analyzeDependencies = require("./analyzeDependencies");
const parseFunctions = require("./parseFunctions");

function normalizePath(filePath) {
    return path.posix.normalize(filePath.replace(/\\/g, "/"));
}

function resolveModulePath(importerPath, modulePath, fileMap) {

    if (!modulePath.startsWith(".")) {
        return null;
    }

    const directory = path.posix.dirname(importerPath);

    const basePath = normalizePath(
        path.posix.join(directory, modulePath)
    );

    const candidates = [
        basePath,
        `${basePath}.js`,
        `${basePath}.jsx`,
        `${basePath}.mjs`,
        `${basePath}.cjs`,
        `${basePath}/index.js`,
        `${basePath}/index.jsx`,
        `${basePath}/index.mjs`,
        `${basePath}/index.cjs`
    ];

    return candidates.find(candidate => fileMap.has(candidate)) || null;
}


function getImports(sourceCode) {

    const imports = [];

    const importPattern =
        /import\s+(?!type\b)([\s\S]*?)\s+from\s*["']([^"']+)["']/g;

    let match;

    while ((match = importPattern.exec(sourceCode)) !== null) {

        const clause = match[1].trim();
        const modulePath = match[2];

        const namedMatch = clause.match(/\{([^}]+)\}/);
        const namespaceMatch = clause.match(/\*\s+as\s+([A-Za-z_$][\w$]*)/);

        const beforeNamed = clause.split("{")[0]
            .replace(/\*\s+as\s+[A-Za-z_$][\w$]*/, "")
            .replace(/,\s*$/, "")
            .trim();

        if (beforeNamed) {

            const defaultName = beforeNamed.split(",")[0].trim();

            if (/^[A-Za-z_$][\w$]*$/.test(defaultName)) {
                imports.push({
                    modulePath,
                    importedName: "default",
                    localName: defaultName,
                    kind: "default"
                });
            }
        }

        if (namespaceMatch) {
            imports.push({
                modulePath,
                localName: namespaceMatch[1],
                kind: "namespace"
            });
        }

        if (namedMatch) {

            for (const item of namedMatch[1].split(",")) {

                const parts = item.trim().split(/\s+as\s+/);

                const importedName = parts[0]?.trim();
                const localName = (parts[1] || parts[0])?.trim();

                if (importedName && localName) {
                    imports.push({
                        modulePath,
                        importedName,
                        localName,
                        kind: "named"
                    });
                }
            }
        }
    }

    // CommonJS namespace imports.
    const requirePattern =
        /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*["']([^"']+)["']\s*\)/g;

    while ((match = requirePattern.exec(sourceCode)) !== null) {
        imports.push({
            modulePath: match[2],
            localName: match[1],
            kind: "namespace"
        });
    }

    // CommonJS destructured imports.
    const destructuringPattern =
        /(?:const|let|var)\s*\{([^}]+)\}\s*=\s*require\(\s*["']([^"']+)["']\s*\)/g;

    while ((match = destructuringPattern.exec(sourceCode)) !== null) {

        for (const item of match[1].split(",")) {

            const parts = item.trim().split(/\s*:\s*/);

            const importedName = parts[0]?.trim();
            const localName = (parts[1] || parts[0])?.trim();

            if (importedName && localName) {
                imports.push({
                    modulePath: match[2],
                    importedName,
                    localName,
                    kind: "named"
                });
            }
        }
    }

    return imports;
}


function getExports(sourceCode) {

    const exports = new Map();

    const declarationPattern =
        /export\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g;

    let match;

    while ((match = declarationPattern.exec(sourceCode)) !== null) {
        exports.set(match[1], {
            localName: match[1]
        });
    }

    // Named default function or class.
    const namedDefaultPattern =
        /export\s+default\s+(?:async\s+)?(?:function|class)\s+([A-Za-z_$][\w$]*)/g;

    while ((match = namedDefaultPattern.exec(sourceCode)) !== null) {
        exports.set("default", {
            localName: match[1]
        });
    }

    // Default expression.
    const defaultExpressionPattern =
        /export\s+default\s+([A-Za-z_$][\w$]*)\s*;/g;

    while ((match = defaultExpressionPattern.exec(sourceCode)) !== null) {
        exports.set("default", {
            localName: match[1]
        });
    }

    // Named exports and re-exports.
    const exportBlockPattern =
        /export\s*\{([^}]+)\}(?:\s*from\s*["']([^"']+)["'])?/g;

    while ((match = exportBlockPattern.exec(sourceCode)) !== null) {

        const modulePath = match[2] || null;

        for (const item of match[1].split(",")) {

            const parts = item.trim().split(/\s+as\s+/);

            const localName = parts[0]?.trim();
            const exportedName = (parts[1] || parts[0])?.trim();

            if (localName && exportedName) {

                exports.set(
                    exportedName,
                    modulePath
                        ? {
                            reExportModule: modulePath,
                            importedName: localName
                        }
                        : {
                            localName
                        }
                );
            }
        }
    }

    // CommonJS default export.
    const moduleDefaultPattern =
        /module\.exports\s*=\s*([A-Za-z_$][\w$]*)\s*;?/g;

    while ((match = moduleDefaultPattern.exec(sourceCode)) !== null) {
        exports.set("default", {
            localName: match[1]
        });
    }

    // CommonJS named exports.
    const namedCommonJsPattern =
        /(?:module\.exports|exports)\.([A-Za-z_$][\w$]*)\s*=\s*([A-Za-z_$][\w$]*)/g;

    while ((match = namedCommonJsPattern.exec(sourceCode)) !== null) {
        exports.set(match[1], {
            localName: match[2]
        });
    }

    // CommonJS object exports.
    const objectCommonJsPattern =
        /module\.exports\s*=\s*\{([^}]+)\}/g;

    while ((match = objectCommonJsPattern.exec(sourceCode)) !== null) {

        for (const item of match[1].split(",")) {

            const parts = item.trim().split(/\s*:\s*/);

            const exportedName = parts[0]?.trim();
            const localName = (parts[1] || parts[0])?.trim();

            if (
                /^[A-Za-z_$][\w$]*$/.test(exportedName || "") &&
                /^[A-Za-z_$][\w$]*$/.test(localName || "")
            ) {
                exports.set(exportedName, {
                    localName
                });
            }
        }
    }

    return exports;
}


function analyzeRepositoryDependencies(repositoryFiles, changedFunctions) {

    const fileMap = new Map();
    const fileAnalysis = new Map();

    const callGraph = {};
    const reverseCallGraph = {};

    const unresolvedImports = [];
    const callSites = [];

    // STEP 1: Index repository files.
    for (const file of repositoryFiles) {

        const filePath = normalizePath(file.path || file.filename);

        fileMap.set(filePath, {
            ...file,
            path: filePath
        });
    }

    // STEP 2: Parse every repository file.
    for (const [filePath, file] of fileMap) {

        const functions = parseFunctions(file.content);
        const dependencies = analyzeDependencies(file.content);

        fileAnalysis.set(filePath, {
            functions,
            dependencies,
            exports: getExports(file.content),
            imports: getImports(file.content)
        });

        for (const func of functions) {

            const id = `${filePath}::${func.name}`;

            callGraph[id] = [];
            reverseCallGraph[id] = [];
        }
    }

    // STEP 3: Resolve exports, including re-exports.
    function resolveExport(filePath, exportedName, visited = new Set()) {

        const key = `${filePath}::${exportedName}`;

        if (visited.has(key)) {
            return null;
        }

        visited.add(key);

        const analysis = fileAnalysis.get(filePath);

        if (!analysis) {
            return null;
        }

        const entry = analysis.exports.get(exportedName);

        if (!entry) {
            return null;
        }

        if (entry.reExportModule) {

            const targetPath = resolveModulePath(
                filePath,
                entry.reExportModule,
                fileMap
            );

            if (!targetPath) {
                return null;
            }

            return resolveExport(
                targetPath,
                entry.importedName,
                visited
            );
        }

        const targetFunction = analysis.functions.find(
            func => func.name === entry.localName
        );

        if (!targetFunction) {
            return null;
        }

        return {
            filePath,
            functionName: entry.localName
        };
    }

    // STEP 4: Resolve imported names.
    const resolvedImports = new Map();

    for (const [filePath, analysis] of fileAnalysis) {

        const importsForFile = new Map();

        for (const imported of analysis.imports) {

            const targetPath = resolveModulePath(
                filePath,
                imported.modulePath,
                fileMap
            );

            if (!targetPath) {

                unresolvedImports.push({
                    from: filePath,
                    module: imported.modulePath,
                    importedName: imported.importedName || "*",
                    reason: "Module file not found"
                });

                continue;
            }

            if (imported.kind === "namespace") {

                importsForFile.set(imported.localName, {
                    kind: "namespace",
                    targetPath
                });

                continue;
            }

            const target = resolveExport(
                targetPath,
                imported.importedName
            );

            if (!target) {

                unresolvedImports.push({
                    from: filePath,
                    module: imported.modulePath,
                    importedName: imported.importedName,
                    reason: "Export not found or not a detected function"
                });

                continue;
            }

            importsForFile.set(imported.localName, {
                kind: "function",
                targetPath: target.filePath,
                targetName: target.functionName
            });
        }

        resolvedImports.set(filePath, importsForFile);
    }

    // STEP 5: Build cross-file call graph and exact call-site records.
    for (const [filePath, analysis] of fileAnalysis) {

        const imports = resolvedImports.get(filePath);

        for (const call of analysis.dependencies.callSites) {

            const callerId = `${filePath}::${call.caller}`;

            let target = null;

            // Direct imported function call.
            if (imports.has(call.callee)) {

                const imported = imports.get(call.callee);

                if (imported.kind === "function") {
                    target = imported;
                }
            }

            // Namespace call.
            if (!target && call.callee.includes(".")) {

                const [namespaceName, memberName] =
                    call.callee.split(".");

                const imported = imports.get(namespaceName);

                if (
                    imported &&
                    imported.kind === "namespace" &&
                    memberName
                ) {

                    const resolved = resolveExport(
                        imported.targetPath,
                        memberName
                    );

                    if (resolved) {
                        target = {
                            targetPath: resolved.filePath,
                            targetName: resolved.functionName
                        };
                    }
                }
            }

            // Local function call.
            if (!target) {

                const localFunction = analysis.functions.find(
                    func => func.name === call.callee
                );

                if (localFunction) {
                    target = {
                        targetPath: filePath,
                        targetName: call.callee
                    };
                }
            }

            if (!target) {
                continue;
            }

            const calleeId =
                `${target.targetPath}::${target.targetName}`;

            if (!callGraph[callerId]) {
                callGraph[callerId] = [];
            }

            if (!reverseCallGraph[calleeId]) {
                reverseCallGraph[calleeId] = [];
            }

            if (!callGraph[callerId].includes(calleeId)) {
                callGraph[callerId].push(calleeId);
            }

            if (!reverseCallGraph[calleeId].includes(callerId)) {
                reverseCallGraph[calleeId].push(callerId);
            }

            // Preserve every resolved call site.
            callSites.push({
                callerId,
                calleeId,

                caller: call.caller,
                callee: target.targetName,

                callerFile: filePath,
                calleeFile: target.targetPath,

                line: call.line,
                column: call.column,
                expression: call.expression
            });
        }
    }

    // STEP 6: Find direct and indirect callers.
    function findAllCallers(functionId) {

        const visited = new Set([functionId]);
        const result = [];

        function explore(currentId) {

            for (const caller of reverseCallGraph[currentId] || []) {

                if (!visited.has(caller)) {

                    visited.add(caller);
                    result.push(caller);

                    explore(caller);
                }
            }
        }

        explore(functionId);

        return result;
    }

    // STEP 7: Calculate impact for changed functions.
    const impactResults = [];

    for (const changed of changedFunctions) {

        const changedId =
            `${normalizePath(changed.filePath)}::${changed.functionName}`;

        const directCallers = reverseCallGraph[changedId] || [];

        const allCallers = findAllCallers(changedId);

        const indirectCallers = allCallers.filter(
            caller => !directCallers.includes(caller)
        );

        impactResults.push({
            changedFunction: changed.functionName,
            file: normalizePath(changed.filePath),
            directCallers,
            indirectCallers,
            allCallers
        });
    }

    return {
        totalFilesAnalyzed: fileMap.size,
        callGraph,
        reverseCallGraph,
        callSites,
        impactResults,
        unresolvedImports
    };
}

module.exports = analyzeRepositoryDependencies;
