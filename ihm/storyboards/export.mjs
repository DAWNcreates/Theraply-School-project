// Exports every storyboard as a PNG (2×, for slides and documents) and a one-page PDF.
//   node ihm/storyboards/export.mjs        (uses the Playwright installed in tests/e2e)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const require = createRequire(new URL('../../tests/e2e/package.json', import.meta.url));
const { chromium } = require('playwright');
const PAGES = ['index', '01-youssef-inscription', '02-youssef-premier-patient', '03-lina-anxiete', '04-habib-deuil'];

mkdirSync(`${here}export`, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
for (const name of PAGES) {
  await page.goto(pathToFileURL(`${here}${name}.html`).href);
  await page.waitForTimeout(400);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.screenshot({ path: `${here}export/${name}.png`, fullPage: true });
  await page.pdf({ path: `${here}export/${name}.pdf`, width: '1600px', height: `${height + 2}px`, printBackground: true, pageRanges: '1' });
  console.log(`export/${name}.png · .pdf`);
}
await browser.close();
