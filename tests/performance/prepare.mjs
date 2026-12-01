// Creates the fictitious accounts the JMeter plans need and writes them to data/*.csv.
// Run against the test stack:  node tests/performance/prepare.mjs [apiUrl]
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const API = (process.argv[2] ?? 'http://localhost:18080') + '/api/v1';
const PASSWORD = 'correct-horse-battery-staple';
const DIR = new URL('./data/', import.meta.url);
mkdirSync(DIR, { recursive: true });

async function call(method, path, token, body, attempt = 1) {
  let response;
  try {
    response = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (networkError) {
    // The Docker port proxy occasionally resets a connection; a network error is retried.
    if (attempt >= 4) throw networkError;
    await new Promise((r) => setTimeout(r, 1000 * attempt));
    return call(method, path, token, body, attempt + 1);
  }
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} → ${response.status} ${text}`);
  return text ? JSON.parse(text) : undefined;
}

const sub = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).sub;
let adminToken;
async function admin() {
  adminToken ??= (await call('POST', '/auth/login', null, { email: 'admin@example.test', password: 'demo-admin-password-2026' })).accessToken;
  return adminToken;
}

async function register(prefix, role) {
  const email = `${prefix}-${randomUUID().slice(0, 8)}@example.test`;
  const body = await call('POST', '/auth/register', null, {
    email, password: PASSWORD, role, locale: 'fr', timeZone: 'Europe/Paris', country: 'FR',
    dateOfBirth: '1995-05-05', acceptedConsents: ['TERMS', 'PRIVACY'],
  });
  return { email, token: body.accessToken, id: sub(body.accessToken) };
}

async function patient(prefix, { ai = false } = {}) {
  const p = await register(prefix, 'PATIENT');
  for (const [step, body] of [
    ['ABOUT_YOU', { ageRange: 'AGE_25_34' }], ['CONCERNS', { concerns: ['ANXIETY'] }],
    ['GOALS', { goals: ['MANAGE_ANXIETY'] }],
    ['THERAPIST_PREFERENCES', { languages: ['fr'], languageStrength: 'PREFER', approaches: ['CBT'] }],
    ['SESSION_PREFERENCES', { formats: ['VIDEO'] }],
  ]) await call('PATCH', `/patients/me/onboarding/${step}`, p.token, body);
  await call('POST', '/patients/me/onboarding/complete', p.token);
  await call('POST', '/me/consents', p.token, { type: 'THERAPIST_DATA_ACCESS' });
  if (ai) {
    await call('POST', '/me/consents', p.token, { type: 'AI_PROCESSING' });
    await call('PUT', '/ai/settings', p.token, { personalRag: true, smartJournal: false });
  }
  return p;
}

async function therapist(prefix) {
  const t = await register(prefix, 'THERAPIST');
  await call('PUT', '/therapists/me/profile', t.token, {
    displayName: `Dr ${prefix}`, bio: 'Charge', yearsExperience: 5, gender: 'FEMALE',
    specializations: ['ANXIETY'], approaches: ['CBT'], languages: ['fr'], clientPopulations: ['Adults'],
  });
  await call('PUT', '/therapists/me/credentials', t.token, {
    licenseNumber: `PERF-${randomUUID().slice(0, 8)}`, licenseAuthority: 'Example Board', licenseExpiresAt: '2032-01-01', credentials: [],
  });
  await call('PUT', '/therapists/me/session-types', t.token, {
    sessionTypes: [{ format: 'VIDEO', durationMinutes: 60, priceMinor: 6000, currency: 'EUR' }],
  });
  let caseId;
  for (let i = 0; i < 60 && !caseId; i++) {
    const page = await call('GET', `/admin/therapists/verification?status=PENDING&therapistId=${t.id}&size=100`, await admin());
    caseId = page.content.find((c) => c.therapistId === t.id && c.licenseExpiresAt)?.id;
    if (!caseId) await new Promise((r) => setTimeout(r, 500));
  }
  await call('POST', `/admin/therapists/verification/${caseId}/start-review`, await admin());
  await call('POST', `/admin/therapists/verification/${caseId}/approve`, await admin(), { notes: 'perf' });
  const days = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
  await call('PUT', '/therapists/me/availability', t.token, {
    rules: days.map((dayOfWeek) => ({ dayOfWeek, startLocalTime: '08:00', endLocalTime: '20:00', slotMinutes: 60, bufferMinutes: 0, formats: ['VIDEO'] })),
  });
  return t;
}

import { existsSync } from 'node:fs';
const done = (name) => existsSync(new URL(name, DIR));
const csv = (name, header, rows) => writeFileSync(new URL(name, DIR), [header, ...rows].join('\n') + '\n');
const times = async (n, f) => { const out = []; for (let i = 0; i < n; i++) out.push(await f(i)); return out; };

if (!done('login-users.csv')) {
console.log('login users…');
const loginUsers = await times(20, () => register('perf-login', 'PATIENT'));
csv('login-users.csv', 'email,password', loginUsers.map((u) => `${u.email},${PASSWORD}`));
}

if (!done('match-users.csv')) {
console.log('matching patients…');
const matchers = await times(50, () => patient('perf-match'));
csv('match-users.csv', 'email,password', matchers.map((u) => `${u.email},${PASSWORD}`));
}

console.log('booking: one therapist, 50 patients, 10 slots…');
const booked = await therapist('perf-booking');
const bookers = await times(50, async () => {
  const p = await patient('perf-book');
  await call('POST', '/care/relationships', p.token, { therapistId: booked.id, scopes: ['INTAKE'] });
  return p;
});
const from = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
const to = new Date(Date.now() + 13 * 86_400_000).toISOString().slice(0, 10);
const slots = (await call('GET', `/therapists/${booked.id}/slots?from=${from}&to=${to}&format=VIDEO`, bookers[0].token)).slice(0, 10);
csv('book-users.csv', 'email,password,therapistId,startsAt', bookers.map((u, i) => `${u.email},${PASSWORD},${booked.id},${slots[i % 10].startsAt}`));
writeFileSync(new URL('booking-therapist.txt', DIR), booked.id + '\n');

console.log('dashboard therapists…');
const therapists = await times(15, () => therapist('perf-dash'));
csv('dash-users.csv', 'email,password', therapists.map((t) => `${t.email},${PASSWORD}`));

console.log('AI patients…');
const asking = await times(3, async () => {
  const p = await patient('perf-rag', { ai: true });
  for (const body of ['La marche du soir m’aide à dormir.', 'Le travail me stresse.', 'Lire me calme.', 'J’ai revu une amie.', 'Journée calme.'])
    await call('POST', '/journal/entries', p.token, { title: 'Perf', body, mood: 6 });
  return p;
});
csv('rag-users.csv', 'email,password', asking.map((u) => `${u.email},${PASSWORD}`));
console.log('done');
