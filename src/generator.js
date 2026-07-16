const fs = require('fs');
const path = require('path');

class Generator {
  generateFullTest(steps, filename) {
    const date = new Date().toISOString().split('T')[0];
    const stepCode = steps.map((s, i) =>
      `  // Step ${i + 1}: ${s.description}\n  ${s.code}`
    ).join('\n\n');

    const content = `const { test, expect } = require('@playwright/test');

test('${(filename || 'generated_test').replace(/'/g, "\\'")}', async ({ page }) => {
${stepCode}
});
`;

    return content;
  }

  generateStepCode(step) {
    return step.code || `// ${step.description}`;
  }

  saveTest(steps, filepath, filename) {
    const name = filename || `generated_test_${Date.now()}`;
    const content = this.generateFullTest(steps, name);
    const fullPath = path.join(filepath, `${name}.spec.js`);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content);
    return fullPath;
  }

  generateHtmlReport(steps, results) {
    const rows = steps.map((s, i) => {
      const r = results && results[i];
      const status = r ? (r.success ? '✅' : '❌') : '⏳';
      const detail = r ? (r.error ? ` - ${r.error}` : '') : '';
      return `    <tr>
      <td>${i + 1}</td>
      <td>${this._escapeHtml(s.description)}</td>
      <td>${status}</td>
      <td>${this._escapeHtml(detail)}</td>
    </tr>`;
    }).join('\n');

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Playwright Buddy - Test Run Report</title>
<style>
  body { font-family: monospace; padding: 20px; max-width: 800px; margin: 0 auto; }
  table { width: 100%; border-collapse: collapse; margin-top: 20px; }
  th, td { border: 1px solid #ccc; padding: 8px 12px; text-align: left; }
  th { background: #f5f5f5; }
  .pass { color: green; font-weight: bold; }
  .fail { color: red; font-weight: bold; }
  h1 { border-bottom: 2px solid #333; padding-bottom: 8px; }
</style>
</head>
<body>
<h1>Playwright Buddy - Test Run Report</h1>
<p>Date: ${new Date().toISOString()}</p>
<table>
  <tr><th>#</th><th>Step</th><th>Status</th><th>Details</th></tr>
${rows}
</table>
</body>
</html>`;
  }

  _escapeHtml(text) {
    if (!text) return '';
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}

module.exports = Generator;
