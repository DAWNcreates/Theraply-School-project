/**
 * Le faux serveur de la maquette.
 *
 * <p>Il remplace l'API Spring : chaque appel de l'interface arrive ici et reçoit une réponse de la
 * même forme que celle du vrai serveur, construite à partir des données fictives. L'état vit en
 * mémoire : ce que l'on crée pendant une démonstration (une entrée de journal, un rendez-vous, un
 * message) reste visible jusqu'au rechargement de la page.
 */
import { Subject } from 'rxjs';
import { problem } from '../api-error';
import type { Me } from '../auth';
import type { AiAnswer, Appointment, CheckIn, Goal, JournalEntry, Message, Recommendation, Relationship, SharingScope, Slot, TherapySession } from '../models';
import * as D from './data';

type Q = Record<string, unknown>;
type Handler = (p: Record<string, string>, body: any, q: Q) => unknown;

export interface LiveEvent {
  kind: 'message' | 'typing';
  conversationId: string;
  senderId: string;
  messageId?: string;
  typing?: boolean;
  sentAt?: string;
}

const USER_KEY = 'maquette.user';
/** The demo's state, kept per tab: a reload keeps what was written, a new tab starts afresh. */
const STATE_KEY = 'maquette.etat.v2';
const ALL_SCOPES: SharingScope[] = ['INTAKE', 'MOOD', 'GOALS', 'WORKSHEETS', 'SESSION_SUMMARIES'];

class Store {
  users = new Map<string, Me & { name: string }>(D.PERSONAS.map((p) => [p.user.id, { ...p.user, name: p.name }]));
  profiles = D.profiles();
  therapists = D.therapists();
  relationships = D.relationships();
  appointments = D.appointments();
  sessionState = new Map<string, Partial<TherapySession>>();
  summaries = new Map<string, string>();
  wrapUps = new Map<string, { done: Set<string>; completedAt?: string }>();
  checkIns = D.checkIns();
  journal = D.journal();
  shares = new Map<string, Set<string>>();
  goals = D.goals();
  activities = structuredClone(D.ACTIVITIES);
  goalReviews = structuredClone(D.REVIEWS);
  templates = D.TEMPLATES;
  assignments = D.assignments();
  submissions = structuredClone(D.SUBMISSIONS);
  wsReviews = structuredClone(D.WORKSHEET_REVIEWS);
  conversations = D.conversations();
  messages = D.messages();
  content = D.library();
  progress = new Map<string, Map<string, { itemId: string; percent: number; completedAt?: string }>>();
  notifications = D.notifications();
  notes = D.notes();
  revisions = new Map<string, { revision: number; content: string; createdAt: string }[]>([
    ['nt-1', [{ revision: 1, content: 'Anxiété anticipatoire avant les examens. Endormissement tardif.', createdAt: D.at(-21, 15) }]],
  ]);
  rules: Record<string, { dayOfWeek: string; startLocalTime: string; endLocalTime: string; slotMinutes: number; bufferMinutes: number; formats: string[] }[]> = {
    [D.YOUSSEF]: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'].flatMap((d) => [
      { dayOfWeek: d, startLocalTime: '09:00', endLocalTime: '12:00', slotMinutes: 50, bufferMinutes: 10, formats: ['VIDEO', 'AUDIO'] },
      { dayOfWeek: d, startLocalTime: '14:00', endLocalTime: '18:00', slotMinutes: 50, bufferMinutes: 10, formats: ['VIDEO', 'AUDIO', 'TEXT'] },
    ]),
    [D.AMEL]: [
      ...['MONDAY', 'TUESDAY', 'THURSDAY'].map((d) => ({ dayOfWeek: d, startLocalTime: '09:00', endLocalTime: '13:00', slotMinutes: 50, bufferMinutes: 10, formats: ['AUDIO', 'VIDEO'] })),
      { dayOfWeek: 'WEDNESDAY', startLocalTime: '14:00', endLocalTime: '17:00', slotMinutes: 50, bufferMinutes: 10, formats: ['AUDIO'] },
      { dayOfWeek: 'FRIDAY', startLocalTime: '09:00', endLocalTime: '12:00', slotMinutes: 50, bufferMinutes: 10, formats: ['AUDIO', 'VIDEO'] },
    ],
  };
  exceptions: Record<string, { id: string; startsAt: string; endsAt: string; kind: 'BLOCK' | 'EXTRA'; note?: string }[]> = {
    [D.YOUSSEF]: [{ id: 'ex-1', startsAt: D.at(9, 9), endsAt: D.at(9, 18), kind: 'BLOCK', note: 'Colloque de psychologie clinique' }],
    [D.AMEL]: [{ id: 'ex-2', startsAt: D.at(12, 9), endsAt: D.at(12, 13), kind: 'BLOCK', note: 'Groupe de parole, association des aidants' }],
  };
  policies: Record<string, { autoConfirm: boolean; minNoticeMinutes: number; cancellationWindowMinutes: number; maxReschedules: number }> = {
    [D.YOUSSEF]: { autoConfirm: true, minNoticeMinutes: 720, cancellationWindowMinutes: 1440, maxReschedules: 3 },
    [D.AMEL]: { autoConfirm: false, minNoticeMinutes: 1440, cancellationWindowMinutes: 1440, maxReschedules: 2 },
  };
  /** Verification of new therapists; the fixtures are all verified. */
  verification = new Map<string, string>();
  credentials: Record<string, { licenseNumber: string; licenseAuthority: string; licenseExpiresAt: string; maxActivePatients: number }> = {
    [D.YOUSSEF]: { licenseNumber: 'PSY-2026-0412', licenseAuthority: 'Ministère de la Santé', licenseExpiresAt: '2028-12-31', maxActivePatients: 25 },
    [D.AMEL]: { licenseNumber: 'PSY-2010-0088', licenseAuthority: 'Ministère de la Santé', licenseExpiresAt: '2027-06-30', maxActivePatients: 30 },
  };
  reviews: Record<string, { reviewId: string; rating: number; comment?: string; createdAt: string }[]> = { [D.YOUSSEF]: D.REVIEWS_OF_YOUSSEF, [D.AMEL]: D.REVIEWS_OF_AMEL };
  aiSettings = new Map<string, { smartJournal: boolean; personalRag: boolean }>([[D.LINA, { smartJournal: true, personalRag: true }], [D.HABIB, { smartJournal: false, personalRag: false }]]);
  consents = new Map<string, Set<string>>([[D.LINA, new Set(['TERMS', 'PRIVACY', 'THERAPIST_DATA_ACCESS', 'AI_PROCESSING', 'JOURNAL_SHARING'])], [D.HABIB, new Set(['TERMS', 'PRIVACY', 'THERAPIST_DATA_ACCESS', 'JOURNAL_SHARING'])]]);
  preferences = new Map<string, { type: string; channel: 'IN_APP' | 'EMAIL' | 'SMS' | 'PUSH'; enabled: boolean }[]>();
  subscriptions = new Map<string, { subscriptionId: string; planId: string; status: 'ACTIVE' | 'CANCELLED'; currentPeriodStart: string; currentPeriodEnd: string; cancelAtPeriodEnd: boolean }[]>([
    [D.LINA, [{ subscriptionId: 'sub-lina', planId: 'plan-serenite', status: 'ACTIVE', currentPeriodStart: D.at(-12), currentPeriodEnd: D.at(18), cancelAtPeriodEnd: false }]],
  ]);
  calendarFeed = new Set<string>();

  constructor() {
    for (const n of this.journal) {
      if (n.patientId === D.LINA && /oral|séance/i.test(n.title ?? '')) this.shares.set(n.entryId, new Set([D.YOUSSEF]));
      if (n.patientId === D.HABIB && /Lettre/.test(n.title ?? '')) this.shares.set(n.entryId, new Set([D.AMEL]));
    }
    const lina7 = this.appointments.find((a) => a.patientId === D.LINA && a.status === 'COMPLETED' && Date.now() - new Date(a.startsAt).getTime() < 8 * 86_400_000);
    const karim = this.appointments.find((a) => a.patientId === D.KARIM && a.status === 'COMPLETED');
    if (lina7) {
      this.wrapUps.set('ses-' + lina7.appointmentId, { done: new Set(['SUMMARY', 'PRIVATE_NOTE']) });
      this.summaries.set('ses-' + lina7.appointmentId, 'Nous avons travaillé sur la différence entre une pensée et un fait. Pour jeudi : remplir la fiche « Restructuration des pensées » après une soirée de révision.');
    }
    if (karim) this.wrapUps.set('ses-' + karim.appointmentId, { done: new Set() });
    // What each patient reads after a session, oldest first.
    const said: Record<string, string[]> = {
      [D.HABIB]: [
        'Première séance : vous m’avez présenté Fatma, et les quarante-six ans passés ensemble. Rien à faire d’ici la prochaine fois, sauf prendre soin de vous.',
        'Nous avons parlé des matins, les plus difficiles. Proposition : sortir marcher un peu chaque jour, même dix minutes.',
        'Vous avez noté vos nuits pendant une semaine. La marche du matin semble aider : gardons-la.',
        'Vous avez parlé de Fatma et de vos promenades au port. Exercice proposé : une lettre par semaine, à votre rythme.',
        'Vous êtes allé au marché seul pour la première fois. Ce n’est pas rien. La prochaine fois, nous parlerons du café du port et de Hédi.',
      ],
      [D.MOUNIRA]: [
        'Vous m’avez parlé de Saïda et de l’appel de 19 h. Proposition : écrire une lettre à Saïda, sans se presser.',
        'Votre lettre est commencée. Nous avons cherché ensemble qui pourrait vous appeler le soir : Najet a dit oui.',
      ],
      [D.SLIM]: ['Vous portez beaucoup pour votre famille depuis le décès de votre père. Nous avons parlé de la place qui reste pour votre propre chagrin.'],
    };
    for (const [patientId, texts] of Object.entries(said)) {
      const done = this.appointments.filter((x) => x.status === 'COMPLETED' && x.patientId === patientId).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      done.forEach((a, i) => texts[i] && this.summaries.set('ses-' + a.appointmentId, texts[i]));
    }
    // Lina's earlier sessions have their summaries too, not only the last one.
    const linaDone = this.appointments.filter((x) => x.status === 'COMPLETED' && x.patientId === D.LINA).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const linaSaid = [
      'Première séance : nous avons dessiné ensemble le cercle de l’anxiété avant les examens. Pour la semaine : noter vos nuits dans le journal de sommeil.',
      'Votre journal de sommeil montre le lien entre révisions au lit et réveils. Proposition : couper l’écran à 23 h.',
    ];
    linaDone.slice(0, 2).forEach((a, i) => this.summaries.set('ses-' + a.appointmentId, linaSaid[i]));
    // Amel still has two reports to finish: Slim's last session and Hela's.
    for (const patientId of [D.SLIM, D.HELA]) {
      const last = this.appointments.filter((x) => x.status === 'COMPLETED' && x.patientId === patientId).sort((a, b) => b.startsAt.localeCompare(a.startsAt))[0];
      if (last) this.wrapUps.set('ses-' + last.appointmentId, { done: new Set(patientId === D.SLIM ? ['PRIVATE_NOTE'] : []) });
    }
  }
}

