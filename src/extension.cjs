/**
 * A11yGate VS Code & Open VSX Extension Host Entrypoint (CommonJS).
 * Dynamically imports zero-dependency ESM modules so core logic stays shared
 * with CLI & GitHub Action.
 */

const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const vscode = require("vscode");

const SUPPORTED_LANGS = new Set([
  "html",
  "javascriptreact",
  "typescriptreact",
  "vue",
  "svelte",
  "css",
]);

const UPGRADE_URL = "https://a11ygate-2yu.pages.dev/#pricing";

let scannerModPromise = null;
let licenseModPromise = null;
let reportModPromise = null;

function loadScanner() {
  if (!scannerModPromise) {
    scannerModPromise = import(pathToFileURL(path.join(__dirname, "scanner.mjs")).href);
  }
  return scannerModPromise;
}

function loadLicense() {
  if (!licenseModPromise) {
    licenseModPromise = import(pathToFileURL(path.join(__dirname, "licenseClient.mjs")).href);
  }
  return licenseModPromise;
}

function loadReport() {
  if (!reportModPromise) {
    reportModPromise = import(pathToFileURL(path.join(__dirname, "reportGenerator.mjs")).href);
  }
  return reportModPromise;
}

function toVscodeSeverity(sev) {
  if (sev === "critical") return vscode.DiagnosticSeverity.Error;
  if (sev === "serious") return vscode.DiagnosticSeverity.Warning;
  return vscode.DiagnosticSeverity.Information;
}

async function scanDocument(doc, collection) {
  if (!doc || !SUPPORTED_LANGS.has(doc.languageId)) return;
  const { scanSource } = await loadScanner();
  const res = scanSource(doc.getText(), doc.fileName);
  const diags = res.issues.map((issue) => {
    const lineIdx = Math.max(0, issue.line - 1);
    const colIdx = Math.max(0, issue.column - 1);
    const lineText = doc.lineAt(Math.min(lineIdx, doc.lineCount - 1)).text;
    const endCol = Math.min(lineText.length, colIdx + Math.max(1, (issue.snippet || "").length));
    const range = new vscode.Range(lineIdx, colIdx, lineIdx, Math.max(colIdx + 1, endCol));
    const diag = new vscode.Diagnostic(
      range,
      `[${issue.ruleId} | WCAG ${issue.wcag} | EN ${issue.en301549}] ${issue.message}`,
      toVscodeSeverity(issue.severity)
    );
    diag.source = "A11yGate";
    diag.code = issue.ruleId;
    return diag;
  });
  collection.set(doc.uri, diags);
}

class A11yQuickFixProvider {
  provideCodeActions(doc, _range, context) {
    const actions = [];
    for (const diag of context.diagnostics) {
      if (diag.source !== "A11yGate") continue;
      if (diag.code === "WCAG-1.1.1-IMG-ALT") {
        const line = doc.lineAt(diag.range.start.line);
        const match = /<img\b/i.exec(line.text);
        if (match) {
          const action = new vscode.CodeAction('A11yGate: Add alt="" attribute', vscode.CodeActionKind.QuickFix);
          const edit = new vscode.WorkspaceEdit();
          const insertPos = new vscode.Position(diag.range.start.line, match.index + match[0].length);
          edit.insert(doc.uri, insertPos, ' alt=""');
          action.edit = edit;
          action.diagnostics = [diag];
          actions.push(action);
        }
      } else if (diag.code === "WCAG-3.1.1-HTML-LANG") {
        const line = doc.lineAt(diag.range.start.line);
        const match = /<html\b/i.exec(line.text);
        if (match) {
          const action = new vscode.CodeAction('A11yGate: Add lang="en"', vscode.CodeActionKind.QuickFix);
          const edit = new vscode.WorkspaceEdit();
          const insertPos = new vscode.Position(diag.range.start.line, match.index + match[0].length);
          edit.insert(doc.uri, insertPos, ' lang="en"');
          action.edit = edit;
          action.diagnostics = [diag];
          actions.push(action);
        }
      }
    }
    return actions;
  }
}

