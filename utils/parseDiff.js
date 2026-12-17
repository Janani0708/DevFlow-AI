// GitHub gives us the whole patch as one string, but we need structured info:
//- Which lines were added?
//- Which lines were deleted?
//- What are their line numbers?


function parseDiff(patch) {
    const lines = patch.split("\n");

    const additions = [];
    const deletions = [];

    let oldLine = 0;//Track line number in original file 
    let newLine = 0;//Track line number in updated file 

    for (const line of lines) {

        // Identify the beginning of a diff hunk
        const hunkMatch = line.match(
            /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/
        );

        if (hunkMatch) {
            oldLine = Number(hunkMatch[1]);
            newLine = Number(hunkMatch[2]);
            continue;
        }

        // Ignore special diff metadata lines
        if (line.startsWith("\\")) {
            continue;
        }

        // Added line
        if (line.startsWith("+") && !line.startsWith("+++")) {
            additions.push({
                lineNumber: newLine,
                content: line.slice(1)
            });

            newLine++;
        }

        // Deleted line
        else if (line.startsWith("-") && !line.startsWith("---")) {
            deletions.push({
                lineNumber: oldLine,
                content: line.slice(1)
            });

            oldLine++;
        }

        // Unchanged context line
        else if (line.startsWith(" ")) {
            oldLine++;
            newLine++;
        }
    }

    return {
        additions,
        deletions
    };
}

module.exports = parseDiff;
