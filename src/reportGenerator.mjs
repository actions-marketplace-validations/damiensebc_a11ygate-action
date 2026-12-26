/**
 * A11yGate Executive VPAT / EU EN 301 549 / US ADA Title II Report Generators.
 * Zero-dependency ESM producing client-ready Markdown & print-to-PDF HTML reports.
 */

function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const CRITERIA_CATALOG = [
  { ruleId: "WCAG-1.1.1-IMG-ALT", criterion: "1.1.1 Non-text Content (A)", en301549: "9.1.1.1" },
  { ruleId: "WCAG-1.3.1-INPUT-LABEL", criterion: "1.3.1 Info & Relationships — Inputs (A)", en301549: "9.1.3.1" },
  { ruleId: "WCAG-1.3.1-HEADING-ORDER", criterion: "1.3.1 Info & Relationships — Headings (A)", en301549: "9.1.3.1" },
  { ruleId: "WCAG-1.4.3-COLOR-CONTRAST", criterion: "1.4.3 Contrast Minimum (AA)", en301549: "9.1.4.3" },
  { ruleId: "WCAG-1.4.4-VIEWPORT-ZOOM", criterion: "1.4.4 Resize Text / Zoom (AA)", en301549: "9.1.4.4" },
  { ruleId: "WCAG-2.1.1-NONINTERACTIVE-CLICK", criterion: "2.1.1 Keyboard Accessible (A)", en301549: "9.2.1.1" },
  { ruleId: "WCAG-2.4.2-DOC-TITLE", criterion: "2.4.2 Page Titled (A)", en301549: "9.2.4.2" },
  { ruleId: "WCAG-2.4.3-POSITIVE-TABINDEX", criterion: "2.4.3 Focus Order (A)", en301549: "9.2.4.3" },
  { ruleId: "WCAG-2.4.4-LINK-NAME", criterion: "2.4.4 Link Purpose (A)", en301549: "9.2.4.4" },
  { ruleId: "WCAG-2.4.7-FOCUS-OUTLINE-REMOVED", criterion: "2.4.7 Focus Visible (AA)", en301549: "9.2.4.7" },
  { ruleId: "WCAG-3.1.1-HTML-LANG", criterion: "3.1.1 Language of Page (A)", en301549: "9.3.1.1" },
  { ruleId: "WCAG-4.1.2-BUTTON-NAME", criterion: "4.1.2 Name, Role, Value (A)", en301549: "9.4.1.2" },
];

export function generateMarkdownAuditReport(
  scanSummary,
  { projectName = "Web Application", clientName = "Internal Audit", licenseTier = "solo" } = {}
) {
  const s = scanSummary || {};
  const counts = s.countsBySeverity || { critical: 0, serious: 0, moderate: 0 };
  const byRule = s.countsByRule || {};
  const lines = [
    `# Accessibility Conformance Report (VPAT / EN 301 549 / ADA Title II)`,
    "",
    `- **Project:** ${projectName}`,
    `- **Client / Organization:** ${clientName}`,
    `- **Generated:** ${s.scannedAt || new Date().toISOString()}`,
    `- **License Tier:** ${String(licenseTier).toUpperCase()}`,
    `- **Files Scanned:** ${s.filesScanned ?? 0} (of ${s.filesDiscovered ?? s.filesScanned ?? 0})`,
    `- **Readiness Score:** **${s.score ?? 100}/100**`,
    `- **EU EAA (EN 301 549) Status:** ${s.eaaCompliant ? "SUPPORTS (Static Checks)" : "PARTIALLY SUPPORTS — Remediation Required"}`,
    `- **US DOJ ADA Title II (28 CFR Part 35) Status:** ${s.adaTitleIICompliant ? "SUPPORTS (Static Checks)" : "PARTIALLY SUPPORTS — Remediation Required"}`,
    "",
    "## Executive Severity Summary",
    "",
    "| Critical | Serious | Moderate | Total Violations |",
    "| :-: | :-: | :-: | :-: |",
    `| ${counts.critical || 0} | ${counts.serious || 0} | ${counts.moderate || 0} | ${s.totalIssues || 0} |`,
    "",
    "## WCAG 2.2 AA & EN 301 549 Conformance Matrix",
    "",
    "| WCAG Criterion | EN 301 549 Clause | Status | Static Findings |",
    "| :--- | :-: | :--- | :-: |",
  ];

  for (const row of CRITERIA_CATALOG) {
    const n = byRule[row.ruleId] || 0;
    const status = n === 0 ? "Supports" : "Does Not Support";
    lines.push(`| ${row.criterion} | ${row.en301549} | ${status} | ${n} |`);
  }

  lines.push("", "## Detailed Findings & Remediation Guidance", "");
  const issues = Array.isArray(s.issues) ? s.issues : [];
  if (issues.length === 0) {
    lines.push("Zero static WCAG 2.2 AA violations detected.");
  } else {
    lines.push("| Severity | Rule | Location | Message | Recommended Fix |");
    lines.push("| :--- | :--- | :--- | :--- | :--- |");
    for (const i of issues) {
      const msg = String(i.message || "").replace(/\|/g, "\\|");
      const fix = String(i.fix || "").replace(/\|/g, "\\|");
      lines.push(`| \`${i.severity}\` | \`${i.ruleId}\` | \`${i.filePath}:${i.line}\` | ${msg} | ${fix} |`);
    }
  }

  lines.push(
    "",
    "---",
    "_Note: Automated static analysis covers code-level WCAG 2.2 / EN 301 549 / ADA Title II defects and should be paired with manual screen-reader & keyboard walkthroughs for formal legal certification._"
  );
  return `${lines.join("\n")}\n`;
}

