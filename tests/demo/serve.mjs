// Demo server: the presentation, the live test page, the static reports they link to (Allure,
// Playwright, JMeter, ZAP, JaCoCo, the campaign document) and the live status of every tool.
// Reports only work over HTTP (Allure fetches its JSON), hence this server.
//   node tests/demo/serve.mjs [port=5050] [--no-open]   → opens http://localhost:5050 in the browser
import { createServer, get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec, spawn } from 'node:child_process';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PORT = Number(process.argv[2] ?? 5050);

// URL prefix → directory (relative to the repository). Longest prefix first.
const ROUTES = [
  ['/allure/', 'tests/reporting/allure-report'],
  ['/playwright/', 'tests/e2e/rapports/html'],
  ['/jmeter/', 'tests/performance/resultats'],
  ['/zap/', 'tests/security/reports'],
  ['/jacoco/', 'target/site/jacoco'],
  ['/document/', 'tests/docs'],
  ['/live-results/', 'tests/demo/live-results'],
  ['/', 'tests/demo'],
];

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv', '.xml': 'application/xml', '.webm': 'video/webm', '.zip': 'application/zip', '.md': 'text/plain; charset=utf-8',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.pdf': 'application/pdf',
};

// Live status: probed from the server, so self-signed certificates and CORS do not matter.
const PROBES = {
  api: 'http://localhost:18080/actuator/health/readiness',
  front: 'http://localhost:14200/',
  kiwi: 'https://localhost:8444/accounts/login/',
  jenkins: 'http://localhost:8090/login',
  sonar: 'http://localhost:9002/api/system/status',
  ollama: 'http://localhost:11434/api/tags',
};

function probe(url) {
  return new Promise((resolve) => {
    const getter = url.startsWith('https') ? httpsGet : httpGet;
    const req = getter(url, { timeout: 2500, rejectUnauthorized: false }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve(res.statusCode < 500 && !(url.includes('9002') && !body.includes('"UP"'))));
    });
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
  });
}

const dockerUp = () => new Promise((resolve) => exec('docker version --format "{{.Server.Version}}"', { timeout: 4000 }, (e, out) => resolve(!e && !!out.trim())));

async function status() {
  const entries = await Promise.all(Object.entries(PROBES).map(async ([k, u]) => [k, await probe(u)]));
  const files = {
    allure: existsSync(join(ROOT, 'tests/reporting/allure-report/index.html')),
    playwright: existsSync(join(ROOT, 'tests/e2e/rapports/html/index.html')),
    jmeter: existsSync(join(ROOT, 'tests/performance/resultats/booking/dashboard/index.html')),
    zap: existsSync(join(ROOT, 'tests/security/reports/baseline.html')),
    jacoco: existsSync(join(ROOT, 'target/site/jacoco/index.html')),
    document: existsSync(join(ROOT, 'tests/docs/Theraply-campagne-de-test.docx')),
  };
  return { ...Object.fromEntries(entries), docker: await dockerUp(), ...files, at: new Date().toISOString() };
}

