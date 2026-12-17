const $ = selector => document.querySelector(selector);
const form = $("#review-form");
const input = $("#pr-url");
const button = $("#review-btn");
const toast = $("#toast");
let report = null;

function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function showToast(message, success = false) {
    toast.textContent = message;
    toast.className = `toast ${success ? "success" : ""}`;
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.add("hidden"), 5500);
}
function formatNumber(value) { return new Intl.NumberFormat().format(Number(value || 0)); }
function shortSha(value) { return value ? `${value.slice(0, 7)}` : "—"; }
function setLoading(loading) {
    button.disabled = loading;
    button.innerHTML = loading ? '<span class="loading"></span><span>Analyzing…</span>' : '<span>Analyze PR</span><span class="button-arrow">→</span>';
}
function stat(label, value, note) {
    return `<div class="stat-card"><div class="stat-label">${escapeHtml(label)}</div><div class="stat-value">${escapeHtml(value)}</div><div class="stat-note">${escapeHtml(note)}</div></div>`;
}
function renderReport(data) {
    report = data;
    const pr = data.pullRequest;
    const analysis = data.analysis;
    const findings = data.review?.findings || [];
    $("#empty-state").classList.add("hidden");
    $("#how-it-works").classList.add("hidden");
    $("#results").classList.remove("hidden");
    $("#pr-title").textContent = pr.title;
    $("#pr-subtitle").textContent = `#${pr.number} · ${pr.author} · ${pr.baseBranch} ← ${pr.headBranch} · head ${shortSha(pr.headSha)}`;
    $("#pr-open").href = pr.htmlUrl;
    $("#stats-grid").innerHTML = [
        stat("FILES CHANGED", formatNumber(pr.changedFiles), `${formatNumber(pr.additions)} additions · ${formatNumber(pr.deletions)} deletions`),
        stat("FUNCTIONS CHANGED", formatNumber(analysis.changedFunctions.length), "Mapped with Tree-sitter"),
        stat("AFFECTED CALLERS", formatNumber(analysis.impactResults.reduce((sum, item) => sum + item.allCallers.length, 0)), "Direct + indirect impact"),
        stat("VERIFIED FINDINGS", formatNumber(findings.length), data.ai.reviewed ? `${data.review.verification.verified} verified · ${data.review.verification.rejected} rejected` : "AI review not run")
    ].join("");
    $("#finding-count").textContent = findings.length;
    renderOverview(data);
    renderImpact(data);
    renderFiles(data);
    renderFindings(data);
    document.querySelectorAll(".tab").forEach(tab => tab.classList.toggle("active", tab.dataset.tab === "overview"));
    document.querySelectorAll(".tab-panel").forEach(panel => panel.classList.toggle("hidden", panel.id !== "tab-overview"));
    $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
}
function renderOverview(data) {
    const { analysis, ai, limitations } = data;
    const risk = data.review?.riskLevel || "not assessed";
    const riskClass = ["high", "critical"].includes(risk) ? "bad" : risk === "medium" ? "warn" : "good";
    const findings = data.review?.findings || [];
    $("#tab-overview").innerHTML = `
      <div class="panel-card"><div class="panel-title">Review summary</div><div class="impact-row"><div><div class="finding-title">${escapeHtml(data.review?.summary || "Structural analysis completed")}</div><div class="muted">${ai.reviewed ? `AI-assisted review · ${escapeHtml(ai.provider)} · findings verified against source` : ai.configured ? "No changed JavaScript functions were available to send for AI review." : "AI provider not configured. Change-impact analysis is available; add an OpenAI API key to enable AI findings."}</div></div><span class="tag ${riskClass}">${escapeHtml(risk.toUpperCase())}</span></div>
      <div class="badge-row"><span class="tag good">${analysis.repositoryFilesAnalyzed} source files scanned</span><span class="tag">${analysis.callSites.length} resolved call sites</span><span class="tag">${analysis.unresolvedImports.length} unresolved imports</span></div>
      ${limitations.length ? `<ul class="warning-list">${limitations.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : ""}</div>
      <div class="panel-card"><div class="panel-title">Changed function map</div>${analysis.changedFunctions.length ? analysis.changedFunctions.map(fn => `<div class="impact-row"><div><div class="mono">${escapeHtml(fn.functionName)}</div><div class="finding-meta">${escapeHtml(fn.filePath)}</div></div><span class="tag">Changed</span></div>`).join("") : `<div class="empty-panel">No changed JavaScript functions could be mapped. Check whether the PR contains supported source files and available GitHub patches.</div>`}</div>
      <div class="panel-card"><div class="panel-title">Review integrity</div><p class="muted">DevFlow pins analysis to the pull request head commit <span class="mono">${escapeHtml(shortSha(data.pullRequest.headSha))}</span>. AI findings are retained only when the cited file, line, and exact evidence can be matched to that source snapshot. This is a verification layer, not a proof that every possible bug was found.</p></div>`;
}
function renderImpact(data) {
    const items = data.analysis.impactResults;
    $("#tab-impact").innerHTML = items.length ? items.map(item => `<div class="panel-card"><div class="panel-title">${escapeHtml(item.changedFunction)} <span class="tag">${escapeHtml(item.file)}</span></div>${item.directCallers.length ? `<div class="muted">DIRECT CALLERS</div>${item.directCallers.map(id => `<div class="impact-row"><span class="mono">${escapeHtml(id)}</span><span class="tag warn">Direct</span></div>`).join("")}` : `<p class="muted">No direct callers were resolved.</p>`}${item.indirectCallers.length ? `<div class="muted" style="margin-top:12px">INDIRECT CALLERS</div>${item.indirectCallers.map(id => `<div class="impact-row"><span class="mono">${escapeHtml(id)}</span><span class="tag">Indirect</span></div>`).join("")}` : ""}</div>`).join("") : `<div class="panel-card empty-panel">No function-level impact chain was available for this PR.</div>`;
}
function renderFiles(data) {
    $("#tab-files").innerHTML = `<div class="panel-card"><div class="panel-title">${data.changedFiles.length} changed files</div>${data.changedFiles.map(file => `<div class="file-row"><div><div class="mono">${escapeHtml(file.filename)}</div><div class="finding-meta">${escapeHtml(file.status)} · ${file.additions}+ / ${file.deletions}− · ${file.functions.length} mapped function(s)</div></div><span class="tag ${file.status === "removed" ? "bad" : "good"}">${escapeHtml(file.status)}</span></div>`).join("")}</div>`;
}
function renderFindings(data) {
    const findings = data.review?.findings || [];
    const rejected = data.review?.rejectedFindings || 0;
    if (!data.ai.configured) {
        $("#tab-findings").innerHTML = `<div class="panel-card empty-panel">AI findings are not enabled yet. Add <span class="mono">OPENAI_API_KEY</span> to your local <span class="mono">.env</span> file and restart DevFlow AI. Your code is not sent to an AI provider without that configuration.</div>`;
        return;
    }
    if (!data.ai.reviewed) {
        $("#tab-findings").innerHTML = `<div class="panel-card empty-panel">AI was configured but no changed JavaScript functions were available for model review.</div>`;
        return;
    }
    $("#tab-findings").innerHTML = findings.length ? `<div class="panel-card"><div class="panel-title">${findings.length} evidence-verified finding(s)${rejected ? ` · ${rejected} rejected` : ""}</div>${findings.map(finding => `<article class="finding-row"><div style="flex:1"><div class="finding-title">${escapeHtml(finding.title)}</div><div class="finding-meta">${escapeHtml(finding.file)}:${finding.line} · ${escapeHtml(finding.function)}</div><p class="finding-desc">${escapeHtml(finding.description)}</p><div class="code-block">${escapeHtml(finding.evidence)}</div><p class="finding-desc"><b>Impact:</b> ${escapeHtml(finding.impact)}</p></div><span class="tag ${["high", "critical"].includes(finding.severity) ? "bad" : finding.severity === "medium" ? "warn" : "good"}">${escapeHtml(finding.severity)}</span></article>`).join("")}</div>` : `<div class="panel-card empty-panel">No findings passed evidence verification.${rejected ? ` ${rejected} unsupported AI finding(s) were rejected.` : " The model did not report an actionable issue in the supplied evidence."}</div>`;
}

form.addEventListener("submit", async event => {
    event.preventDefault();
    const url = input.value.trim();
    if (!url) return;
    setLoading(true);
    try {
        const response = await fetch("/api/pr/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Review failed");
        renderReport(payload.data);
        showToast("Pull request analysis completed.", true);
    } catch (error) { showToast(error.message || "Unable to analyze this pull request."); }
    finally { setLoading(false); }
});

document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(item => item.classList.toggle("active", item === tab));
    document.querySelectorAll(".tab-panel").forEach(panel => panel.classList.toggle("hidden", panel.id === `tab-${tab.dataset.tab}` ? false : true));
}));

fetch("/api/health").then(response => response.json()).then(data => {
    $("#api-dot").style.background = data.status === "ok" ? "var(--mint)" : "var(--red)";
    $("#api-status").textContent = data.status === "ok" ? "Engine online" : "Engine unavailable";
}).catch(() => { $("#api-status").textContent = "Engine unavailable"; $("#api-dot").style.background = "var(--red)"; });
