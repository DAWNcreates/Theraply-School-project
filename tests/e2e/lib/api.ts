import { APIRequestContext, expect, request } from '@playwright/test';
import { randomUUID } from 'node:crypto';

/**
 * Sets up preconditions through the REST API so that each spec drives the browser only for the
 * journey it is about. Every account carries the case id in its synthetic address, so cases never
 * share data even though the deployed database is shared.
 */
export const API_URL = process.env.THERAPLY_API_URL ?? 'http://localhost:18080';
export const PASSWORD = 'correct-horse-battery-staple';
const ADMIN = { email: 'admin@example.test', password: 'demo-admin-password-2026' };

export interface Account {
  userId: string;
  email: string;
  password: string;
  token: string;
}

export class Api {
  private adminToken?: string;

  private constructor(private readonly http: APIRequestContext) {}

  static async create(): Promise<Api> {
    return new Api(await request.newContext({ baseURL: API_URL }));
  }

  async dispose(): Promise<void> {
    await this.http.dispose();
  }

  private auth(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  async call(method: string, path: string, token?: string, data?: unknown) {
    const response = await this.http.fetch(`/api/v1${path}`, {
      method,
      headers: token ? this.auth(token) : {},
      data,
    });
    return response;
  }

  async ok(method: string, path: string, token?: string, data?: unknown) {
    const response = await this.call(method, path, token, data);
    expect(response.ok(), `${method} ${path} → ${response.status()} ${await response.text()}`).toBeTruthy();
    const text = await response.text();
    return text ? JSON.parse(text) : undefined;
  }

  static email(caseId: string): string {
    return `${caseId.toLowerCase()}-${randomUUID().slice(0, 8)}@example.test`;
  }

  async login(email: string, password: string): Promise<Account> {
    const body = await this.ok('POST', '/auth/login', undefined, { email, password });
    return { userId: subject(body.accessToken), email, password, token: body.accessToken };
  }

  async admin(): Promise<string> {
    this.adminToken ??= (await this.login(ADMIN.email, ADMIN.password)).token;
    return this.adminToken;
  }

  async register(caseId: string, role: 'PATIENT' | 'THERAPIST', locale = 'fr'): Promise<Account> {
    const email = Api.email(caseId);
    const body = await this.ok('POST', '/auth/register', undefined, {
      email,
      password: PASSWORD,
      role,
      locale,
      timeZone: 'Europe/Paris',
      country: 'FR',
      dateOfBirth: '1995-05-05',
      acceptedConsents: ['TERMS', 'PRIVACY'],
    });
    return { userId: subject(body.accessToken), email, password: PASSWORD, token: body.accessToken };
  }

  async consent(who: Account, type: string): Promise<void> {
    await this.ok('POST', '/me/consents', who.token, { type });
  }

  async onboardedPatient(caseId: string, locale = 'fr'): Promise<Account> {
    const patient = await this.register(caseId, 'PATIENT', locale);
    const steps: [string, unknown][] = [
      ['ABOUT_YOU', { ageRange: 'AGE_25_34' }],
      ['CONCERNS', { concerns: ['ANXIETY', 'SLEEP'] }],
      ['GOALS', { goals: ['MANAGE_ANXIETY'] }],
      ['THERAPIST_PREFERENCES', { languages: ['fr'], languageStrength: 'PREFER', approaches: ['CBT'] }],
      ['SESSION_PREFERENCES', { formats: ['VIDEO'] }],
    ];
    for (const [step, body] of steps) {
      await this.ok('PATCH', `/patients/me/onboarding/${step}`, patient.token, body);
    }
    await this.ok('POST', '/patients/me/onboarding/complete', patient.token);
    await this.consent(patient, 'THERAPIST_DATA_ACCESS');
    return patient;
  }

  /** A therapist approved by the administrator, available every day 08:00–20:00. */
  async verifiedTherapist(caseId: string): Promise<Account> {
    const therapist = await this.register(caseId, 'THERAPIST');
    await this.ok('PUT', '/therapists/me/profile', therapist.token, {
      displayName: `Dr ${caseId}`,
      bio: `Thérapeute de test ${caseId}`,
      yearsExperience: 5,
      gender: 'FEMALE',
      specializations: ['ANXIETY', 'SLEEP'],
      approaches: ['CBT'],
      languages: ['fr', 'en'],
      clientPopulations: ['Adults'],
    });
    await this.ok('PUT', '/therapists/me/credentials', therapist.token, {
      licenseNumber: `SYNTH-${randomUUID().slice(0, 8)}`,
      licenseAuthority: 'Example Board',
      licenseExpiresAt: '2032-01-01',
      credentials: [],
    });
    await this.ok('PUT', '/therapists/me/session-types', therapist.token, {
      sessionTypes: [{ format: 'VIDEO', durationMinutes: 60, priceMinor: 6000, currency: 'EUR' }],
    });
    await this.approve(therapist.userId);
    const days = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
    await this.ok('PUT', '/therapists/me/availability', therapist.token, {
      rules: days.map((dayOfWeek) => ({
        dayOfWeek,
        startLocalTime: '08:00',
        endLocalTime: '20:00',
        slotMinutes: 60,
        bufferMinutes: 0,
        formats: ['VIDEO'],
      })),
    });
    return therapist;
  }

  async pendingVerificationCase(therapistId: string): Promise<string> {
    const admin = await this.admin();
    return eventually(`a verification case for ${therapistId}`, async () => {
      const page = await this.ok(
        'GET',
        `/admin/therapists/verification?status=PENDING&therapistId=${therapistId}&size=100`,
        admin,
      );
      const found = page.content.find(
        (c: { therapistId: string; licenseExpiresAt: string | null }) =>
          c.therapistId === therapistId && c.licenseExpiresAt,
      );
      return found?.id;
    });
  }

  async approve(therapistId: string): Promise<void> {
    const admin = await this.admin();
    const caseId = await this.pendingVerificationCase(therapistId);
    await this.ok('POST', `/admin/therapists/verification/${caseId}/start-review`, admin);
    await this.ok('POST', `/admin/therapists/verification/${caseId}/approve`, admin, { notes: 'E2E' });
  }

  async startCare(patient: Account, therapistId: string, scopes = ['INTAKE', 'MOOD']): Promise<string> {
    const body = await this.ok('POST', '/care/relationships', patient.token, { therapistId, scopes });
    return body.relationshipId;
  }

  async firstSlot(who: Account, therapistId: string, daysAhead = 3): Promise<string> {
    const from = new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + (daysAhead + 6) * 86_400_000).toISOString().slice(0, 10);
    const slots = await this.ok('GET', `/therapists/${therapistId}/slots?from=${from}&to=${to}&format=VIDEO`, who.token);
    expect(slots.length).toBeGreaterThan(0);
    return slots[0].startsAt;
  }

