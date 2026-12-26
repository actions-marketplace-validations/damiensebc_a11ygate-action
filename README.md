# A11yGate — WCAG 2.2 AA, EU EAA (EN 301 549) & US ADA Title II Linter

Zero-cloud static accessibility linter & Quick Fixes for **VS Code / Open VSX** and **GitHub Actions**.

- **Website & Live Scanner:** https://a11ygate-2yu.pages.dev/
- **GitHub Action & Releases:** https://github.com/damiensebc/a11ygate-action

## Free vs Solo / Agency
- **Free (£0):** Live inline WCAG 2.2 AA diagnostics, Quick Fixes, and CLI / GitHub Action scans up to 25 files.
- **Solo (£39/yr):** Unlimited files & client-ready Markdown + print-to-PDF HTML VPAT / EN 301 549 reports.
- **Agency (£129/yr):** Unlimited client repos, teams, and client audit deliverables.

## GitHub Action Usage
```yaml
- uses: damiensebc/a11ygate-action@v1
  with:
    dir: "./src"
    fail-on: "critical"
    license-key: ${{ secrets.A11YGATE_KEY }}
    out-html: "reports/vpat-en301549.html"
```

## CLI Usage
```bash
npx a11ygate --dir ./src --fail-on serious
```
