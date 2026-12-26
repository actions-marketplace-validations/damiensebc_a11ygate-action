#!/usr/bin/env node
/**
 * A11yGate CLI & GitHub Action entrypoint (Node 20+, Zero Dependencies).
 */

import fs from "node:fs";
import path from "node:path";
import { scanDirectory } from "./scanner.mjs";
import { FREE_FILE_LIMIT, verifyA11yGateLicense } from "./licenseClient.mjs";
import { generateHtmlVpatReport, generateMarkdownAuditReport } from "./reportGenerator.mjs";

const SEVERITY_RANK = {
  none: 99,
  critical: 3,
  serious: 2,
  moderate: 1,
};

function parseArgs(argv) {
  const opts = {
    dir: process.env.INPUT_DIR || ".",
    failOn: (process.env["INPUT_FAIL-ON"] || "critical").toLowerCase(),
    licenseKey: process.env["INPUT_LICENSE-KEY"] || process.env.A11YGATE_LICENSE_KEY || "",
    outMd: process.env["INPUT_OUT-MD"] || "",
    outHtml: process.env["INPUT_OUT-HTML"] || "",
    projectName: process.env.GITHUB_REPOSITORY || path.basename(process.cwd()),
    clientName: "CI / Automated Audit",
    json: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dir" && argv[i + 1]) opts.dir = argv[++i];
    else if (arg === "--fail-on" && argv[i + 1]) opts.failOn = argv[++i].toLowerCase();
    else if (arg === "--license-key" && argv[i + 1]) opts.licenseKey = argv[++i];
    else if (arg === "--out-md" && argv[i + 1]) opts.outMd = argv[++i];
    else if (arg === "--out-html" && argv[i + 1]) opts.outHtml = argv[++i];
    else if (arg === "--project" && argv[i + 1]) opts.projectName = argv[++i];
    else if (arg === "--client" && argv[i + 1]) opts.clientName = argv[++i];
    else if (arg === "--json") opts.json = true;
  }
  return opts;
}

function writeGithubOutput(name, value) {
  const outFile = process.env.GITHUB_OUTPUT;
  if (outFile) {
    fs.appendFileSync(outFile, `${name}=${value}\n`, "utf8");
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const license = opts.licenseKey
    ? await verifyA11yGateLicense(opts.licenseKey)
    : { valid: false, tier: "free" };
  const isPaid = Boolean(license.valid && (license.tier === "solo" || license.tier === "agency"));
  const maxFiles = isPaid ? Infinity : FREE_FILE_LIMIT;

  const summary = scanDirectory(opts.dir, { maxFiles });

  if (opts.outMd || opts.outHtml) {
    if (!isPaid) {
      console.error(
        "Exporting VPAT / EN 301 549 reports requires an A11yGate Solo (£39/yr) or Agency (£129/yr) license key."
      );
      process.exitCode = 2;
      return;
    }
    if (opts.outMd) {
      fs.mkdirSync(path.dirname(path.resolve(opts.outMd)), { recursive: true });
      fs.writeFileSync(
        opts.outMd,
        generateMarkdownAuditReport(summary, {
          projectName: opts.projectName,
          clientName: opts.clientName,
          licenseTier: license.tier,
        }),
        "utf8"
      );
    }
    if (opts.outHtml) {
      fs.mkdirSync(path.dirname(path.resolve(opts.outHtml)), { recursive: true });
      fs.writeFileSync(
        opts.outHtml,
        generateHtmlVpatReport(summary, {
          projectName: opts.projectName,
          clientName: opts.clientName,
          licenseTier: license.tier,
        }),
        "utf8"
      );
    }
  }

  writeGithubOutput("score", summary.score);
  writeGithubOutput("total-issues", summary.totalIssues);
  writeGithubOutput("eaa-compliant", summary.eaaCompliant);

  if (process.env.GITHUB_STEP_SUMMARY) {
    const md = generateMarkdownAuditReport(summary, {
      projectName: opts.projectName,
      clientName: opts.clientName,
      licenseTier: license.tier,
    });
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`, "utf8");
  }

  if (opts.json) {
    console.log(JSON.stringify({ ...summary, licenseTier: license.tier }, null, 2));
  } else {
    console.log(
      `A11yGate [${license.tier.toUpperCase()}] scanned ${summary.filesScanned}/${summary.filesDiscovered} files` +
        (summary.truncated ? ` (Free tier capped at ${FREE_FILE_LIMIT} files)` : "") +
        ` | Score: ${summary.score}/100 | Issues: ${summary.totalIssues} ` +
        `(critical=${summary.countsBySeverity.critical}, serious=${summary.countsBySeverity.serious}, moderate=${summary.countsBySeverity.moderate})`
    );
    for (const issue of summary.issues.slice(0, 20)) {
      console.log(`  [${issue.severity.toUpperCase()}] ${issue.filePath}:${issue.line} (${issue.ruleId}) ${issue.message}`);
    }
  }

  const thresholdRank = SEVERITY_RANK[opts.failOn] ?? SEVERITY_RANK.critical;
  const shouldFail = summary.issues.some((i) => (SEVERITY_RANK[i.severity] || 0) >= thresholdRank);
  if (shouldFail) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("A11yGate error:", err?.message || err);
  process.exitCode = 1;
});
