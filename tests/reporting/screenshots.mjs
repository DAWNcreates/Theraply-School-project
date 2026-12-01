// Screenshots of Allure, Kiwi TCMS and Jenkins for the campaign document (tests/docs/document).
// Credentials come from the repository's .env and are never printed.
//   node tests/reporting/screenshots.mjs [--explore]
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = fileURLToPath(new URL('.', import.meta.url));
const require = createRequire(join(here, '../e2e/package.json'));
const { chromium } = require('@playwright/test');

const env = Object.fromEntries(readFileSync(join(here, '../../.env'), 'utf8').split(/\r?\n/)
  .filter((l) => l && !l.startsWith('#') && l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const KIWI = (env.KIWI_URL ?? 'https://localhost:8444/xml-rpc/').split('/xml-rpc')[0];
const SHOTS = join(here, 'shots');
mkdirSync(SHOTS, { recursive: true });
const explore = process.argv.includes('--explore');

// Allure needs HTTP (it fetches its JSON): a tiny static server over allure-report/.
const root = join(here, 'allure-report');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain', '.woff': 'font/woff', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const path = normalize(join(root, decodeURIComponent(req.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0])));
  if (!path.startsWith(root) || !existsSync(path)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' });
  res.end(readFileSync(path));
}).listen(0);
const allure = `http://localhost:${server.address().port}`;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, ignoreHTTPSErrors: true, locale: 'fr-FR' });
await context.addInitScript(() => { try { localStorage.setItem('ALLURE_REPORT_SETTINGS', JSON.stringify({ language: 'fr' })); } catch {} });
const page = await context.newPage();
const shot = async (name, opts = {}) => { await page.waitForTimeout(opts.wait ?? 1500); await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: opts.full ?? false }); console.log('capture', name); };

// --- Kiwi TCMS -----------------------------------------------------------------------------------
await page.goto(`${KIWI}/accounts/login/`);
await page.fill('#inputUsername', env.KIWI_USERNAME);
await page.fill('#inputPassword', env.KIWI_PASSWORD);
await Promise.all([page.waitForLoadState('networkidle'), page.press('#inputPassword', 'Enter')]);
if (explore) {
  for (const url of ['/', '/telemetry/testing/breakdown/', '/telemetry/testing/status-matrix/', '/telemetry/testing/execution-trends/', '/telemetry/testing/test-case-health/']) {
    await page.goto(KIWI + url);
    console.log(url, '→', await page.title(), '| selects:', await page.locator('select').evaluateAll((s) => s.map((x) => x.id)));
  }
  await browser.close(); server.close(); process.exit(0);
}
await page.goto(`${KIWI}/plan/3/`, { waitUntil: 'networkidle' });
await shot('kiwi-plan');
const { run, bug } = JSON.parse(process.env.SHOT_IDS ?? '{}');
if (run) { await page.goto(`${KIWI}/runs/${run}/`, { waitUntil: 'networkidle' }); await shot('kiwi-run', { wait: 3000 }); }
if (bug) { await page.goto(`${KIWI}/bugs/${bug}/`, { waitUntil: 'networkidle' }); await shot('kiwi-bug'); }
// Telemetry, restricted to the campaign runs ("Campagne" in the run summary) — Jenkins, experiment
// and cancelled runs would otherwise blur the series. Plan 2 = unit level, plan 3 = integration level.
for (const [name, url, plan] of [['kiwi-status-matrix', '/telemetry/testing/execution/matrix/', '2'],
  ['kiwi-trends', '/telemetry/testing/execution/trends/', '3'], ['kiwi-health', '/telemetry/testing/test-case-health/', '']]) {
  await page.goto(KIWI + url, { waitUntil: 'networkidle' });
  await page.locator('#id_product').selectOption({ label: 'Theraply' }).catch(() => {});
  await page.waitForTimeout(1500);
  if (plan) await page.locator('#id_test_plan').selectOption(plan).catch(() => {});
  const summary = page.getByPlaceholder('Résumé des essais de test');
  await summary.fill('Campagne');
  await summary.dispatchEvent('change');
  await summary.press('Enter');
  await page.waitForLoadState('networkidle');
  await shot(name, { wait: 5000 });
}

// --- Allure --------------------------------------------------------------------------------------
for (const [name, hash] of [['allure-overview', ''], ['allure-graphs', '#graph'], ['allure-behaviors', '#behaviors'], ['allure-categories', '#categories'], ['allure-suites', '#suites'], ['allure-timeline', '#timeline']]) {
  await page.goto(`${allure}/index.html${hash}`, { waitUntil: 'networkidle' });
  if (name === 'allure-categories' || name === 'allure-behaviors' || name === 'allure-suites') {
    const first = page.locator('.tree__node .node__title').first();
    if (await first.count()) await first.click().catch(() => {});
  }
  await shot(name, { wait: 2500 });
}

// --- SonarQube -----------------------------------------------------------------------------------
try {
  await page.goto('http://localhost:9002/sessions/new', { timeout: 15000, waitUntil: 'networkidle' });
  await page.getByPlaceholder('Enter your username').fill('admin');
  await page.getByPlaceholder('Enter your password').fill(env.SONAR_ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/sessions'), { timeout: 15000 });
  for (const [name, url] of [['sonar-backend', '/dashboard?id=theraply-backend'], ['sonar-frontend', '/dashboard?id=theraply-frontend'],
    ['sonar-coverage', '/component_measures?id=theraply-backend&metric=coverage&view=treemap']]) {
    await page.goto('http://localhost:9002' + url, { waitUntil: 'networkidle' });
    await shot(name, { wait: 4000 });
  }
} catch (e) { console.log('SonarQube indisponible :', e.constructor.name); }

// --- Démo animée (tests/demo, servie sur :5050) ------------------------------------------------------
try {
  await page.goto('http://localhost:5050/', { timeout: 8000 });
  await page.waitForTimeout(2500);
  await shot('demo-intro', { wait: 500 });
  await page.keyboard.press('l');
  await shot('demo-map', { wait: 2500 });
  await page.keyboard.press('g');
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight');
  await shot('demo-stage', { wait: 2500 });
} catch (e) { console.log('Démo non servie :', e.constructor.name); }

// --- Jenkins -------------------------------------------------------------------------------------
try {
  await page.goto('http://localhost:8090/login', { timeout: 10000 });
  await page.fill('#j_username', 'admin');
  await page.fill('input[name=j_password]', env.JENKINS_ADMIN_PASSWORD);
  await Promise.all([page.waitForLoadState('networkidle'), page.press('input[name=j_password]', 'Enter')]);
  await page.goto('http://localhost:8090/job/theraply/', { waitUntil: 'networkidle' });
  await shot('jenkins-stages', { wait: 3000 });
} catch (e) { console.log('Jenkins indisponible :', e.constructor.name); }

await browser.close();
server.close();