export class MockBackend {
  private s = restore() ?? new Store();
  readonly live = new Subject<LiveEvent>();
  private readonly routes: { method: string; re: RegExp; keys: string[]; fn: Handler }[] = [];

  constructor() {
    this.define();
  }

  /** Writes the state to this tab's storage. Called after every request and every simulated event. */
  persist(): void {
    try {
      sessionStorage.setItem(STATE_KEY, JSON.stringify({ store: this.s, names: D.NAMES }, (_, v) => (v instanceof Map ? { __map: [...v.entries()] } : v instanceof Set ? { __set: [...v] } : v)));
    } catch {
      /* storage full or unavailable: the demo simply forgets on reload */
    }
  }

  /** Starts the demonstration again from the fixtures. */
  reset(): void {
    try {
      sessionStorage.removeItem(STATE_KEY);
      localStorage.removeItem(USER_KEY);
    } catch {
      /* nothing to clear */
    }
  }

  // ---------------------------------------------------------------- plumbing
  private on(method: string, pattern: string, fn: Handler): void {
    const keys: string[] = [];
    const re = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
    this.routes.push({ method, re, keys, fn });
  }

  handle(method: string, path: string, body: unknown, query: Q): unknown {
    for (const r of this.routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(path);
      if (m) {
        const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
        const result = r.fn(params, body ?? {}, query ?? {});
        if (method !== 'GET') this.persist();
        return result;
      }
    }
    console.warn(`[maquette] route inconnue : ${method} ${path}`);
    return method === 'GET' ? [] : {};
  }

  private me(): Me & { name: string } {
    const id = localStorage.getItem(USER_KEY);
    const user = id ? this.s.users.get(id) : undefined;
    if (!user) throw problem(401, 'Session expirée', 'Reconnectez-vous pour continuer.');
    return user;
  }
  private meId = () => this.me().id;
  private isTherapist = () => this.me().role === 'THERAPIST';
  private tokens(userId: string) {
    localStorage.setItem(USER_KEY, userId);
    return { accessToken: 'maquette.' + userId, refreshToken: 'maquette.refresh.' + userId, tokenType: 'Bearer', accessTokenExpiresAt: new Date(Date.now() + 3600_000).toISOString() };
  }
  signOut(): void {
    localStorage.removeItem(USER_KEY);
  }
  private name = (id: string) => D.NAMES[id] ?? this.s.users.get(id)?.name ?? 'Inconnu';
  private notify(userId: string, type: string, payload: Record<string, unknown>): void {
    (this.s.notifications[userId] ??= []).unshift({ notificationId: D.id('nt'), type, payload, status: 'SENT', createdAt: new Date().toISOString() });
  }
  private myRelationships(): Relationship[] {
    const me = this.meId();
    return this.s.relationships.filter((r) => (this.isTherapist() ? r.therapistId === me : r.patientId === me));
  }
  private activeCare(patientId: string) {
    return this.s.relationships.find((r) => r.patientId === patientId && r.status === 'ACTIVE');
  }

