// Creates only the three AI patients of the RAG plan (TC-PERF-005), one at a time with pauses.
// prepare.mjs creates them concurrently; with the real model, each entry starts AI work that holds
// a database connection during the provider call, and the pool runs dry (ANO-04).
//   node tests/performance/prepare-rag.mjs [apiUrl]
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const API = (process.argv[2] ?? 'http://localhost:18080') + '/api/v1';
const PASSWORD = 'correct-horse-battery-staple';
const DIR = new URL('./data/', import.meta.url);
mkdirSync(DIR, { recursive: true });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, path, token, body) {
  const response = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} → ${response.status} ${text}`);
  return text ? JSON.parse(text) : undefined;
}

const users = [];
for (let i = 0; i < 3; i++) {
  const email = `perf-rag-${randomUUID().slice(0, 8)}@example.test`;
  const { accessToken: token } = await call('POST', '/auth/register', null, {
    email, password: PASSWORD, role: 'PATIENT', locale: 'fr', timeZone: 'Europe/Paris', country: 'FR',
    dateOfBirth: '1995-05-05', acceptedConsents: ['TERMS', 'PRIVACY'],
  });
  await call('POST', '/me/consents', token, { type: 'AI_PROCESSING' });
  await call('PUT', '/ai/settings', token, { personalRag: true, smartJournal: false });
  for (const body of ['La marche du soir m’aide à dormir.', 'Le travail me stresse.', 'Lire me calme.', 'J’ai revu une amie.', 'Journée calme.']) {
    await call('POST', '/journal/entries', token, { title: 'Perf', body, mood: 6 });
    await pause(3000);
  }
  users.push(email);
  console.log(`AI patient ${i + 1}/3 ready`);
}
writeFileSync(new URL('rag-users.csv', DIR), ['email,password', ...users.map((e) => `${e},${PASSWORD}`)].join('\n') + '\n');
console.log('done');
