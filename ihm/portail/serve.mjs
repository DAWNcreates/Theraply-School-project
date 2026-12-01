// Theraply — portail. One local address for the three design pieces:
//   /             the portal (this folder)
//   /maquette/    the interactive HCI mockup (built copy: ihm/maquette/dist/frontend/browser)
//   /storyboards/ the four storyboards (ihm/storyboards)
//   /graphe/      the task-analysis graph (ihm/analyse-des-taches)
//
//   node ihm/portail/serve.mjs            → http://localhost:4100
//   PORT=4200 node ihm/portail/serve.mjs  (another port)
//
// No dependencies: Node 22+ only.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';

const here = resolve(fileURLToPath(new URL('.', import.meta.url)));
// ihm/: the mockup, the storyboards and the task graph sit next to the portal.
const root = resolve(here, '..');
const port = Number(process.env.PORT ?? 4100);

const mockupDir = join(root, 'maquette', 'dist', 'frontend', 'browser');

// Longest prefix first. `spa` serves index.html for unknown paths (Angular routes);
// `base` rewrites <base href="/"> so the mockup works under /maquette/.
const mounts = [
  { prefix: '/maquette-apercus/', dir: join(root, 'maquette', 'docs', 'apercus') },
  { prefix: '/maquette/', dir: mockupDir, spa: true, base: '/maquette/' },
  { prefix: '/storyboards/', dir: join(root, 'storyboards') },
  { prefix: '/graphe/', dir: join(root, 'analyse-des-taches') },
  { prefix: '/', dir: here },
];

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

// Never serve the server itself, the launcher or tooling folders.
const hidden = /(^|[\\/])(\.|node_modules)|serve\.mjs$|\.cmd$/;

async function fileFor(mount, rest) {
  const target = normalize(join(mount.dir, decodeURIComponent(rest)));
  if (target !== mount.dir && !target.startsWith(mount.dir + sep)) return null; // path traversal
  if (hidden.test(target.slice(mount.dir.length))) return null;
  try {
    const info = await stat(target);
    if (info.isFile()) return target;
    if (info.isDirectory() && existsSync(join(target, 'index.html'))) return join(target, 'index.html');
  } catch {
    // not found: fall through
  }
  return null;
}

async function send(res, file, mount) {
  let body = await readFile(file);
  const type = types[extname(file).toLowerCase()] ?? 'application/octet-stream';
  if (mount.base && file.endsWith('index.html')) {
    body = Buffer.from(body.toString('utf8').replace('<base href="/">', `<base href="${mount.base}">`));
  }
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  res.end(body);
}

function notFound(res, message = 'Page introuvable.') {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(message);
}

const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;

    // /maquette → /maquette/ (and the same for every mount), so relative links resolve.
    const bare = mounts.find((m) => m.prefix !== '/' && path === m.prefix.slice(0, -1));
    if (bare) {
      res.writeHead(301, { Location: bare.prefix });
      return res.end();
    }

    const mount = mounts.find((m) => path.startsWith(m.prefix));
    if (mount.dir === mockupDir && !existsSync(mockupDir)) {
      return notFound(res, 'La maquette n’est pas construite. Lancer une fois : cd ihm/maquette && npm install && npm run build');
    }

    const file = await fileFor(mount, path.slice(mount.prefix.length));
    if (file) return send(res, file, mount);

    // Angular deep link (e.g. /maquette/patient/journal): hand the route to the app.
    if (mount.spa && !extname(path)) return send(res, join(mount.dir, 'index.html'), mount);

    notFound(res);
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Erreur du serveur local.');
    console.error(error);
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Le port ${port} est déjà pris. Essayer : PORT=${port + 1} node ihm/portail/serve.mjs`);
    process.exit(1);
  }
  throw error;
});

server.listen(port, '127.0.0.1', () => {
  const url = `http://localhost:${port}/`;
  console.log(`Portail Theraply : ${url}`);
  console.log('  /maquette/     maquette interactive');
  console.log('  /storyboards/  storyboards');
  console.log('  /graphe/       analyse des tâches');
  console.log('Ctrl + C pour arrêter.');
  if (process.argv.includes('--open')) {
    const opener = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open ${url}` : `xdg-open ${url}`;
    exec(opener);
  }
});