export function generateHtmlVpatReport(
  scanSummary,
  { projectName = "Web Application", clientName = "Internal Audit", licenseTier = "solo" } = {}
) {
  const s = scanSummary || {};
  const counts = s.countsBySeverity || { critical: 0, serious: 0, moderate: 0 };
  const byRule = s.countsByRule || {};
  const issues = Array.isArray(s.issues) ? s.issues : [];

  const matrixRows = CRITERIA_CATALOG.map((row) => {
    const n = byRule[row.ruleId] || 0;
    const badge = n === 0 ? `<span class="ok">Supports</span>` : `<span class="fail">Needs Fix (${n})</span>`;
    return `<tr><td>${escHtml(row.criterion)}</td><td>${escHtml(row.en301549)}</td><td>${badge}</td></tr>`;
  }).join("\n");

  const issueRows = issues.length
    ? issues
        .map(
          (i) =>
            `<tr><td><span class="sev sev-${escHtml(i.severity)}">${escHtml(i.severity)}</span></td><td><code>${escHtml(i.ruleId)}</code></td><td><code>${escHtml(i.filePath)}:${escHtml(i.line)}</code></td><td>${escHtml(i.message)}</td><td>${escHtml(i.fix)}</td></tr>`
        )
        .join("\n")
    : `<tr><td colspan="5">Zero static WCAG 2.2 AA violations detected.</td></tr>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>VPAT / EN 301 549 Report — ${escHtml(projectName)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111827; max-width: 980px; margin: 0 auto; padding: 32px; line-height: 1.45; }
  header { border-bottom: 3px solid #0f172a; padding-bottom: 16px; margin-bottom: 24px; }
  h1 { margin: 0 0 6px; font-size: 24px; }
  .meta { color: #475569; font-size: 13px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 20px 0; }
  .card { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; }
  .card .num { font-size: 28px; font-weight: 700; }
  .card .lbl { font-size: 12px; color: #475569; text-transform: uppercase; letter-spacing: 0.04em; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0 28px; font-size: 13px; }
  th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; vertical-align: top; }
  th { background: #0f172a; color: #fff; }
  .ok { color: #065f46; background: #d1fae5; padding: 2px 8px; border-radius: 99px; font-weight: 600; }
  .fail { color: #991b1b; background: #fee2e2; padding: 2px 8px; border-radius: 99px; font-weight: 600; }
  .sev { text-transform: uppercase; font-size: 11px; font-weight: 700; padding: 2px 6px; border-radius: 4px; }
  .sev-critical { background: #fee2e2; color: #991b1b; }
  .sev-serious { background: #ffedd5; color: #9a3412; }
  .sev-moderate { background: #fef3c7; color: #92400e; }
  footer { font-size: 12px; color: #64748b; border-top: 1px solid #cbd5e1; padding-top: 12px; }
  @media print { body { padding: 12px; } }
</style>
</head>
<body>
<header>
  <h1>Accessibility Conformance Report (VPAT / EN 301 549 / ADA Title II)</h1>
  <div class="meta">Project: <strong>${escHtml(projectName)}</strong> | Client: <strong>${escHtml(clientName)}</strong> | Generated: ${escHtml(s.scannedAt || new Date().toISOString())} | Tier: ${escHtml(String(licenseTier).toUpperCase())}</div>
</header>
<section class="grid">
  <div class="card"><div class="lbl">Readiness Score</div><div class="num">${escHtml(s.score ?? 100)}/100</div></div>
  <div class="card"><div class="lbl">Critical</div><div class="num">${escHtml(counts.critical || 0)}</div></div>
  <div class="card"><div class="lbl">Serious</div><div class="num">${escHtml(counts.serious || 0)}</div></div>
  <div class="card"><div class="lbl">Moderate</div><div class="num">${escHtml(counts.moderate || 0)}</div></div>
</section>
<h2>Standards Mapping (WCAG 2.2 AA &amp; EU EN 301 549 Chapters 9/11)</h2>
<p><strong>EU EAA Status:</strong> ${s.eaaCompliant ? "Supports (static checks passed)" : "Partially Supports — remediation required"} &nbsp;|&nbsp; <strong>US ADA Title II (28 CFR Part 35):</strong> ${s.adaTitleIICompliant ? "Supports (static checks passed)" : "Partially Supports — remediation required"}</p>
<table>
  <thead><tr><th>WCAG 2.2 Criterion</th><th>EN 301 549</th><th>Static Status</th></tr></thead>
  <tbody>${matrixRows}</tbody>
</table>
<h2>Detailed Findings (${escHtml(issues.length)})</h2>
<table>
  <thead><tr><th>Severity</th><th>Rule</th><th>Location</th><th>Issue</th><th>Recommended Fix</th></tr></thead>
  <tbody>${issueRows}</tbody>
</table>
<footer>Generated by A11yGate (local zero-cloud static scanner). Pair automated checks with manual assistive-technology verification for formal legal certification.</footer>
</body>
</html>
`;
}