// ------------------------------------------------------------------------------ live test runner
// live.html starts these tests and shows their output as it comes. Only this fixed list can run,
// one at a time, and only from this computer: nothing a request sends ever reaches a shell.
// Live runs write to tests/demo/live-results/, never over the campaign's own reports.
const BASH = ['C:/Program Files/Git/bin/bash.exe', 'C:/Program Files/Git/usr/bin/bash.exe'].find((p) => existsSync(p)) ?? 'bash';
const JDK = 'C:\\Program Files\\Eclipse Adoptium\\jdk-25.0.4.101-hotspot';
const OUT = join(ROOT, 'tests/demo/live-results');
const mvn = (args) => ({ cmd: BASH, args: ['-c', `./mvnw -B -ntp ${args} -Dsurefire.reportFormat=plain -Dsurefire.useFile=false`] });
const playwright = (grep) => ({
  cmd: BASH,
  args: ['-c', `cd tests/e2e && npx playwright test --grep "${grep}" --headed --reporter=list,html --output=../demo/live-results/playwright-artefacts`],
  env: { THERAPLY_WEB_URL: 'http://localhost:14200', THERAPLY_API_URL: 'http://localhost:18080',
    PLAYWRIGHT_HTML_OUTPUT_DIR: '../demo/live-results/playwright', PLAYWRIGHT_HTML_OPEN: 'never' },
  clean: ['playwright', 'playwright-artefacts'],
});
const docker = (name, args) => ({ cmd: 'docker', args: ['run', '--rm', '--name', name, '--add-host', 'host.docker.internal:host-gateway', ...args], container: name });
const LIVE = {
  unit: { ...mvn('test -Dtest=BookingPolicyBoundariesTest'), needs: [] },
  api: { ...mvn('-Pcampaign test -Dtest=ConfirmationTest'), needs: ['api'] },
  e2e: { ...playwright('TC-E2E-ADM-001'), needs: ['api', 'front'] },
  'e2e-bug': { ...playwright('TC-E2E-PAT-001'), needs: ['api', 'front'] },
  perf: {
    ...docker('theraply-live-jmeter', ['-v', `${join(ROOT, 'tests/performance')}:/perf:ro`, '-v', `${OUT}:/out`, 'alpine/jmeter:5.6.3',
      '-n', '-t', '/perf/demo-live.jmx', '-JHOST=host.docker.internal', '-JPORT=18080', '-Jsummariser.interval=5',
      '-l', '/out/jmeter/results.jtl', '-e', '-o', '/out/jmeter/dashboard', '-j', '/out/jmeter/jmeter.log']),
    needs: ['api', 'docker'], clean: ['jmeter'],
  },
  zap: {
    ...docker('theraply-live-zap', ['-v', `${join(OUT, 'zap')}:/zap/wrk:rw`, 'zaproxy/zap-stable:2.16.1',
      'zap-baseline.py', '-t', 'http://host.docker.internal:14200', '-r', 'rapport.html', '-J', 'rapport.json', '-I']),
    needs: ['front', 'docker'], clean: ['zap'],
  },
};
const NEED_LABEL = { api: "l'API (localhost:18080)", front: 'le front (localhost:14200)', docker: 'Docker Desktop' };

const live = { run: null, clients: new Set() };
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
function emit(event) {
  if (live.run) { live.run.events.push(event); if (live.run.events.length > 6000) live.run.events.splice(0, 1000); }
  const message = `data: ${JSON.stringify(event)}\n\n`;
  for (const client of live.clients) client.write(message);
}

// Numbers worth showing once a run is over, read from the reports it wrote.
function summary(id) {
  try {
    if (id === 'perf') {
      const t = JSON.parse(readFileSync(join(OUT, 'jmeter/dashboard/statistics.json'), 'utf8')).Total;
      return { samples: t.sampleCount, errorPct: t.errorPct, mean: t.meanResTime, p95: t.pct2ResTime, throughput: t.throughput };
    }
    if (id === 'zap') {
      const alerts = JSON.parse(readFileSync(join(OUT, 'zap/rapport.json'), 'utf8')).site.flatMap((s) => s.alerts);
      const count = (risk) => alerts.filter((a) => a.riskdesc.startsWith(risk)).length;
      return { high: count('High'), medium: count('Medium'), low: count('Low'), info: count('Informational'),
        names: alerts.filter((a) => /^(High|Medium)/.test(a.riskdesc)).map((a) => a.name) };
    }
  } catch { /* no report: the run failed before writing it */ }
  return null;
}

