/**
 * A11yGate Local Static WCAG 2.2 AA / EU EAA (EN 301 549) / US ADA Title II Scanner.
 * Zero-dependency pure ESM — runs identically in VS Code, CLI, and GitHub Actions.
 */

import fs from "node:fs";
import path from "node:path";

export const DEFAULT_EXTENSIONS = [".html", ".htm", ".jsx", ".tsx", ".vue", ".svelte", ".css"];
export const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "graphify-out", ".next", "coverage"]);

function indexToLineCol(content, index) {
  const safeIdx = Math.max(0, Math.min(index, content.length));
  const slice = content.slice(0, safeIdx);
  const lines = slice.split(/\r?\n/);
  return {
    line: lines.length,
    column: lines[lines.length - 1].length + 1,
  };
}

function getSnippet(content, index, maxLen = 110) {
  const clean = content.slice(index, index + maxLen).replace(/\s+/g, " ").trim();
  return clean.slice(0, maxLen);
}

function parseHexColor(hex) {
  const clean = String(hex || "").trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function relativeLuminance([r, g, b]) {
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function computeContrastRatio(fgHex, bgHex) {
  const fg = parseHexColor(fgHex);
  const bg = parseHexColor(bgHex);
  if (!fg || !bg) return null;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
}

const SEVERITY_PENALTY = {
  critical: 14,
  serious: 10,
  moderate: 6,
};

export function scanSource(content, filePath = "index.html") {
  const src = String(content || "");
  const ext = path.extname(filePath).toLowerCase();
  const isCssOnly = ext === ".css";
  const issues = [];

  const pushIssue = (rule, idx, message, fix) => {
    const pos = indexToLineCol(src, idx);
    issues.push({
      ruleId: rule.ruleId,
      wcag: rule.wcag,
      en301549: rule.en301549,
      severity: rule.severity,
      line: pos.line,
      column: pos.column,
      message,
      snippet: getSnippet(src, idx),
      fix,
      filePath,
    });
  };

  if (!isCssOnly) {
    // 1. WCAG-1.1.1-IMG-ALT
    for (const m of src.matchAll(/<img\b([^>]*?)(?:\/?>)/gi)) {
      const attrs = m[1];
      if (!/\balt\s*=/i.test(attrs) && !/\baria-hidden\s*=\s*["']true["']/i.test(attrs)) {
        pushIssue(
          { ruleId: "WCAG-1.1.1-IMG-ALT", wcag: "1.1.1 A", en301549: "9.1.1.1", severity: "critical" },
          m.index,
          "Image element is missing an alt attribute.",
          'Add alt="descriptive text" (or alt="" for decorative images).'
        );
      }
    }

    // 2. WCAG-3.1.1-HTML-LANG
    const htmlMatch = /<html\b([^>]*)>/i.exec(src);
    if (htmlMatch && !/\blang\s*=\s*["'{][a-z]{2,}/i.test(htmlMatch[1])) {
      pushIssue(
        { ruleId: "WCAG-3.1.1-HTML-LANG", wcag: "3.1.1 A", en301549: "9.3.1.1", severity: "serious" },
        htmlMatch.index,
        "<html> element is missing a valid lang attribute.",
        'Add lang="en" (or appropriate BCP-47 language tag) to <html>.'
      );
    }

    // 3. WCAG-2.4.2-DOC-TITLE
    const headMatch = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(src);
    if (headMatch && !/<title\b[^>]*>[^<]+<\/title>/i.test(headMatch[1])) {
      pushIssue(
        { ruleId: "WCAG-2.4.2-DOC-TITLE", wcag: "2.4.2 A", en301549: "9.2.4.2", severity: "serious" },
        headMatch.index,
        "Document <head> is missing a non-empty <title> element.",
        "Add a descriptive <title>Page Name — Brand</title> inside <head>."
      );
    }

    // 4. WCAG-4.1.2-BUTTON-NAME
    for (const m of src.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
      const attrs = m[1];
      const inner = m[2].replace(/<[^>]*>/g, "").replace(/\{[^}]*\}/g, "expr").trim();
      if (!inner && !/\baria-label\s*=|\baria-labelledby\s*=/i.test(attrs)) {
        pushIssue(
          { ruleId: "WCAG-4.1.2-BUTTON-NAME", wcag: "4.1.2 A", en301549: "9.4.1.2", severity: "critical" },
          m.index,
          "<button> has no accessible text label.",
          'Add visible button text or aria-label="Action name".'
        );
      }
    }

    // 5. WCAG-2.4.4-LINK-NAME
    for (const m of src.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const attrs = m[1];
      const rawInner = m[2];
      const text = rawInner.replace(/<[^>]*>/g, "").replace(/\{[^}]*\}/g, "expr").trim();
      const hasImgAlt = /\balt\s*=\s*["'][^"']+["']/i.test(rawInner);
      if (!text && !hasImgAlt && !/\baria-label\s*=|\baria-labelledby\s*=/i.test(attrs)) {
        pushIssue(
          { ruleId: "WCAG-2.4.4-LINK-NAME", wcag: "2.4.4 A", en301549: "9.2.4.4", severity: "serious" },
          m.index,
          "<a> link has no accessible name.",
          'Add descriptive link text or aria-label="Destination description".'
        );
      }
    }

    // 6. WCAG-1.3.1-INPUT-LABEL
    for (const m of src.matchAll(/<input\b([^>]*?)(?:\/?>)/gi)) {
      const attrs = m[1];
      if (/type\s*=\s*["'](hidden|submit|button|reset|image)["']/i.test(attrs)) continue;
      if (/\baria-label\s*=|\baria-labelledby\s*=|\btitle\s*=/i.test(attrs)) continue;
      const idMatch = /\bid\s*=\s*["']([^"']+)["']/i.exec(attrs);
      const hasLabel = idMatch
        ? new RegExp(
            `<label\\b[^>]*\\b(?:for|htmlFor)\\s*=\\s*["']${idMatch[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`,
            "i"
          ).test(src)
        : false;
      if (!hasLabel) {
        pushIssue(
          { ruleId: "WCAG-1.3.1-INPUT-LABEL", wcag: "1.3.1 A", en301549: "9.1.3.1", severity: "critical" },
          m.index,
          "<input> lacks an associated <label for=...> or aria-label.",
          'Pair with <label for="fieldId"> or add aria-label="Field name".'
        );
      }
    }

    // 7. WCAG-1.3.1-HEADING-ORDER
    const headings = [...src.matchAll(/<h([1-6])\b[^>]*>/gi)];
    for (let i = 1; i < headings.length; i++) {
      const prev = Number(headings[i - 1][1]);
      const curr = Number(headings[i][1]);
      if (curr > prev + 1) {
        pushIssue(
          { ruleId: "WCAG-1.3.1-HEADING-ORDER", wcag: "1.3.1 A", en301549: "9.1.3.1", severity: "moderate" },
          headings[i].index,
          `Heading level skipped from <h${prev}> to <h${curr}>.`,
          `Change <h${curr}> to <h${prev + 1}> to preserve logical document outline.`
        );
      }
    }

    // 8. WCAG-1.4.4-VIEWPORT-ZOOM
    const metaZoom = /<meta\b[^>]*name\s*=\s*["']viewport["'][^>]*>/i.exec(src);
    if (metaZoom && /user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?\b/i.test(metaZoom[0])) {
      pushIssue(
        { ruleId: "WCAG-1.4.4-VIEWPORT-ZOOM", wcag: "1.4.4 AA", en301549: "9.1.4.4", severity: "serious" },
        metaZoom.index,
        "Viewport disables pinch-to-zoom (user-scalable=no or maximum-scale=1).",
        "Remove user-scalable=no and maximum-scale=1 to allow 200% zoom."
      );
    }

    // 9. WCAG-2.4.3-POSITIVE-TABINDEX
    for (const m of src.matchAll(/\btab[Ii]ndex\s*=\s*(?:["']([1-9]\d*)["']|\{([1-9]\d*)\})/g)) {
      pushIssue(
        { ruleId: "WCAG-2.4.3-POSITIVE-TABINDEX", wcag: "2.4.3 A", en301549: "9.2.4.3", severity: "moderate" },
        m.index,
        `Positive tabindex (${m[1] || m[2]}) disrupts natural keyboard tab order.`,
        'Replace with tabindex="0" or remove it and rely on DOM order.'
      );
    }

    // 10. WCAG-2.1.1-NONINTERACTIVE-CLICK
    for (const m of src.matchAll(/<(div|span)\b([^>]*?\b(?:onClick|onclick|@click|on:click)\s*=[^>]*)>/gi)) {
      const attrs = m[2];
      const hasRole = /\brole\s*=\s*["'](?:button|link|menuitem|tab|checkbox|switch)["']/i.test(attrs);
      const hasKey = /\b(?:onKeyDown|onkeydown|onKeyUp|onkeyup|@keydown|on:keydown)\s*=/i.test(attrs);
      if (!hasRole || !hasKey) {
        pushIssue(
          { ruleId: "WCAG-2.1.1-NONINTERACTIVE-CLICK", wcag: "2.1.1 A", en301549: "9.2.1.1", severity: "serious" },
          m.index,
          `Clickable <${m[1]}> lacks keyboard handler or interactive role.`,
          'Use a native <button type="button"> instead of a clickable <div>/<span>.'
        );
      }
    }
  }

  // 11. WCAG-2.4.7-FOCUS-OUTLINE-REMOVED (CSS or <style>)
  const hasFocusVisible = /:focus-visible\b/i.test(src);
  for (const m of src.matchAll(/:focus\s*\{[^}]*\boutline\s*:\s*(?:none|0)\b[^}]*\}/gi)) {
    if (!hasFocusVisible) {
      pushIssue(
        { ruleId: "WCAG-2.4.7-FOCUS-OUTLINE-REMOVED", wcag: "2.4.7 AA", en301549: "9.2.4.7", severity: "serious" },
        m.index,
        "Focus outline removed (:focus { outline: none/0 }) without :focus-visible fallback.",
        "Keep a visible outline or define a clear :focus-visible ring (>=3:1 contrast)."
      );
    }
  }

  // 12. WCAG-1.4.3-COLOR-CONTRAST (static CSS rule pairs with explicit hex colors)
  for (const m of src.matchAll(/\{([^}]*)\}/g)) {
    const block = m[1];
    const fgMatch = /(?:^|;)\s*color\s*:\s*(#[0-9a-f]{3,6})\b/i.exec(block);
    const bgMatch = /(?:^|;)\s*background(?:-color)?\s*:\s*(#[0-9a-f]{3,6})\b/i.exec(block);
    if (fgMatch && bgMatch) {
      const ratio = computeContrastRatio(fgMatch[1], bgMatch[1]);
      if (ratio !== null && ratio < 4.5) {
        pushIssue(
          { ruleId: "WCAG-1.4.3-COLOR-CONTRAST", wcag: "1.4.3 AA", en301549: "9.1.4.3", severity: "serious" },
          m.index,
          `Color contrast ${ratio}:1 (${fgMatch[1]} on ${bgMatch[1]}) fails WCAG AA 4.5:1 threshold.`,
          "Darken foreground or lighten background to reach >=4.5:1 for normal text."
        );
      }
    }
  }

  let penalty = 0;
  for (const issue of issues) {
    penalty += SEVERITY_PENALTY[issue.severity] || 6;
  }
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const compliant = issues.length === 0;

  return {
    filePath,
    score,
    eaaCompliant: compliant,
    adaTitleIICompliant: compliant,
    issues,
  };
}

function collectFilesRecursive(dir, extensions, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      collectFilesRecursive(full, extensions, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (extensions.has(ext)) out.push(full);
    }
  }
}

export function scanDirectory(
  rootDir,
  { maxFiles = Infinity, extensions = DEFAULT_EXTENSIONS } = {}
) {
  const absRoot = path.resolve(rootDir);
  const extSet = new Set(extensions.map((e) => e.toLowerCase()));
  const allFiles = [];
  collectFilesRecursive(absRoot, extSet, allFiles);

  const limited = Number.isFinite(maxFiles) ? allFiles.slice(0, Math.max(0, maxFiles)) : allFiles;
  const truncated = allFiles.length > limited.length;

  const fileResults = [];
  const allIssues = [];
  const countsBySeverity = { critical: 0, serious: 0, moderate: 0 };
  const countsByRule = {};

  for (const fullPath of limited) {
    const relPath = path.relative(absRoot, fullPath).replace(/\\/g, "/");
    let content = "";
    try {
      content = fs.readFileSync(fullPath, "utf8");
    } catch {
      continue;
    }
    const res = scanSource(content, relPath);
    fileResults.push(res);
    for (const issue of res.issues) {
      allIssues.push(issue);
      countsBySeverity[issue.severity] = (countsBySeverity[issue.severity] || 0) + 1;
      countsByRule[issue.ruleId] = (countsByRule[issue.ruleId] || 0) + 1;
    }
  }

  const avgScore =
    fileResults.length > 0
      ? Math.round(fileResults.reduce((s, r) => s + r.score, 0) / fileResults.length)
      : 100;

  return {
    rootDir: absRoot,
    filesDiscovered: allFiles.length,
    filesScanned: fileResults.length,
    truncated,
    score: avgScore,
    eaaCompliant: allIssues.length === 0,
    adaTitleIICompliant: allIssues.length === 0,
    totalIssues: allIssues.length,
    countsBySeverity,
    countsByRule,
    issues: allIssues,
    files: fileResults,
    scannedAt: new Date().toISOString(),
  };
}
