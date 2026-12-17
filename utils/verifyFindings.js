function normalizeWithOffsets(source) {
    let normalized = "";
    const offsets = [];
    let inWhitespace = false;
    for (let index = 0; index < source.length; index += 1) {
        const char = source[index];
        if (/\s/.test(char)) {
            if (!inWhitespace) {
                normalized += " ";
                offsets.push(index);
            }
            inWhitespace = true;
        } else {
            normalized += char;
            offsets.push(index);
            inWhitespace = false;
        }
    }
    return { normalized, offsets };
}

function verifyFindings(findings, repositoryFiles) {
    const sourceByPath = new Map(repositoryFiles.map(file => [String(file.path || file.filename).replace(/\\/g, "/").replace(/^\.\//, ""), file.content]));
    const verified = [];
    const rejected = [];
    for (const finding of findings || []) {
        const file = String(finding.file || "").replace(/\\/g, "/").replace(/^\.\//, "");
        const source = sourceByPath.get(file);
        const line = Number(finding.line);
        if (typeof source !== "string") { rejected.push({ finding, reason: "Referenced file is not present in the analyzed snapshot" }); continue; }
        if (!Number.isInteger(line) || line < 1) { rejected.push({ finding, reason: "Finding line is invalid" }); continue; }
        const lines = source.split(/\r?\n/);
        if (line > lines.length) { rejected.push({ finding, reason: "Finding line is outside the file" }); continue; }
        const evidence = String(finding.evidence || "").trim();
        if (evidence.length < 3) { rejected.push({ finding, reason: "Finding does not include concrete evidence" }); continue; }
        const sourceMap = normalizeWithOffsets(source);
        const evidenceNormalized = evidence.replace(/\s+/g, " ").trim();
        const matchAt = sourceMap.normalized.indexOf(evidenceNormalized);
        if (matchAt < 0) { rejected.push({ finding, reason: "Quoted evidence does not exactly match the analyzed source" }); continue; }
        const originalStart = sourceMap.offsets[matchAt];
        const originalEnd = sourceMap.offsets[Math.min(matchAt + evidenceNormalized.length - 1, sourceMap.offsets.length - 1)];
        const evidenceStartLine = source.slice(0, originalStart).split(/\r?\n/).length;
        const evidenceEndLine = source.slice(0, originalEnd).split(/\r?\n/).length;
        if (line < evidenceStartLine || line > evidenceEndLine) { rejected.push({ finding, reason: `Cited line ${line} does not overlap the quoted evidence at lines ${evidenceStartLine}-${evidenceEndLine}` }); continue; }
        verified.push({ ...finding, file, line, verified: true, sourceLine: lines[line - 1] });
    }
    return { findings: verified, rejected, verifiedCount: verified.length, rejectedCount: rejected.length };
}

module.exports = verifyFindings;