  async book(patient: Account, therapistId: string, startsAt: string) {
    return this.ok('POST', '/appointments', patient.token, { therapistId, startsAt, format: 'VIDEO' });
  }

  async writeEntry(patient: Account, title: string, body: string): Promise<string> {
    return (await this.ok('POST', '/journal/entries', patient.token, { title, body, mood: 6 })).entryId;
  }

  async conversationOf(who: Account): Promise<string> {
    return eventually('a conversation', async () => {
      const list = await this.ok('GET', '/conversations', who.token);
      return list[0]?.conversationId;
    });
  }

  async send(who: Account, conversationId: string, body: string): Promise<void> {
    await this.ok('POST', `/conversations/${conversationId}/messages`, who.token, {
      messageId: randomUUID(),
      type: 'TEXT',
      body,
    });
  }

  async advanceClock(iso: string): Promise<void> {
    await this.ok('POST', '/demo/clock', undefined, { advanceBy: iso });
  }

  /** The server's current time (the demo clock), for syncing the browser's clock to it. */
  async serverNow(): Promise<Date> {
    return new Date((await this.ok('GET', '/demo/clock')).now);
  }

  async resetClock(): Promise<void> {
    await this.call('DELETE', '/demo/clock');
  }
}

/** Polls until the probe returns a value: module events are handled after commit. */
export async function eventually<T>(what: string, probe: () => Promise<T | undefined>, timeoutMs = 60_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await probe();
    if (value !== undefined && value !== null) return value;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

function subject(jwt: string): string {
  return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).sub;
}