async function resolveLicense() {
  const cfg = vscode.workspace.getConfiguration("a11ygate");
  const key = cfg.get("licenseKey", "");
  const endpointUrl = cfg.get("verifyEndpoint", "");
  const { verifyA11yGateLicense } = await loadLicense();
  return verifyA11yGateLicense(key, { endpointUrl });
}

function activate(context) {
  const collection = vscode.languages.createDiagnosticCollection("a11ygate");
  context.subscriptions.push(collection);

  if (vscode.window.activeTextEditor) {
    scanDocument(vscode.window.activeTextEditor.document, collection).catch(() => {});
  }

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((doc) => {
      scanDocument(doc, collection).catch(() => {});
    }),
    vscode.workspace.onDidSaveTextDocument((doc) => {
      const scanOnSave = vscode.workspace.getConfiguration("a11ygate").get("scanOnSave", true);
      if (scanOnSave) scanDocument(doc, collection).catch(() => {});
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => collection.delete(doc.uri)),
    vscode.languages.registerCodeActionsProvider(
      [...SUPPORTED_LANGS].map((language) => ({ language })),
      new A11yQuickFixProvider(),
      { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }
    ),
    vscode.commands.registerCommand("a11ygate.scanCurrentFile", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) return;
      await scanDocument(editor.document, collection);
      vscode.window.showInformationMessage("A11yGate scan complete.");
    }),
    vscode.commands.registerCommand("a11ygate.activateLicense", async () => {
      const input = await vscode.window.showInputBox({
        prompt: "Enter your A11yGate license key (AGATE-SOLO-XXXX-CCCC or AGATE-AGENCY-XXXX-CCCC)",
        ignoreFocusOut: true,
      });
      if (!input) return;
      const { verifyA11yGateLicense } = await loadLicense();
      const endpointUrl = vscode.workspace.getConfiguration("a11ygate").get("verifyEndpoint", "");
      const res = await verifyA11yGateLicense(input, { endpointUrl });
      if (!res.valid) {
        vscode.window.showErrorMessage(`A11yGate license invalid: ${res.error}`);
        return;
      }
      await vscode.workspace
        .getConfiguration("a11ygate")
        .update("licenseKey", res.key, vscode.ConfigurationTarget.Global);
      vscode.window.showInformationMessage(`A11yGate ${res.tier.toUpperCase()} activated!`);
    }),
    vscode.commands.registerCommand("a11ygate.exportComplianceReport", async () => {
      const lic = await resolveLicense();
      if (!lic.valid || (lic.tier !== "solo" && lic.tier !== "agency")) {
        const pick = await vscode.window.showInformationMessage(
          "Exporting client-ready VPAT / EN 301 549 reports requires A11yGate Solo (£39/yr) or Agency (£129/yr).",
          "Upgrade Info",
          "Enter License Key"
        );
        if (pick === "Enter License Key") {
          await vscode.commands.executeCommand("a11ygate.activateLicense");
        } else if (pick === "Upgrade Info") {
          await vscode.env.openExternal(vscode.Uri.parse(UPGRADE_URL));
        }
        return;
      }
      const wsFolder = vscode.workspace.workspaceFolders?.[0];
      if (!wsFolder) {
        vscode.window.showWarningMessage("Open a workspace folder before exporting a report.");
        return;
      }
      const { scanDirectory } = await loadScanner();
      const { generateHtmlVpatReport, generateMarkdownAuditReport } = await loadReport();
      const summary = scanDirectory(wsFolder.uri.fsPath);
      const outDir = path.join(wsFolder.uri.fsPath, "a11ygate-report");
      fs.mkdirSync(outDir, { recursive: true });
      const htmlPath = path.join(outDir, "vpat-en301549-report.html");
      const mdPath = path.join(outDir, "vpat-en301549-report.md");
      fs.writeFileSync(
        htmlPath,
        generateHtmlVpatReport(summary, { projectName: wsFolder.name, licenseTier: lic.tier }),
        "utf8"
      );
      fs.writeFileSync(
        mdPath,
        generateMarkdownAuditReport(summary, { projectName: wsFolder.name, licenseTier: lic.tier }),
        "utf8"
      );
      vscode.window.showInformationMessage(`A11yGate VPAT reports exported to ${outDir}`);
    })
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
