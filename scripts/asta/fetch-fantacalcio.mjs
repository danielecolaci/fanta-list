// Downloads the two fantacalcio.it pages the repair-auction model reads:
// the Serie A season statistics and the penalty / set-piece takers.
// The site refuses plain HTTP clients, so a real (headless) browser loads them.
//
// Usage: node scripts/asta/fetch-fantacalcio.mjs <output-dir>
// Writes <output-dir>/statistiche-serie-a.html and <output-dir>/rigoristi-serie-a.html.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const outDir = process.argv[2];
if (!outDir) {
  console.error('Usage: node scripts/asta/fetch-fantacalcio.mjs <output-dir>');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });

const pages = ['statistiche-serie-a', 'rigoristi-serie-a'];
const browser = await chromium.launch();
let failed = false;
try {
  const context = await browser.newContext({
    locale: 'it-IT',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  });
  const page = await context.newPage();
  for (const name of pages) {
    const response = await page.goto(`https://www.fantacalcio.it/${name}`, {
      waitUntil: 'domcontentloaded',
      timeout: 45000,
    });
    await page.waitForTimeout(3000);
    const status = response?.status() ?? 0;
    console.log(name, status, await page.title());
    if (status !== 200) failed = true;
    writeFileSync(join(outDir, `${name}.html`), await page.content());
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