async function startRun(id) {
  const t = LIVE[id];
  const started = Date.now();
  live.run = { id, events: [], started, child: null, running: true };
  emit({ type: 'start', id, at: started });
  const state = await status();
  const missing = t.needs.filter((n) => !state[n]);
  if (missing.length) {
    emit({ type: 'line', id, text: `Impossible de lancer ce test : ${missing.map((m) => NEED_LABEL[m]).join(' et ')} ne répond pas.` });
    emit({ type: 'line', id, text: 'Démarrez la stack de test (voir DEMO-LIVE.md, étape 1), puis relancez.' });
    live.run.running = false;
    emit({ type: 'end', id, code: -1, ms: Date.now() - started, missing });
    return;
  }
  for (const dir of t.clean ?? []) rmSync(join(OUT, dir), { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  for (const dir of t.clean ?? []) if (t.container) mkdirSync(join(OUT, dir), { recursive: true });
  emit({ type: 'line', id, text: `$ ${t.cmd === 'docker' ? 'docker ' + t.args.join(' ') : t.args.at(-1)}`, cmd: true });
  const child = spawn(t.cmd, t.args, {
    cwd: ROOT, windowsHide: true,
    // Java prints in the console code page unless told otherwise; the page reads UTF-8.
    env: { ...process.env, JAVA_HOME: process.env.JAVA_HOME ?? JDK, MAVEN_OPTS: '-Dstdout.encoding=UTF-8 -Dstderr.encoding=UTF-8',
      FORCE_COLOR: '0', NO_COLOR: '1', ...t.env },
  });
  live.run.child = child;
  const pipe = (stream) => {
    let rest = '';
    stream.on('data', (chunk) => {
      const parts = (rest + chunk.toString('utf8')).split(/\r?\n|\r/);
      rest = parts.pop();
      for (const text of parts) if (text.trim()) emit({ type: 'line', id, text: text.replace(ANSI, '') });
    });
    stream.on('end', () => { if (rest.trim()) emit({ type: 'line', id, text: rest.replace(ANSI, '') }); });
  };
  pipe(child.stdout); pipe(child.stderr);
  child.on('error', (e) => emit({ type: 'line', id, text: `Erreur au lancement : ${e.message}` }));
  child.on('close', (code) => {
    if (!live.run || live.run.child !== child) return;
    live.run.running = false;
    emit({ type: 'end', id, code: live.run.stopped ? -2 : code, ms: Date.now() - started, summary: summary(id) });
  });
}

function stopRun() {
  const run = live.run;
  if (!run?.running || !run.child) return;
  run.stopped = true;
  // A docker container outlives the killed CLI: remove it by name. A shell needs its whole tree killed.
  if (LIVE[run.id].container) exec(`docker rm -f ${LIVE[run.id].container}`);
  if (process.platform === 'win32') exec(`taskkill /pid ${run.child.pid} /T /F`); else run.child.kill('SIGTERM');
}

const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

async function liveApi(req, res, url) {
  // The custom header forces a CORS preflight, which this server never grants: another site
  // cannot start a run from a visitor's browser.
  if (!isLocal(req) || (req.method === 'POST' && req.headers['x-live'] !== '1')) { res.writeHead(403); res.end(); return; }
  if (url === '/live/stream') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(': connected\n\n');
    for (const e of live.run?.events ?? []) res.write(`data: ${JSON.stringify(e)}\n\n`);
    live.clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => { clearInterval(ping); live.clients.delete(res); });
    return;
  }
  const reply = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (url === '/live/state') return reply(200, { id: live.run?.id ?? null, running: !!live.run?.running });
  if (url.startsWith('/live/start/') && req.method === 'POST') {
    const id = url.slice('/live/start/'.length);
    if (!LIVE[id]) return reply(404, { error: 'test inconnu' });
    if (live.run?.running) return reply(409, { error: `un test est déjà en cours : ${live.run.id}` });
    startRun(id);
    return reply(202, { id });
  }
  if (url === '/live/stop' && req.method === 'POST') { stopRun(); return reply(202, {}); }
  reply(404, {});
}

createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
  if (url === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(await status()));
    return;
  }
  if (url.startsWith('/live/')) { await liveApi(req, res, url); return; }
  const [prefix, dir] = ROUTES.find(([p]) => url.startsWith(p));
  const base = join(ROOT, dir);
  let path = normalize(join(base, url.slice(prefix.length)));
  if (!path.startsWith(base)) { res.writeHead(403); res.end(); return; }
  if (existsSync(path) && statSync(path).isDirectory()) {
    if (!url.endsWith('/')) { res.writeHead(301, { Location: url + '/' }); res.end(); return; }
    path = join(path, 'index.html');
  }
  if (!existsSync(path)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Introuvable : ${url}\nCe rapport n'a pas encore été généré sur ce poste.`);
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(readFileSync(path));
}).listen(PORT, () => {
  const address = `http://localhost:${PORT}`;
  console.log(`Démo : ${address}   ·   démo en direct : ${address}/live.html   (Ctrl+C pour arrêter)`);
  if (!process.argv.includes('--no-open')) {
    exec(process.platform === 'win32' ? `start "" "${address}"` : `xdg-open ${address}`);
  }
});