  // ---------------------------------------------------------------- routes
  private define(): void {
    const s = this.s;

    // ---- identity
    this.on('POST', '/auth/login', (_, b) => {
      const user = [...s.users.values()].find((u) => u.email.toLowerCase() === String(b.email ?? '').trim().toLowerCase());
      if (!user || !b.password) throw problem(401, 'Identifiants incorrects', 'L’adresse e-mail ou le mot de passe ne correspond à aucun compte de démonstration.', 'bad-credentials');
      return this.tokens(user.id);
    });
    this.on('POST', '/auth/register', (_, b) => {
      if ([...s.users.values()].some((u) => u.email === b.email)) throw problem(409, 'Adresse déjà utilisée', 'Un compte existe déjà avec cette adresse e-mail.', 'email-taken', [{ field: 'email', message: 'Cette adresse est déjà utilisée.' }]);
      const idv = b.role === 'THERAPIST' ? D.id('t') : D.id('p');
      const name = String(b.email).split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      s.users.set(idv, { id: idv, email: b.email, role: b.role, status: 'ACTIVE', locale: 'fr', timeZone: b.timeZone ?? 'Africa/Tunis', country: b.country ?? 'TN', dateOfBirth: b.dateOfBirth, phoneVerified: false, name });
      D.NAMES[idv] = name;
      if (b.role === 'THERAPIST') s.verification.set(idv, 'PENDING');
      if (b.role === 'PATIENT') {
        s.profiles[idv] = { patientId: idv, onboardingComplete: false, completedSteps: {}, remainingSteps: ['ABOUT_YOU', 'CONCERNS', 'GOALS', 'THERAPIST_PREFERENCES', 'SESSION_PREFERENCES'] };
        s.consents.set(idv, new Set(b.acceptedConsents ?? ['TERMS', 'PRIVACY']));
        this.notify(idv, 'WELCOME', {});
      }
      return this.tokens(idv);
    });
    this.on('POST', '/auth/logout', () => (this.signOut(), {}));
    this.on('POST', '/auth/refresh', () => this.tokens(this.meId()));
    this.on('GET', '/me', () => this.me());
    this.on('PATCH', '/me', (_, b) => Object.assign(this.me(), b));
    this.on('POST', '/me/phone/otp/request', () => ({ expiresInSeconds: 300 }));
    this.on('POST', '/me/phone/otp/verify', (_, b) => {
      if (!/^\d{6}$/.test(String(b.code ?? ''))) throw problem(422, 'Code invalide', 'Le code comporte six chiffres. Pour la maquette, n’importe quels six chiffres conviennent.', 'otp-invalid');
      return Object.assign(this.me(), { phoneVerified: true });
    });
    this.on('DELETE', '/me/account', () => ({ retained: ['Factures (obligation légale, 10 ans)', 'Journal d’audit des accès (5 ans)'] }));
    this.on('GET', '/me/export', () => {
      const me = this.meId();
      return { generatedAt: new Date().toISOString(), sections: { compte: [this.me()], journal: s.journal.filter((e) => e.patientId === me), bilans: s.checkIns[me] ?? [], objectifs: s.goals[me] ?? [] }, notIncluded: ['Les notes privées de votre thérapeute', 'Les journaux techniques de sécurité'] };
    });
    this.on('GET', '/me/consents', () => {
      const granted = s.consents.get(this.meId()) ?? new Set(['TERMS', 'PRIVACY']);
      return ['TERMS', 'PRIVACY', 'THERAPIST_DATA_ACCESS', 'AI_PROCESSING', 'JOURNAL_SHARING'].map((type) => ({ type, version: '2026-09', grantedAt: granted.has(type) ? D.at(-40) : undefined, active: granted.has(type) }));
    });
    this.on('POST', '/me/consents', (_, b) => {
      const set = s.consents.get(this.meId()) ?? new Set<string>();
      set.add(b.type);
      s.consents.set(this.meId(), set);
      return { type: b.type, active: true, grantedAt: new Date().toISOString(), version: '2026-09' };
    });
    this.on('DELETE', '/me/consents/:type', (p) => (s.consents.get(this.meId())?.delete(p['type']), {}));
    this.on('GET', '/me/preferences', () => {
      const me = this.meId();
      if (!s.preferences.has(me)) {
        const types = ['APPOINTMENT_REMINDER', 'NEW_MESSAGE', 'WORKSHEET_ASSIGNED', 'SESSION_SUMMARY_SHARED'];
        s.preferences.set(me, types.flatMap((type) => (['IN_APP', 'EMAIL', 'SMS', 'PUSH'] as const).map((channel) => ({ type, channel, enabled: channel === 'IN_APP' || (channel === 'EMAIL' && type !== 'NEW_MESSAGE') || (channel === 'SMS' && type === 'APPOINTMENT_REMINDER') }))));
      }
      return s.preferences.get(me);
    });
    this.on('PUT', '/me/preferences', (_, b) => (s.preferences.set(this.meId(), b.preferences), b.preferences));
    this.on('POST', '/me/calendar/feed', () => (s.calendarFeed.add(this.meId()), { feedUrl: `webcal://maquette.theraply.tn/calendrier/${this.meId()}.ics` }));
    this.on('DELETE', '/me/calendar/feed', () => (s.calendarFeed.delete(this.meId()), {}));

    // ---- patient profile and onboarding
    this.on('GET', '/patients/me/profile', () => (s.profiles[this.meId()] ??= { patientId: this.meId(), onboardingComplete: false, completedSteps: {}, remainingSteps: ['ABOUT_YOU', 'CONCERNS', 'GOALS', 'THERAPIST_PREFERENCES', 'SESSION_PREFERENCES'] }));
    this.on('PATCH', '/patients/me/onboarding/:step', (p, b) => {
      const profile = (s.profiles[this.meId()] ??= { patientId: this.meId(), onboardingComplete: false });
      // The step payloads use the API's request names; the profile stores them under its own.
      const { languages, formats, approaches, preferredGender, ...rest } = b;
      Object.assign(profile, rest);
      if (languages) profile.preferredLanguages = languages;
      if (formats) profile.preferredFormats = formats;
      if (approaches) profile.preferredApproaches = approaches;
      if (preferredGender !== undefined) profile.preferredTherapistGender = preferredGender;
      profile.completedSteps = { ...(profile.completedSteps ?? {}), [p['step']]: new Date().toISOString() };
      profile.remainingSteps = (profile.remainingSteps ?? []).filter((x) => x !== p['step']);
      return profile;
    });
    this.on('POST', '/patients/me/onboarding/complete', () => Object.assign(s.profiles[this.meId()], { onboardingComplete: true, onboardingCompletedAt: new Date().toISOString(), remainingSteps: [] }));

    // ---- therapists, matching, care
    // A therapist who has just registered has no profile yet: it is created empty, pending review.
    const own = () => {
      const me = this.meId();
      let t = s.therapists.find((x) => x.therapistId === me);
      if (!t) {
        t = { therapistId: me, displayName: this.name(me), bio: '', specializations: [], approaches: [], languages: ['fr'], clientPopulations: [], yearsExperience: 0, credentials: [], sessionTypes: [], acceptingNewPatients: false, aggregateRating: 0, reviewCount: 0 };
        s.therapists.push(t);
      }
      return t;
    };
    const ownView = () => {
      const me = this.meId();
      return { profile: own(), verificationStatus: s.verification.get(me) ?? 'VERIFIED', ...(s.credentials[me] ?? { licenseNumber: '', licenseAuthority: '', licenseExpiresAt: '', maxActivePatients: 20 }) };
    };
    this.on('GET', '/therapists/me/profile', ownView);
    const saveProfile: Handler = (_, b) => {
      const me = this.meId();
      Object.assign(own(), b.profile ?? b);
      Object.assign((s.credentials[me] ??= { licenseNumber: '', licenseAuthority: '', licenseExpiresAt: '', maxActivePatients: 20 }), b);
      return ownView();
    };
    this.on('PUT', '/therapists/me/profile', saveProfile);
    this.on('PUT', '/therapists/me/credentials', (p, b, q) => {
      const me = this.meId();
      const status = s.verification.get(me);
      if (status === 'PENDING' || status === 'REJECTED') {
        // The review is simulated: a few seconds, then a notification, as the platform team would.
        s.verification.set(me, 'IN_REVIEW');
        setTimeout(() => {
          s.verification.set(me, 'VERIFIED');
          this.notify(me, 'PROFILE_VERIFIED', {});
          this.persist();
        }, 8000);
      }
      return saveProfile(p, b, q);
    });
    this.on('PUT', '/therapists/me/session-types', saveProfile);
    this.on('PUT', '/therapists/me/accepting-patients', saveProfile);
    this.on('GET', '/therapists/me/availability', () => s.rules[this.meId()] ?? []);
    this.on('PUT', '/therapists/me/availability', (_, b) => (s.rules[this.meId()] = b.rules ?? []));
    this.on('GET', '/therapists/me/availability/exceptions', () => s.exceptions[this.meId()] ?? []);
    this.on('POST', '/therapists/me/availability/exceptions', (_, b) => {
      const e = { id: D.id('ex'), ...b };
      (s.exceptions[this.meId()] ??= []).push(e);
      return e;
    });
    this.on('DELETE', '/therapists/me/availability/exceptions/:id', (p) => ((s.exceptions[this.meId()] = (s.exceptions[this.meId()] ?? []).filter((e) => e.id !== p['id'])), {}));
    this.on('GET', '/therapists/me/booking-policy', () => s.policies[this.meId()] ?? { autoConfirm: true, minNoticeMinutes: 720, cancellationWindowMinutes: 1440, maxReschedules: 3 });
    this.on('PUT', '/therapists/me/booking-policy', (_, b) => (s.policies[this.meId()] = { ...s.policies[this.meId()], ...b }));
    this.on('GET', '/therapists/:id/slots', (p, _, q) => this.slots(p['id'], q));
    this.on('GET', '/therapists/:id/reviews', (p) => s.reviews[p['id'] === 'me' ? this.meId() : p['id']] ?? []);
    this.on('GET', '/therapists/:id', (p) => {
      const t = s.therapists.find((x) => x.therapistId === p['id']);
      if (!t) throw problem(404, 'Thérapeute introuvable');
      return t;
    });
    this.on('POST', '/matching/runs', () => this.match());
    this.on('POST', '/matching/change-requests', () => ({ request: { requestId: D.id('chg') }, run: this.match(true) }));
    const choose: Handler = (_, b) => {
      const me = this.meId();
      for (const r of s.relationships) if (r.patientId === me && r.status === 'ACTIVE') Object.assign(r, { status: 'ENDED', endedAt: new Date().toISOString(), endReasonCode: 'PATIENT_SWITCHED' });
      const rel: Relationship = { relationshipId: D.id('rel'), patientId: me, therapistId: b.therapistId, status: 'ACTIVE', grantedScopes: b.scopes ?? ALL_SCOPES, startedAt: new Date().toISOString() };
      s.relationships.push(rel);
      (s.consents.get(me) ?? s.consents.set(me, new Set()).get(me)!).add('THERAPIST_DATA_ACCESS');
      s.conversations.unshift({ conversationId: D.id('cv'), patientId: me, therapistId: b.therapistId, status: 'OPEN', lastMessageAt: new Date().toISOString(), unreadCount: 0 });
      return rel;
    };
    this.on('POST', '/care/relationships', choose);
    this.on('POST', '/matching/change-requests/:id/select', choose);
    this.on('GET', '/care/relationships/me', () => {
      const mine = this.myRelationships();
      return { active: this.isTherapist() ? undefined : mine.find((r) => r.status === 'ACTIVE'), history: mine, availableScopes: ALL_SCOPES, defaultScopes: ['INTAKE', 'MOOD', 'GOALS', 'WORKSHEETS'] };
    });
    this.on('PUT', '/care/relationships/:id/scopes', (p, b) => Object.assign(s.relationships.find((r) => r.relationshipId === p['id'])!, { grantedScopes: b.scopes }));
    this.on('POST', '/care/relationships/:id/end', (p, b) => Object.assign(s.relationships.find((r) => r.relationshipId === p['id'])!, { status: 'ENDED', endedAt: new Date().toISOString(), endReasonCode: b.reasonCode }));

    // ---- appointments and sessions
    this.on('GET', '/appointments', () => {
      const me = this.meId();
      return s.appointments.filter((a) => a.patientId === me || a.therapistId === me);
    });
    this.on('POST', '/appointments', (_, b) => {
      const me = this.meId(), therapist = s.therapists.find((t) => t.therapistId === b.therapistId);
      const price = therapist?.sessionTypes?.find((x) => x.format === b.format)?.priceMinor ?? 6000;
      const auto = s.policies[b.therapistId]?.autoConfirm ?? true;
      const a: Appointment = { appointmentId: D.id('apt'), patientId: me, therapistId: b.therapistId, startsAt: b.startsAt, endsAt: new Date(new Date(b.startsAt).getTime() + 50 * 60_000).toISOString(), patientZone: 'Africa/Tunis', format: b.format ?? 'VIDEO', status: auto ? 'CONFIRMED' : 'REQUESTED', priceMinor: price, currency: 'TND', rescheduleCount: 0 };
      s.appointments.push(a);
      this.notify(b.therapistId, auto ? 'APPOINTMENT_BOOKED' : 'APPOINTMENT_REQUESTED', { patientName: this.name(me), startsAt: a.startsAt });
      return a;
    });
    const appt = (idv: string) => {
      const a = s.appointments.find((x) => x.appointmentId === idv);
      if (!a) throw problem(404, 'Rendez-vous introuvable');
      return a;
    };
    this.on('POST', '/appointments/:id/confirm', (p) => Object.assign(appt(p['id']), { status: 'CONFIRMED' }));
    this.on('POST', '/appointments/:id/cancel', (p) => Object.assign(appt(p['id']), { status: 'CANCELLED' }));
    this.on('POST', '/appointments/:id/outcome', (p, b) => Object.assign(appt(p['id']), { status: b.outcome === 'NO_SHOW' ? 'NO_SHOW' : 'COMPLETED' }));
    this.on('POST', '/appointments/:id/reschedule', (p, b) => {
      const old = appt(p['id']);
      if ((old.rescheduleCount ?? 0) >= 3) throw problem(409, 'Report impossible', 'Ce rendez-vous a déjà été reporté trois fois. Annulez-le puis réservez un nouveau créneau.', 'reschedule-limit');
      old.status = 'RESCHEDULED';
      const moved: Appointment = { ...old, appointmentId: D.id('apt'), startsAt: b.startsAt, endsAt: new Date(new Date(b.startsAt).getTime() + 50 * 60_000).toISOString(), status: 'CONFIRMED', rescheduleCount: (old.rescheduleCount ?? 0) + 1 };
      s.appointments.push(moved);
      return moved;
    });
    this.on('GET', '/sessions', () => this.sessions());
    const sess = (idv: string) => this.sessions(true).find((x) => x.sessionId === idv)!;
    this.on('POST', '/sessions/:id/join', (p) => {
      s.sessionState.set(p['id'], { ...(s.sessionState.get(p['id']) ?? {}), status: 'LIVE', startedAt: new Date().toISOString() });
      const x = sess(p['id']);
      return { sessionId: x.sessionId, status: 'LIVE', mode: x.mode, roomRef: 'salle-' + x.sessionId.slice(-6), token: 'jeton-demo', expiresInSeconds: 3600 };
    });
    const end: Handler = (p) => {
      s.sessionState.set(p['id'], { ...(s.sessionState.get(p['id']) ?? {}), status: 'ENDED', endedAt: new Date().toISOString() });
      if (!s.wrapUps.has(p['id'])) s.wrapUps.set(p['id'], { done: new Set() });
      return sess(p['id']);
    };
    // Leaving is not ending: the room stays open for the other person.
    this.on('POST', '/sessions/:id/leave', (p) => sess(p['id']));
    // Demonstration only: open the waiting room's door now instead of fifteen minutes before.
    this.on('POST', '/sessions/:id/demo-open', (p) => {
      s.sessionState.set(p['id'], { ...(s.sessionState.get(p['id']) ?? {}), demoOpen: true });
      return sess(p['id']);
    });
    this.on('POST', '/sessions/:id/end', end);
    this.on('POST', '/sessions/:id/quality', () => ({}));
    this.on('GET', '/sessions/wrap-ups/outstanding', () => [...s.wrapUps.entries()].filter(([idv, w]) => !w.completedAt && sess(idv)?.therapistId === this.meId()).map(([idv]) => this.wrapUp(idv)));
    this.on('GET', '/sessions/:id/wrap-up', (p) => this.wrapUp(p['id']));
    this.on('POST', '/sessions/:id/wrap-up/steps', (p, b) => ((s.wrapUps.get(p['id']) ?? s.wrapUps.set(p['id'], { done: new Set() }).get(p['id'])!).done.add(b.step), this.wrapUp(p['id'])));
    this.on('POST', '/sessions/:id/wrap-up/finish', (p) => (Object.assign(s.wrapUps.get(p['id'])!, { completedAt: new Date().toISOString() }), this.wrapUp(p['id'])));
    this.on('GET', '/sessions/:id/summary', (p) => ({ content: s.summaries.get(p['id']) ?? '' }));
    this.on('PUT', '/sessions/:id/summary', (p, b) => {
      s.summaries.set(p['id'], b.content);
      s.wrapUps.get(p['id'])?.done.add('SUMMARY');
      return { content: b.content };
    });

    // ---- wellbeing
    this.on('GET', '/patients/:id/checkins', (p) => s.checkIns[p['id'] === 'me' ? this.meId() : p['id']] ?? []);
    this.on('POST', '/checkins', (_, b) => {
      const c: CheckIn = { checkInId: D.id('ci'), occurredAt: new Date().toISOString(), ...b };
      (s.checkIns[this.meId()] ??= []).push(c);
      return c;
    });
    this.on('GET', '/patients/:id/progress/series', (p, _, q) => this.series(p['id'], String(q['metric'] ?? 'mood')));
    this.on('GET', '/patients/:id/goals', (p) => s.goals[p['id']] ?? []);
    this.on('POST', '/goals', (_, b) => {
      const g: Goal = { goalId: D.id('goal'), title: b.title, category: b.category, targetDate: b.targetDate, status: 'ACTIVE', createdAt: new Date().toISOString() };
      (s.goals[this.meId()] ??= []).unshift(g);
      return g;
    });
    const goal = (idv: string) => Object.values(s.goals).flat().find((g) => g.goalId === idv)!;
    this.on('POST', '/goals/:id/status', (p, b) => Object.assign(goal(p['id']), { status: b.status }));
    this.on('GET', '/goals/:id/activities', (p) => s.activities[p['id']] ?? []);
    this.on('POST', '/goals/:id/activities', (p, b) => {
      const a = { activityId: D.id('act'), title: b.title, kind: b.kind ?? 'HABIT', recurrence: b.recurrence, targetCount: b.targetCount, done: 0 };
      (s.activities[p['id']] ??= []).push(a);
      return a;
    });
    this.on('POST', '/activities/:id/logs', (p) => {
      const a = Object.values(s.activities).flat().find((x) => x.activityId === p['id']);
      if (a) a.done = (a.done ?? 0) + 1;
      return { logId: D.id('log'), loggedAt: new Date().toISOString() };
    });
    this.on('GET', '/goals/:id/reviews', (p) => s.goalReviews[p['id']] ?? []);
    this.on('POST', '/goals/:id/reviews', (p, b) => {
      const r = { reviewId: D.id('rv'), therapistId: this.meId(), comment: b.comment, createdAt: new Date().toISOString() };
      (s.goalReviews[p['id']] ??= []).push(r);
      return r;
    });

    // ---- journal
    this.on('GET', '/journal/entries', () => s.journal.filter((e) => e.patientId === this.meId()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    this.on('POST', '/journal/entries', (_, b) => {
      const e: JournalEntry = { entryId: D.id('jr'), patientId: this.meId(), title: b.title, body: b.body, mood: b.mood, tags: b.tags ?? [], createdAt: new Date().toISOString() };
      s.journal.push(e);
      return e;
    });
    this.on('PUT', '/journal/entries/:id', (p, b) => Object.assign(s.journal.find((e) => e.entryId === p['id'])!, b, { updatedAt: new Date().toISOString() }));
    this.on('DELETE', '/journal/entries/:id', (p) => ((s.journal = s.journal.filter((e) => e.entryId !== p['id'])), {}));
    this.on('GET', '/journal/shares', () => [...s.shares.entries()].flatMap(([entryId, set]) => [...set].map((therapistId) => ({ entryId, therapistId }))));
    this.on('POST', '/journal/entries/:id/share', (p, b) => ((s.shares.get(p['id']) ?? s.shares.set(p['id'], new Set()).get(p['id'])!).add(b.therapistId), {}));
    this.on('DELETE', '/journal/entries/:id/share/:therapistId', (p) => (s.shares.get(p['id'])?.delete(p['therapistId']), {}));
    this.on('GET', '/journal/patients/:id/shared', (p) => s.journal.filter((e) => e.patientId === p['id'] && s.shares.get(e.entryId)?.has(this.meId())));

    // ---- worksheets
    this.on('GET', '/worksheets/templates', () => s.templates);
    this.on('GET', '/worksheets/assignments', () => s.assignments.filter((a) => a.patientId === this.meId() || a.therapistId === this.meId()));
    this.on('GET', '/worksheets/patients/:id/assignments', (p) => s.assignments.filter((a) => a.patientId === p['id']));
    this.on('POST', '/worksheets/assignments', (_, b) => {
      const a = { assignmentId: D.id('as'), templateId: b.templateId, patientId: b.patientId, therapistId: this.meId(), status: 'ASSIGNED' as const, dueAt: b.dueAt, assignedAt: new Date().toISOString() };
      s.assignments.push(a);
      return a;
    });
    const asg = (idv: string) => s.assignments.find((a) => a.assignmentId === idv)!;
    this.on('POST', '/worksheets/assignments/:id/start', (p) => Object.assign(asg(p['id']), { status: 'IN_PROGRESS' }));
    this.on('GET', '/worksheets/assignments/:id/submission', (p) => {
      const sub = s.submissions[p['id']];
      if (!sub) throw problem(404, 'Pas encore de réponse');
      return sub;
    });
    this.on('POST', '/worksheets/assignments/:id/submit', (p, b) => {
      Object.assign(asg(p['id']), { status: 'SUBMITTED' });
      return (s.submissions[p['id']] = { assignmentId: p['id'], answers: b.answers ?? {}, submittedAt: new Date().toISOString() });
    });
    this.on('GET', '/worksheets/assignments/:id/review', (p) => {
      const r = s.wsReviews[p['id']];
      if (!r) throw problem(404, 'Pas encore relue');
      return r;
    });
    this.on('POST', '/worksheets/assignments/:id/review', (p, b) => {
      Object.assign(asg(p['id']), { status: 'REVIEWED' });
      return (s.wsReviews[p['id']] = { assignmentId: p['id'], comment: b.comment, reviewedAt: new Date().toISOString() });
    });

    // ---- messaging
    this.on('GET', '/conversations', () => {
      const me = this.meId();
      return s.conversations.filter((c) => c.patientId === me || c.therapistId === me).sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
    });
    this.on('GET', '/conversations/:id/messages', (p, _, q) => {
      const all = s.messages.filter((m) => m.conversationId === p['id']).sort((a, b) => b.sentAt.localeCompare(a.sentAt));
      const start = Number(q['cursor'] ?? 0), size = Number(q['size'] ?? 40);
      const page = all.slice(start, start + size);
      return { messages: page, nextCursor: start + size < all.length ? String(start + size) : undefined, hasMore: start + size < all.length };
    });
    this.on('POST', '/conversations/:id/messages', (p, b) => this.send(p['id'], b));
    this.on('POST', '/conversations/:id/read', (p) => {
      const me = this.meId();
      for (const m of s.messages) if (m.conversationId === p['id'] && m.senderId !== me && !m.readAt) m.readAt = new Date().toISOString();
      const c = s.conversations.find((x) => x.conversationId === p['id']);
      if (c) c.unreadCount = 0;
      return {};
    });
    this.on('GET', '/conversations/:id/search', (p, _, q) => {
      const needle = String(q['q'] ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      const found = s.messages.filter((m) => m.conversationId === p['id'] && (m.body ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(needle));
      return { messages: found.sort((a, b) => b.sentAt.localeCompare(a.sentAt)), truncated: false };
    });

    // ---- content
    this.on('GET', '/content', (_, __, q) => {
      const text = String(q['q'] ?? q['query'] ?? '').toLowerCase(), topic = q['topic'] as string | undefined, type = q['type'] as string | undefined;
      return s.content.filter((c) => (!text || (c.title + ' ' + c.summary).toLowerCase().includes(text)) && (!topic || c.topics?.includes(topic)) && (!type || c.type === type));
    });
    this.on('GET', '/content/recommended', (_, __, q) => this.forMe(s.content).slice(0, Number(q['limit'] ?? 4)));
    this.on('GET', '/content/progress', () => [...(s.progress.get(this.meId())?.values() ?? [])]);
    this.on('POST', '/content/:id/progress', (p, b) => {
      const map = s.progress.get(this.meId()) ?? s.progress.set(this.meId(), new Map()).get(this.meId())!;
      const v = { itemId: p['id'], percent: b.percent, completedAt: b.percent >= 100 ? new Date().toISOString() : undefined };
      map.set(p['id'], v);
      return v;
    });
    this.on('GET', '/content/:id', (p) => s.content.find((c) => c.itemId === p['id']));
    this.on('GET', '/ai/content/recommendations', (_, __, q) => this.forMe(s.content).slice(0, Number(q['limit'] ?? 3)).map((c, i) => ({ itemId: c.itemId, title: c.title, summary: c.summary, type: c.type, language: c.language, topics: c.topics, requiresPlan: c.unlocked === false, similarity: 0.82 - i * 0.07 })));

    // ---- ai
    this.on('GET', '/ai/settings', () => s.aiSettings.get(this.meId()) ?? { smartJournal: false, personalRag: false });
    this.on('PUT', '/ai/settings', (_, b) => {
      const v = { ...(s.aiSettings.get(this.meId()) ?? { smartJournal: false, personalRag: false }), ...b };
      s.aiSettings.set(this.meId(), v);
      if (v.smartJournal || v.personalRag) (s.consents.get(this.meId()) ?? s.consents.set(this.meId(), new Set()).get(this.meId())!).add('AI_PROCESSING');
      return v;
    });
    this.on('POST', '/ai/ask', (_, b) => this.ask(String(b.question ?? '')));
    this.on('GET', '/ai/journal/insights', () => this.insights());
    this.on('GET', '/ai/journal/dashboard', (_, __, q) => this.dashboard(Number(q['weeks'] ?? 8)));

    // ---- notifications, safety, reports
    this.on('GET', '/notifications', (_, __, q) => (s.notifications[this.meId()] ?? []).slice(0, Number(q['limit'] ?? 50)));
    this.on('GET', '/notifications/unread-count', () => ({ unread: (s.notifications[this.meId()] ?? []).filter((n) => !n.readAt).length }));
    this.on('POST', '/notifications/read-all', () => {
      const list = (s.notifications[this.meId()] ?? []).filter((n) => !n.readAt);
      list.forEach((n) => (n.readAt = new Date().toISOString()));
      return { marked: list.length };
    });
    this.on('POST', '/notifications/:id/read', (p) => {
      const n = (s.notifications[this.meId()] ?? []).find((x) => x.notificationId === p['id']);
      if (n) n.readAt = new Date().toISOString();
      return {};
    });
    this.on('GET', '/safety/resources', () => D.CRISIS);
    this.on('POST', '/reports', () => ({ reportId: D.id('rep') }));

    // ---- therapist workspace and clinical notes
    this.on('GET', '/workspace/patients', () => this.caseload());
    this.on('GET', '/workspace/patients/:id', (p) => this.workspace(p['id']));
    this.on('GET', '/workspace/dashboard', () => {
      const me = this.meId(), today = new Date().toDateString();
      const mine = s.appointments.filter((a) => a.therapistId === me && ['CONFIRMED', 'REQUESTED'].includes(a.status)).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      const view = (a: Appointment) => ({ appointmentId: a.appointmentId, patientId: a.patientId, startsAt: a.startsAt, endsAt: a.endsAt, format: a.format, status: a.status });
      return {
        todaysSessions: mine.filter((a) => new Date(a.startsAt).toDateString() === today).map(view),
        upcomingSessions: mine.filter((a) => new Date(a.startsAt).getTime() > Date.now() && new Date(a.startsAt).toDateString() !== today).slice(0, 6).map(view),
        unreadMessages: s.messages.filter((m) => !m.readAt && m.senderId !== me && s.conversations.some((c) => c.conversationId === m.conversationId && c.therapistId === me)).length,
        outstandingWrapUps: [...s.wrapUps.entries()].filter(([idv, w]) => !w.completedAt && this.sessions(true).find((x) => x.sessionId === idv)?.therapistId === me).length,
        patientsRequiringAttention: this.caseload().filter((p) => p.attention.length),
      };
    });
    this.on('GET', '/clinical/patients/:id/notes', (p) => s.notes.filter((n) => n.patientId === p['id']).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    this.on('POST', '/clinical/patients/:id/notes', (p, b) => {
      const n = { noteId: D.id('nt'), patientId: p['id'], sessionId: b.sessionId, content: b.content, revision: 1, createdAt: new Date().toISOString() };
      s.notes.push(n);
      if (b.sessionId) s.wrapUps.get(b.sessionId)?.done.add('PRIVATE_NOTE');
      return n;
    });
    this.on('PUT', '/clinical/notes/:id', (p, b) => {
      const n = s.notes.find((x) => x.noteId === p['id'])!;
      (s.revisions.get(n.noteId) ?? s.revisions.set(n.noteId, []).get(n.noteId)!).push({ revision: n.revision, content: n.content, createdAt: n.updatedAt ?? n.createdAt });
      return Object.assign(n, { content: b.content, revision: n.revision + 1, updatedAt: new Date().toISOString() });
    });
    this.on('GET', '/clinical/notes/:id/revisions', (p) => [...(s.revisions.get(p['id']) ?? [])].reverse());

    // ---- billing
    this.on('GET', '/billing/plans', () => D.PLANS);
    this.on('GET', '/billing/subscriptions', () => s.subscriptions.get(this.meId()) ?? []);
    this.on('POST', '/billing/subscriptions', (_, b) => {
      const sub = { subscriptionId: D.id('sub'), planId: b.planId, status: 'ACTIVE' as const, currentPeriodStart: new Date().toISOString(), currentPeriodEnd: D.at(30), cancelAtPeriodEnd: false };
      s.subscriptions.set(this.meId(), [sub]);
      return sub;
    });
    this.on('POST', '/billing/subscriptions/:id/cancel', (p) => Object.assign((s.subscriptions.get(this.meId()) ?? []).find((x) => x.subscriptionId === p['id'])!, { cancelAtPeriodEnd: true }));
    this.on('GET', '/billing/payments', () => {
      const me = this.meId();
      return s.appointments.filter((a) => a.patientId === me && a.status === 'COMPLETED').map((a) => ({ paymentId: 'pay-' + a.appointmentId, amountMinor: a.priceMinor ?? 6000, currency: 'TND', status: 'SUCCEEDED', purpose: 'SESSION', createdAt: a.startsAt }))
        .concat(s.subscriptions.get(me)?.length ? [{ paymentId: 'pay-sub', amountMinor: 2900, currency: 'TND', status: 'SUCCEEDED', purpose: 'SUBSCRIPTION', createdAt: D.at(-12) }] : []);
    });
    this.on('GET', '/billing/invoices', () => {
      const me = this.meId();
      return s.appointments.filter((a) => a.patientId === me && a.status === 'COMPLETED').map((a, i) => ({ invoiceId: 'inv-' + a.appointmentId, number: `F-2026-${String(812 + i).padStart(4, '0')}`, amountMinor: a.priceMinor ?? 6000, currency: 'TND', issuedAt: a.startsAt }));
    });
    this.on('GET', '/billing/entitlements', () => {
      const sub = s.subscriptions.get(this.meId())?.[0];
      return { features: (D.PLANS.find((x) => x.planId === sub?.planId) ?? D.PLANS[0]).features };
    });
  }

  // ---------------------------------------------------------------- helpers
  private slots(therapistId: string, q: Q): Slot[] {
    const rules = this.s.rules[therapistId] ?? [];
    const policy = this.s.policies[therapistId];
    const from = q['from'] ? new Date(String(q['from'])) : new Date();
    const to = q['to'] ? new Date(String(q['to'])) : new Date(Date.now() + 14 * 86_400_000);
    const taken = this.s.appointments.filter((a) => a.therapistId === therapistId && ['CONFIRMED', 'REQUESTED'].includes(a.status)).map((a) => new Date(a.startsAt).getTime());
    const blocked = this.s.exceptions[therapistId]?.filter((e) => e.kind === 'BLOCK') ?? [];
    const names = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
    const out: Slot[] = [];
    const notice = Date.now() + (policy?.minNoticeMinutes ?? 720) * 60_000;
    for (let d = new Date(from.getFullYear(), from.getMonth(), from.getDate()); d <= to; d.setDate(d.getDate() + 1)) {
      for (const r of rules.filter((x) => x.dayOfWeek === names[d.getDay()])) {
        const [sh, sm] = r.startLocalTime.split(':').map(Number), [eh, em] = r.endLocalTime.split(':').map(Number);
        for (let t = sh * 60 + sm; t + r.slotMinutes <= eh * 60 + em; t += r.slotMinutes + r.bufferMinutes) {
          const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(t / 60), t % 60);
          const ms = start.getTime();
          if (ms < notice || taken.includes(ms) || blocked.some((b) => ms >= new Date(b.startsAt).getTime() && ms < new Date(b.endsAt).getTime())) continue;
          if (q['format'] && !r.formats.includes(String(q['format']))) continue;
          out.push({ startsAt: start.toISOString(), endsAt: new Date(ms + r.slotMinutes * 60_000).toISOString() });
        }
      }
    }
    return out;
  }

  private match(change = false) {
    const me = this.meId(), profile = this.s.profiles[me] ?? { patientId: me, onboardingComplete: true };
    const current = this.activeCare(me)?.therapistId;
    const concerns = new Set(profile.concerns ?? []), formats = new Set(profile.preferredFormats ?? []), approaches = new Set(profile.preferredApproaches ?? []);
    const recs: Recommendation[] = this.s.therapists.filter((t) => (this.s.verification.get(t.therapistId) ?? 'VERIFIED') === 'VERIFIED' && (t.sessionTypes ?? []).length && (!change || t.therapistId !== current)).map((t) => {
      const shared = (t.specializations ?? []).filter((x) => concerns.has(x));
      const fmt = (t.sessionTypes ?? []).some((x) => formats.has(x.format));
      const approach = (t.approaches ?? []).some((x) => approaches.has(x));
      const factors = {
        Préoccupations: { weight: 0.45, score: Math.min(1, shared.length / Math.max(1, concerns.size)) },
        Format: { weight: 0.2, score: fmt ? 1 : 0.3 },
        Langue: { weight: 0.15, score: t.languages?.includes('fr') ? 1 : 0.2 },
        Approche: { weight: 0.1, score: approach ? 1 : 0.5 },
        Disponibilité: { weight: 0.1, score: t.therapistId === D.YOUSSEF || t.therapistId === D.AMEL ? 1 : 0.7 },
      };
      const score = Object.values(factors).reduce((sum, f) => sum + f.weight * f.score, 0);
      const reasons = [
        ...(shared.length ? [`Accompagne ${shared.map((x) => x.toLowerCase()).length > 1 ? 'vos motifs principaux' : 'votre motif principal'} : ${shared.map((x) => FR[x] ?? x).join(', ')}`] : []),
        ...(fmt ? [`Propose ${[...formats].map((x) => FORMAT_FR[x]).join(' ou ')}, comme vous le souhaitez`] : []),
        ...(t.languages?.includes('fr') ? ['Consulte en français'] : []),
        `${t.yearsExperience} an${(t.yearsExperience ?? 0) > 1 ? 's' : ''} d’expérience · ${t.reviewCount} avis (${t.aggregateRating?.toFixed(1).replace('.', ',')}/5)`,
      ];
      return { therapistId: t.therapistId, displayName: t.displayName, rank: 0, score, specializations: t.specializations, approaches: t.approaches, languages: t.languages, sessionFormats: (t.sessionTypes ?? []).map((x) => x.format), gender: t.gender, yearsExperience: t.yearsExperience, lowestPriceMinor: Math.min(...(t.sessionTypes ?? []).map((x) => x.priceMinor)), currency: 'TND', factors, reasons };
    }).sort((a, b) => b.score - a.score).slice(0, 3).map((r, i) => ({ ...r, rank: i + 1 }));
    return { runId: D.id('run'), algorithmVersion: 'v3-maquette', createdAt: new Date().toISOString(), recommendations: recs, disclaimer: 'Ces propositions sont une aide au choix, pas un avis clinique. Vous pouvez changer de thérapeute à tout moment.' };
  }

  private sessions(all = false): TherapySession[] {
    const me = all ? null : this.meId();
    return D.sessionsFrom(this.s.appointments).filter((x) => !me || x.patientId === me || x.therapistId === me).map((x) => ({ ...x, ...(this.s.sessionState.get(x.sessionId) ?? {}) }));
  }

  private wrapUp(sessionId: string) {
    const w = this.s.wrapUps.get(sessionId) ?? { done: new Set<string>() };
    const order = ['SUMMARY', 'PRIVATE_NOTE', 'GOALS', 'WORKSHEET', 'NEXT_APPOINTMENT'];
    return { sessionId, summaryWritten: w.done.has('SUMMARY'), privateNoteWritten: w.done.has('PRIVATE_NOTE'), goalsReviewed: w.done.has('GOALS'), worksheetAssigned: w.done.has('WORKSHEET'), nextAppointmentSet: w.done.has('NEXT_APPOINTMENT'), remainingSteps: order.filter((x) => !w.done.has(x)), completedAt: w.completedAt };
  }

  private series(patientId: string, metric: string) {
    const key = ({ sleep_hours: 'sleepHours', social_activity: 'socialActivity', exercise_minutes: 'exerciseMinutes' } as Record<string, string>)[metric] ?? metric;
    const list = (this.s.checkIns[patientId] ?? []).map((c) => ({ at: new Date(c.occurredAt), v: (c as unknown as Record<string, number | undefined>)[key] })).filter((x) => typeof x.v === 'number') as { at: Date; v: number }[];
    const weeks = new Map<string, number[]>();
    for (const x of list) {
      const monday = new Date(x.at.getFullYear(), x.at.getMonth(), x.at.getDate() - ((x.at.getDay() + 6) % 7));
      const k = monday.toISOString();
      (weeks.get(k) ?? weeks.set(k, []).get(k)!).push(x.v);
    }
    const points = [...weeks.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([bucketStart, v]) => ({ bucketStart, min: Math.min(...v), max: Math.max(...v), average: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1), sampleCount: v.length }));
    return { points };
  }

  private caseload() {
    const me = this.meId();
    return this.s.relationships.filter((r) => r.therapistId === me && r.status === 'ACTIVE').map((r) => ({ patientId: r.patientId, relationshipStartedAt: r.startedAt, grantedScopes: r.grantedScopes, attention: this.attention(r.patientId) }));
  }

  private attention(patientId: string) {
    const flags: { reason: string; detail?: string }[] = [];
    if (patientId === D.KARIM) flags.push({ reason: 'SUSTAINED_MOOD_DECLINE', detail: 'L’humeur baisse depuis trois semaines (de 6 à 4 sur 10).' });
    if (this.s.assignments.some((a) => a.patientId === patientId && ['ASSIGNED', 'IN_PROGRESS'].includes(a.status) && a.dueAt && new Date(a.dueAt).getTime() < Date.now())) flags.push({ reason: 'OVERDUE_WORKSHEET', detail: 'Une fiche a dépassé sa date limite.' });
    if (patientId === D.SAMI) flags.push({ reason: 'MISSED_CHECK_INS', detail: 'Aucun bilan depuis son arrivée.' });
    if (patientId === D.SLIM) flags.push({ reason: 'MISSED_CHECK_INS', detail: 'Aucun bilan depuis onze jours.' });
    if (patientId === D.HELA) flags.push({ reason: 'SUSTAINED_MOOD_DECLINE', detail: 'L’humeur baisse depuis trois semaines (de 6 à 3 sur 10).' });
    return flags;
  }

  private workspace(patientId: string) {
    const rel = this.s.relationships.find((r) => r.patientId === patientId && r.therapistId === this.meId() && r.status === 'ACTIVE');
    if (!rel) throw problem(403, 'Accès refusé', 'Ce patient n’est pas suivi par vous, ou il a mis fin à la relation de soin.');
    const scopes = rel.grantedScopes ?? [];
    const sessions = this.s.appointments.filter((a) => a.patientId === patientId && a.therapistId === this.meId()).sort((a, b) => b.startsAt.localeCompare(a.startsAt))
      .map((a) => ({ appointmentId: a.appointmentId, patientId, startsAt: a.startsAt, endsAt: a.endsAt, format: a.format, status: a.status }));
    return {
      patientId, grantedScopes: scopes, relationshipStartedAt: rel.startedAt, sessions, attention: this.attention(patientId),
      intakeVisible: scopes.includes('INTAKE'), moodVisible: scopes.includes('MOOD'), goalsVisible: scopes.includes('GOALS'), worksheetsVisible: scopes.includes('WORKSHEETS'), sessionSummariesVisible: scopes.includes('SESSION_SUMMARIES'),
      intake: scopes.includes('INTAKE') ? this.s.profiles[patientId] : undefined,
    };
  }

  private forMe<T extends { topics?: string[] }>(items: T[]): T[] {
    const concerns = new Set(this.s.profiles[this.meId()]?.concerns ?? []);
    return [...items].sort((a, b) => (b.topics ?? []).filter((x) => concerns.has(x)).length - (a.topics ?? []).filter((x) => concerns.has(x)).length);
  }

  private send(conversationId: string, b: { messageId?: string; type?: string; body?: string }): Message {
    const me = this.meId();
    const m: Message = { messageId: b.messageId ?? D.id('m'), conversationId, senderId: me, type: 'TEXT', body: b.body, sentAt: new Date().toISOString() };
    this.s.messages.push(m);
    const c = this.s.conversations.find((x) => x.conversationId === conversationId);
    if (c) {
      c.lastMessageAt = m.sentAt;
      const other = c.patientId === me ? c.therapistId : c.patientId;
      // The other person answers, as they would in a real conversation: typing, then a reply.
      setTimeout(() => this.live.next({ kind: 'typing', conversationId, senderId: other, typing: true }), 1600);
      setTimeout(() => {
        const reply: Message = { messageId: D.id('m'), conversationId, senderId: other, type: 'TEXT', body: replyFor(other, b.body ?? '', this.name(me).split(' ')[0]), sentAt: new Date().toISOString() };
        // Answering means having read: the sender's messages get their read receipt.
        for (const x of this.s.messages) if (x.conversationId === conversationId && x.senderId === me && !x.readAt) x.readAt = reply.sentAt;
        this.s.messages.push(reply);
        c.lastMessageAt = reply.sentAt;
        this.live.next({ kind: 'typing', conversationId, senderId: other, typing: false });
        this.live.next({ kind: 'message', conversationId, senderId: other, messageId: reply.messageId, sentAt: reply.sentAt });
        this.persist();
      }, 4800);
    }
    return m;
  }

  private ask(question: string): AiAnswer {
    const me = this.meId();
    const disclaimer = 'L’assistant s’appuie uniquement sur vos propres écrits. Il ne remplace pas votre thérapeute et ne pose jamais de diagnostic.';
    const n = question.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (/suicid|me tuer|mourir|en finir|me faire du mal|me faire quelque chose|plus envie de vivre|disparaitre/.test(n)) {
      this.notify(this.activeCare(me)?.therapistId ?? '', 'SAFETY_ESCALATION', { patientName: this.name(me) });
      return { blocked: true, citations: [], disclaimer, resources: D.CRISIS.map((c) => ({ name: c.name, contact: c.contact, type: c.type, hours: c.hours, verified: c.verified })) };
    }
    const entries = this.s.journal.filter((e) => e.patientId === me).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const cite = (pred: (e: JournalEntry) => boolean) => entries.filter(pred).slice(0, 2).map((e) => ({ sourceId: e.entryId, sourceType: 'JOURNAL', title: e.title, createdAt: e.createdAt }));
    let answer: string, citations;
    if (/dorm|sommeil|nuit|endorm/.test(n)) {
      answer = 'D’après votre journal, les soirs où vous coupez l’écran vers 23 h et notez trois pensées, vous vous endormez plus facilement et vous vous sentez « plus légère » le lendemain. Les nuits difficiles suivent plutôt les soirées de révision tardive.';
      citations = cite((e) => /nuit|oral|sommeil/i.test(e.title + e.body));
    } else if (/oral|examen|stress|anxi|peur|panique/.test(n)) {
      answer = 'Vous avez remarqué qu’une pensée comme « je vais rater » n’est pas un fait. Le jour de l’oral blanc, vous écrivez que tout est revenu après un début hésitant : c’est un appui concret à garder en tête pour la prochaine épreuve.';
      citations = cite((e) => /oral|séance|bonne/i.test(e.title + e.body));
    } else if (/fatma|deuil|seul|manque|tristesse/.test(n)) {
      answer = 'Dans vos écrits, les moments un peu plus doux reviennent quand vous sortez — le marché, le port — et quand vous écrivez à Fatma. Vous décrivez ces moments comme « douloureux et bons à la fois ».';
      citations = cite(() => true);
    } else {
      answer = 'En relisant vos dernières entrées, on voit revenir deux choses : ce qui vous pèse le soir, et les petites actions qui vous font du bien le lendemain. Vous pourriez en parler à votre thérapeute lors de la prochaine séance.';
      citations = cite(() => true);
    }
    return { answer, citations, blocked: false, resources: [], disclaimer };
  }

  private insights() {
    const me = this.meId();
    return this.s.journal.filter((e) => e.patientId === me).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((e) => {
      const m = e.mood ?? 5;
      const emotions = m >= 7 ? [{ emotion: 'PRIDE', intensity: 0.8 }, { emotion: 'JOY', intensity: 0.7 }, { emotion: 'RELIEF', intensity: 0.5 }]
        : m >= 5 ? [{ emotion: 'HOPE', intensity: 0.6 }, { emotion: 'CALM', intensity: 0.5 }, { emotion: 'WORRY', intensity: 0.3 }]
          : [{ emotion: 'WORRY', intensity: 0.8 }, { emotion: 'FATIGUE', intensity: 0.6 }, { emotion: e.patientId === D.HABIB ? 'LONELINESS' : 'FEAR', intensity: 0.5 }];
      return { entryId: e.entryId, status: 'READY', emotions, themes: e.tags?.length ? e.tags : ['quotidien'], reflectionPrompts: m >= 7 ? ['Qu’est-ce qui a rendu cette journée possible ?'] : ['Qu’est-ce qui vous aiderait ce soir, même un peu ?'], createdAt: e.createdAt, disclaimer: 'Des pistes de réflexion, jamais une évaluation clinique.' };
    });
  }

  private dashboard(weeks: number) {
    const me = this.meId();
    const out = [];
    for (let w = weeks - 1; w >= 0; w--) {
      const t = (weeks - 1 - w) / Math.max(1, weeks - 1);
      const start = new Date();
      start.setDate(start.getDate() - w * 7 - ((start.getDay() + 6) % 7));
      out.push({
        weekStart: start.toISOString().slice(0, 10), entriesAnalysed: 2 + ((w * 3) % 3),
        emotions: me === D.HABIB
          ? [{ emotion: 'SADNESS', occurrences: Math.round(5 - t * 3), averageIntensity: 0.8 - t * 0.3 }, { emotion: 'NOSTALGIA', occurrences: 3, averageIntensity: 0.6 }, { emotion: 'GRATITUDE', occurrences: Math.round(1 + t * 3), averageIntensity: 0.4 + t * 0.3 }]
          : [{ emotion: 'WORRY', occurrences: Math.round(6 - t * 4), averageIntensity: 0.8 - t * 0.4 }, { emotion: 'FATIGUE', occurrences: Math.round(4 - t * 2), averageIntensity: 0.6 - t * 0.2 }, { emotion: 'HOPE', occurrences: Math.round(1 + t * 4), averageIntensity: 0.4 + t * 0.4 }],
        themes: me === D.HABIB ? [{ theme: 'Fatma', occurrences: 4 }, { theme: 'promenades', occurrences: Math.round(1 + t * 3) }] : [{ theme: 'examens', occurrences: 4 }, { theme: 'sommeil', occurrences: Math.round(4 - t * 2) }],
      });
    }
    return { weeks: out, recurringThemes: me === D.HABIB ? [{ theme: 'Fatma', occurrences: 18, weeks: 8 }, { theme: 'promenades au port', occurrences: 9, weeks: 5 }, { theme: 'petits-enfants', occurrences: 6, weeks: 4 }] : [{ theme: 'examens', occurrences: 21, weeks: 8 }, { theme: 'sommeil', occurrences: 15, weeks: 7 }, { theme: 'confiance en soi', occurrences: 8, weeks: 4 }], disclaimer: 'Des tendances tirées de votre journal, pour réfléchir — jamais un diagnostic.' };
  }
}

const FR: Record<string, string> = { ANXIETY: 'anxiété', SLEEP: 'sommeil', STRESS: 'stress', WORK_SCHOOL_STRESS: 'stress des études', GRIEF: 'deuil', DEPRESSION: 'dépression', SELF_ESTEEM: 'estime de soi', TRAUMA: 'traumatisme', RELATIONSHIP_PROBLEMS: 'relations', FAMILY_PROBLEMS: 'famille' };
const FORMAT_FR: Record<string, string> = { VIDEO: 'la vidéo', AUDIO: 'l’audio', TEXT: 'l’écrit' };

/** The other person's answer; `to` is the first name of whoever wrote, so nobody is called by someone else's name. */
function replyFor(senderId: string, text: string, to: string): string {
  const t = text.toLowerCase();
  if (senderId === D.YOUSSEF) return /merci/.test(t) ? `Avec plaisir, ${to}. Prenez soin de vous ce soir.` : `Merci pour votre message, ${to}. Notez ce que vous ressentez dans votre journal, et on en parle à la prochaine séance.`;
  if (senderId === D.AMEL) return `Merci ${to}. Prenez le temps qu’il vous faut, je vous lis toujours avec attention.`;
  if (senderId === D.LINA) return 'Merci beaucoup, je vais essayer ce soir !';
  if (senderId === D.HABIB) return 'Merci Madame Amel, à mardi.';
  if (senderId === D.MOUNIRA) return 'Merci Madame Amel, à jeudi.';
  if (senderId === D.HELA) return 'Merci. Je vais essayer de dormir un peu.';
  return 'Merci, bien reçu.';
}

/** One back end for the whole app. */
export const backend = new MockBackend();

/** Reads back the state of this tab, if the demo has already been used here. */
function restore(): Store | null {
  try {
    const raw = sessionStorage.getItem(STATE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw, (_, v) => (v && typeof v === 'object' && '__map' in v ? new Map(v.__map) : v && typeof v === 'object' && '__set' in v ? new Set(v.__set) : v));
    Object.assign(D.NAMES, saved.names ?? {});
    return Object.assign(new Store(), saved.store);
  } catch {
    return null;
  }
}
