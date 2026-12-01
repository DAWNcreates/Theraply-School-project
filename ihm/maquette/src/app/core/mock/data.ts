/**
 * Les données fictives de la maquette.
 *
 * <p>Les personnages des storyboards : Lina (18 ans, anxiété) et Habib (72 ans, deuil) côté
 * patients ; Youssef (psychologue, premier poste) et Amel (deuil) côté thérapeutes. Toutes les dates
 * sont calculées par rapport à « maintenant », pour que la démonstration paraisse toujours actuelle.
 */
import type { Me } from '../auth';
import type {
  Appointment, CheckIn, ContentItem, Conversation, Goal, JournalEntry, Message, PatientProfile, Relationship, TherapistProfile, TherapySession,
} from '../models';

export const LINA = 'p-lina-7a3f', HABIB = 'p-habib-2c91', KARIM = 'p-karim-5d10', INES = 'p-ines-8b44', SAMI = 'p-sami-1e07', NEW_PATIENT = 'p-nouveau-0001';
/** Amel's other patients: grief, older people, families — her field. */
export const MOUNIRA = 'p-mounira-4b18', SLIM = 'p-slim-9e27', HELA = 'p-hela-3c52';
export const YOUSSEF = 't-youssef-4e21', AMEL = 't-amel-9c03', SALMA = 't-salma-6f12', MEHDI = 't-mehdi-3a58', NOUR = 't-nour-7d66';

/** An instant `days` from today at `hour:minute`, local time. */
export function at(days: number, hour = 10, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}
/** A start time a few minutes from now, on a quarter hour: the session the demo can join. */
const soon = (minutes: number) => {
  const d = new Date(Date.now() + minutes * 60_000);
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
  return d.toISOString();
};
const plus = (iso: string, minutes: number) => new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
let seq = 1000;
export const id = (prefix: string) => `${prefix}-${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export interface Persona {
  key: 'lina' | 'habib' | 'youssef' | 'amel';
  name: string;
  short: string;
  blurb: string;
  user: Me;
}

const me = (idv: string, email: string, role: Me['role'], dob: string, phone: string): Me => ({
  id: idv, email, role, status: 'ACTIVE', locale: 'fr', timeZone: 'Africa/Tunis', country: 'TN',
  phoneNumber: phone, phoneVerified: true, dateOfBirth: dob, lastLoginAt: at(-1, 21, 12),
});

export const PERSONAS: Persona[] = [
  { key: 'lina', name: 'Lina Mansouri', short: 'Lina', blurb: '18 ans · étudiante, anxiété avant les examens', user: me(LINA, 'lina.mansouri@example.test', 'PATIENT', '2008-03-14', '+216 22 418 307') },
  { key: 'habib', name: 'Habib Gharbi', short: 'Habib', blurb: '72 ans · veuf depuis quatre mois', user: me(HABIB, 'habib.gharbi@example.test', 'PATIENT', '1954-06-02', '+216 98 731 220') },
  { key: 'youssef', name: 'Youssef Ben Salah', short: 'Youssef', blurb: 'Psychologue clinicien · TCC, anxiété, sommeil', user: me(YOUSSEF, 'youssef.bensalah@example.test', 'THERAPIST', '1999-01-09', '+216 55 482 001') },
  { key: 'amel', name: 'Amel Trabelsi', short: 'Amel', blurb: 'Psychologue · deuil et personnes âgées', user: me(AMEL, 'amel.trabelsi@example.test', 'THERAPIST', '1984-11-23', '+216 52 903 118') },
];

export const NAMES: Record<string, string> = {
  [LINA]: 'Lina Mansouri', [HABIB]: 'Habib Gharbi', [KARIM]: 'Karim Tlili', [INES]: 'Inès Haddad', [SAMI]: 'Sami Riahi', [NEW_PATIENT]: 'Nouveau patient',
  [MOUNIRA]: 'Mounira Ayari', [SLIM]: 'Slim Jaziri', [HELA]: 'Hela Mabrouk',
  [YOUSSEF]: 'Youssef Ben Salah', [AMEL]: 'Amel Trabelsi', [SALMA]: 'Salma Kefi', [MEHDI]: 'Mehdi Amri', [NOUR]: 'Nour Ben Ali',
};

/** Who draws who: the avatar look of each person, shared with the storyboards. */
export const LOOKS: Record<string, string> = {
  [LINA]: 'lina', [HABIB]: 'habib', [YOUSSEF]: 'youssef', [AMEL]: 'amel', [SALMA]: 'salma', [MEHDI]: 'mehdi', [NOUR]: 'nour',
  [KARIM]: 'karim', [INES]: 'ines', [SAMI]: 'sami', [NEW_PATIENT]: 'neutral',
  [MOUNIRA]: 'mounira', [SLIM]: 'slim', [HELA]: 'hela',
};

// ------------------------------------------------------------------ therapists
const session = (format: 'VIDEO' | 'AUDIO' | 'TEXT', price: number) => ({ format, durationMinutes: 50, priceMinor: price * 100, currency: 'TND' });
export function therapists(): TherapistProfile[] {
  return [
    { therapistId: YOUSSEF, displayName: 'Youssef Ben Salah', bio: 'Psychologue clinicien, j’accompagne les jeunes adultes qui traversent l’anxiété, le stress des études et les troubles du sommeil, avec des outils concrets issus des TCC.', specializations: ['ANXIETY', 'SLEEP', 'STRESS', 'WORK_SCHOOL_STRESS'], approaches: ['CBT', 'MINDFULNESS'], languages: ['fr', 'en'], clientPopulations: ['Jeunes adultes', 'Étudiants'], gender: 'MALE', yearsExperience: 1, credentials: [{ title: 'Master de psychologie clinique', institution: 'Université de Tunis', year: 2026 }], sessionTypes: [session('VIDEO', 60), session('AUDIO', 60), session('TEXT', 40)], acceptingNewPatients: true, aggregateRating: 4.9, reviewCount: 12 },
    { therapistId: AMEL, displayName: 'Amel Trabelsi', bio: 'Psychologue depuis quatorze ans, je travaille auprès des personnes endeuillées et des aînés. Les séances peuvent se faire par la voix seulement, au rythme de chacun.', specializations: ['GRIEF', 'DEPRESSION', 'FAMILY_PROBLEMS'], approaches: ['PSYCHODYNAMIC', 'ACT'], languages: ['fr'], clientPopulations: ['Personnes âgées', 'Adultes'], gender: 'FEMALE', yearsExperience: 14, credentials: [{ title: 'DESS de psychologie clinique', institution: 'Université de Sousse', year: 2010 }], sessionTypes: [session('AUDIO', 70), session('VIDEO', 70)], acceptingNewPatients: true, aggregateRating: 4.8, reviewCount: 41 },
    { therapistId: SALMA, displayName: 'Salma Kefi', bio: 'Pleine conscience et gestion du stress, pour retrouver un peu d’air dans des semaines trop pleines.', specializations: ['STRESS', 'ANXIETY', 'SELF_ESTEEM'], approaches: ['MINDFULNESS', 'ACT'], languages: ['fr', 'en'], gender: 'FEMALE', yearsExperience: 6, sessionTypes: [session('VIDEO', 65)], acceptingNewPatients: true, aggregateRating: 4.7, reviewCount: 23 },
    { therapistId: MEHDI, displayName: 'Mehdi Amri', bio: 'Thérapie systémique : comprendre l’anxiété dans la famille, le couple et les relations.', specializations: ['ANXIETY', 'RELATIONSHIP_PROBLEMS', 'FAMILY_PROBLEMS'], approaches: ['SOLUTION_FOCUSED'], languages: ['fr'], gender: 'MALE', yearsExperience: 9, sessionTypes: [session('VIDEO', 70), session('TEXT', 45)], acceptingNewPatients: true, aggregateRating: 4.6, reviewCount: 30 },
    { therapistId: NOUR, displayName: 'Nour Ben Ali', bio: 'Traumatismes et estime de soi, dans un cadre sûr et sans jugement.', specializations: ['TRAUMA', 'SELF_ESTEEM', 'DEPRESSION'], approaches: ['CBT', 'PSYCHODYNAMIC'], languages: ['fr', 'en'], gender: 'FEMALE', yearsExperience: 11, sessionTypes: [session('VIDEO', 75), session('AUDIO', 75)], acceptingNewPatients: true, aggregateRating: 4.8, reviewCount: 52 },
  ];
}

// ------------------------------------------------------------------ patients
export function profiles(): Record<string, PatientProfile> {
  const done = (p: Partial<PatientProfile> & { patientId: string }): PatientProfile => ({ onboardingComplete: true, onboardingCompletedAt: at(-40), remainingSteps: [], completedSteps: {}, ...p });
  return {
    [LINA]: done({ patientId: LINA, ageRange: 'AGE_18_24', concerns: ['ANXIETY', 'SLEEP', 'WORK_SCHOOL_STRESS'], goals: ['MANAGE_ANXIETY', 'IMPROVE_SLEEP'], preferredApproaches: ['CBT'], preferredFormats: ['VIDEO', 'TEXT'], preferredLanguages: ['fr'], languageStrength: 'PREFER', preferredTherapistGender: 'PREFER_NOT_TO_SAY', genderStrength: 'NONE', communicationStyle: 'GENTLE', goalNotes: 'Mieux dormir avant les examens et arrêter de paniquer à l’oral.' }),
    [HABIB]: done({ patientId: HABIB, ageRange: 'AGE_65_PLUS', concerns: ['GRIEF', 'SLEEP'], goals: ['PROCESS_GRIEF'], preferredApproaches: [], preferredFormats: ['AUDIO'], preferredLanguages: ['fr'], languageStrength: 'MUST', communicationStyle: 'GENTLE', goalNotes: 'Parler de Fatma à quelqu’un qui comprend.' }),
    [KARIM]: done({ patientId: KARIM, ageRange: 'AGE_25_34', concerns: ['DEPRESSION', 'RELATIONSHIP_PROBLEMS'], goals: ['DEVELOP_COPING_MECHANISMS', 'IMPROVE_RELATIONSHIPS'], preferredFormats: ['VIDEO'], preferredLanguages: ['fr'], communicationStyle: 'DIRECT', goalNotes: 'Depuis la rupture, je ne vois plus personne et je n’ai plus envie de rien.' }),
    [INES]: done({ patientId: INES, ageRange: 'AGE_25_34', concerns: ['SELF_ESTEEM', 'STRESS'], goals: ['IMPROVE_CONFIDENCE'], preferredApproaches: ['ACT'], preferredFormats: ['VIDEO', 'AUDIO'], preferredLanguages: ['fr'], communicationStyle: 'EXPLORATORY' }),
    [SAMI]: done({ patientId: SAMI, ageRange: 'AGE_18_24', concerns: ['ANXIETY'], goals: ['MANAGE_ANXIETY'], preferredFormats: ['TEXT'], preferredLanguages: ['fr'], communicationStyle: 'STRUCTURED' }),
    [MOUNIRA]: done({ patientId: MOUNIRA, ageRange: 'AGE_65_PLUS', concerns: ['GRIEF', 'SLEEP'], goals: ['PROCESS_GRIEF'], preferredFormats: ['AUDIO'], preferredLanguages: ['fr'], languageStrength: 'MUST', communicationStyle: 'GENTLE', goalNotes: 'Ma sœur jumelle Saïda est partie en mars. Je ne sais plus à qui téléphoner le soir.' }),
    [SLIM]: done({ patientId: SLIM, ageRange: 'AGE_55_64', concerns: ['GRIEF', 'DEPRESSION'], goals: ['PROCESS_GRIEF', 'DEVELOP_COPING_MECHANISMS'], preferredFormats: ['VIDEO'], preferredLanguages: ['fr'], communicationStyle: 'DIRECT', goalNotes: 'Depuis la mort de mon père, je tiens pour les autres et je m’effondre le soir.' }),
    [HELA]: done({ patientId: HELA, ageRange: 'AGE_35_44', concerns: ['FAMILY_PROBLEMS', 'STRESS', 'GRIEF'], goals: ['DEVELOP_COPING_MECHANISMS'], preferredApproaches: ['ACT'], preferredFormats: ['VIDEO', 'AUDIO'], preferredLanguages: ['fr'], communicationStyle: 'EXPLORATORY', goalNotes: 'Ma mère a la maladie d’Alzheimer. Je m’occupe de tout et je me sens déjà en deuil d’elle.' }),
    [NEW_PATIENT]: { patientId: NEW_PATIENT, onboardingComplete: false, completedSteps: {}, remainingSteps: ['ABOUT_YOU', 'CONCERNS', 'GOALS', 'THERAPIST_PREFERENCES', 'SESSION_PREFERENCES'] },
  };
}

export function relationships(): Relationship[] {
  const all = ['INTAKE', 'MOOD', 'GOALS', 'WORKSHEETS', 'SESSION_SUMMARIES'] as const;
  return [
    { relationshipId: 'rel-lina', patientId: LINA, therapistId: YOUSSEF, status: 'ACTIVE', grantedScopes: [...all], startedAt: at(-30) },
    { relationshipId: 'rel-habib', patientId: HABIB, therapistId: AMEL, status: 'ACTIVE', grantedScopes: ['INTAKE', 'MOOD', 'SESSION_SUMMARIES', 'WORKSHEETS'], startedAt: at(-56) },
    { relationshipId: 'rel-karim', patientId: KARIM, therapistId: YOUSSEF, status: 'ACTIVE', grantedScopes: ['INTAKE', 'MOOD', 'GOALS'], startedAt: at(-21) },
    { relationshipId: 'rel-ines', patientId: INES, therapistId: YOUSSEF, status: 'ACTIVE', grantedScopes: ['INTAKE', 'MOOD', 'GOALS', 'WORKSHEETS'], startedAt: at(-12) },
    { relationshipId: 'rel-sami', patientId: SAMI, therapistId: YOUSSEF, status: 'ACTIVE', grantedScopes: ['INTAKE'], startedAt: at(-3) },
    { relationshipId: 'rel-mounira', patientId: MOUNIRA, therapistId: AMEL, status: 'ACTIVE', grantedScopes: [...all], startedAt: at(-38) },
    { relationshipId: 'rel-slim', patientId: SLIM, therapistId: AMEL, status: 'ACTIVE', grantedScopes: ['INTAKE', 'MOOD', 'GOALS', 'SESSION_SUMMARIES'], startedAt: at(-24) },
    { relationshipId: 'rel-hela', patientId: HELA, therapistId: AMEL, status: 'ACTIVE', grantedScopes: ['INTAKE', 'MOOD', 'GOALS', 'WORKSHEETS'], startedAt: at(-16) },
  ];
}

// ------------------------------------------------------------------ appointments and sessions
const appt = (patientId: string, therapistId: string, startsAt: string, format: Appointment['format'], status: Appointment['status'], price = 6000): Appointment => ({
  appointmentId: id('apt'), patientId, therapistId, startsAt, endsAt: plus(startsAt, 50), patientZone: 'Africa/Tunis', format, status, priceMinor: price, currency: 'TND', rescheduleCount: 0,
});
export function appointments(): Appointment[] {
  return [
    appt(LINA, YOUSSEF, at(-21, 14), 'VIDEO', 'COMPLETED'), appt(LINA, YOUSSEF, at(-14, 14), 'VIDEO', 'COMPLETED'), appt(LINA, YOUSSEF, at(-7, 14), 'VIDEO', 'COMPLETED'),
    appt(LINA, YOUSSEF, at(2, 14), 'VIDEO', 'CONFIRMED'),
    appt(HABIB, AMEL, at(-35, 10), 'AUDIO', 'COMPLETED', 7000), appt(HABIB, AMEL, at(-28, 10), 'AUDIO', 'COMPLETED', 7000), appt(HABIB, AMEL, at(-21, 10), 'AUDIO', 'COMPLETED', 7000),
    appt(HABIB, AMEL, at(-14, 10), 'AUDIO', 'COMPLETED', 7000), appt(HABIB, AMEL, at(-7, 10), 'AUDIO', 'COMPLETED', 7000), appt(HABIB, AMEL, at(4, 10), 'AUDIO', 'CONFIRMED', 7000),
    // Amel's day: Mounira's call opens in a few minutes (the room the demo can enter), Hela later on.
    appt(MOUNIRA, AMEL, at(-14, 9), 'AUDIO', 'COMPLETED', 7000), appt(MOUNIRA, AMEL, at(-7, 9), 'AUDIO', 'COMPLETED', 7000), appt(MOUNIRA, AMEL, soon(10), 'AUDIO', 'CONFIRMED', 7000),
    appt(SLIM, AMEL, at(-10, 11), 'VIDEO', 'COMPLETED', 7000), appt(SLIM, AMEL, at(-3, 11), 'VIDEO', 'COMPLETED', 7000), appt(SLIM, AMEL, at(3, 11), 'VIDEO', 'CONFIRMED', 7000),
    appt(HELA, AMEL, at(-6, 12), 'VIDEO', 'COMPLETED', 7000), appt(HELA, AMEL, soon(190), 'VIDEO', 'CONFIRMED', 7000), appt(HELA, AMEL, at(6, 9), 'VIDEO', 'REQUESTED', 7000),
    appt(KARIM, YOUSSEF, soon(10), 'VIDEO', 'CONFIRMED'), appt(KARIM, YOUSSEF, at(-6, 16), 'VIDEO', 'COMPLETED'),
    appt(INES, YOUSSEF, at(0, 18), 'AUDIO', 'CONFIRMED'), appt(INES, YOUSSEF, at(-1, 11), 'VIDEO', 'CONFIRMED'), appt(INES, YOUSSEF, at(5, 11), 'VIDEO', 'CONFIRMED'),
    appt(SAMI, YOUSSEF, at(3, 11), 'VIDEO', 'REQUESTED'), appt(SAMI, YOUSSEF, at(1, 9), 'TEXT', 'REQUESTED', 4000),
  ];
}

export function sessionsFrom(list: Appointment[]): TherapySession[] {
  return list.filter((a) => a.status === 'COMPLETED' || a.status === 'CONFIRMED').map((a) => ({
    sessionId: 'ses-' + a.appointmentId, appointmentId: a.appointmentId, patientId: a.patientId, therapistId: a.therapistId, mode: a.format,
    status: a.status === 'COMPLETED' ? 'ENDED' : new Date(a.startsAt).getTime() - Date.now() < 15 * 60_000 && new Date(a.endsAt).getTime() > Date.now() ? 'LIVE' : 'SCHEDULED',
    scheduledStart: a.startsAt, scheduledEnd: a.endsAt,
    ...(a.status === 'COMPLETED' ? { startedAt: a.startsAt, endedAt: plus(a.startsAt, 49), durationSeconds: 49 * 60 } : {}),
  }));
}

// ------------------------------------------------------------------ wellbeing
export function checkIns(): Record<string, CheckIn[]> {
  const lina: CheckIn[] = [], habib: CheckIn[] = [], karim: CheckIn[] = [], ines: CheckIn[] = [], mounira: CheckIn[] = [], slim: CheckIn[] = [], hela: CheckIn[] = [];
  for (let d = 29; d >= 0; d--) {
    const t = (29 - d) / 29, wave = Math.sin(d * 1.7) * 0.6;
    // Mounira climbs slowly; Slim has written nothing for eleven days; Hela runs out of strength.
    if (d % 2 === 1) mounira.push({ checkInId: id('ci'), occurredAt: at(-d, 19), mood: Math.round(3 + t * 2.5 + wave), anxiety: 5, stress: 4, sleepHours: +(5 + t * 1.5).toFixed(1), energy: Math.round(3 + t * 2), socialActivity: Math.round(2 + t * 3) });
    if (d >= 11 && d % 3 === 0) slim.push({ checkInId: id('ci'), occurredAt: at(-d, 22), mood: Math.round(4 + wave), anxiety: 6, stress: 7, sleepHours: 5.5, energy: 4 });
    if (d % 2 === 0) hela.push({ checkInId: id('ci'), occurredAt: at(-d, 23), mood: Math.round(6 - t * 2.6 + wave * 0.5), anxiety: Math.round(5 + t * 2), stress: Math.round(6 + t * 3), sleepHours: +(6.5 - t * 1.5).toFixed(1), energy: Math.round(6 - t * 3) });
    if (d % 4 !== 3) lina.push({ checkInId: id('ci'), occurredAt: at(-d, 21, 30), mood: Math.round(3 + t * 4 + wave), anxiety: Math.round(8 - t * 4 - wave), stress: Math.round(7 - t * 3), sleepHours: +(5 + t * 2.2 + wave * 0.4).toFixed(1), energy: Math.round(4 + t * 3), socialActivity: Math.round(4 + t * 2), exerciseMinutes: d % 3 ? 0 : 25, note: d === 0 ? 'Bonne journée, l’oral blanc s’est bien passé.' : undefined });
    if (d % 3 === 0) karim.push({ checkInId: id('ci'), occurredAt: at(-d, 20), mood: Math.round(6 - t * 2.5 + wave), anxiety: Math.round(5 + t * 2), stress: 6, sleepHours: 6, energy: 5 });
    if (d % 2 === 0) ines.push({ checkInId: id('ci'), occurredAt: at(-d, 19), mood: Math.round(5 + t * 1.5), anxiety: 5, stress: 5, sleepHours: 7, energy: 6 });
  }
  for (let d = 55; d >= 0; d -= 2) {
    const t = (55 - d) / 55, dip = d === 13 || d === 11 ? -2 : 0;
    habib.push({ checkInId: id('ci'), occurredAt: at(-d, 18), mood: Math.max(1, Math.round(2 + t * 3 + dip)), anxiety: Math.round(5 - t * 2), stress: 4, sleepHours: +(4.5 + t * 2).toFixed(1), energy: Math.round(3 + t * 2), socialActivity: Math.round(2 + t * 4) });
  }
  return { [LINA]: lina, [HABIB]: habib, [KARIM]: karim, [INES]: ines, [MOUNIRA]: mounira, [SLIM]: slim, [HELA]: hela };
}

const entry = (patientId: string, days: number, title: string, body: string, mood: number, tags: string[] = []): JournalEntry => ({ entryId: id('jr'), patientId, title, body, mood, tags, createdAt: at(days, 22, 10) });
export function journal(): JournalEntry[] {
  return [
    entry(LINA, -9, 'Nuit du 12', 'Impossible de dormir. Je refais l’oral dans ma tête, chaque question, chaque silence. J’ai le cœur qui bat trop vite et je n’ose réveiller personne.', 3, ['sommeil', 'examens']),
    entry(LINA, -6, 'Après la séance', 'Youssef m’a expliqué la différence entre une pensée et un fait. « Je vais rater » est une pensée. J’ai essayé de l’écrire sur trois colonnes, c’était bizarre mais apaisant.', 5, ['séance']),
    entry(LINA, -2, 'Avant l’oral', 'J’ai coupé mon téléphone à 23 h et noté trois pensées. Je me sens plus légère que d’habitude. Demain je verrai.', 6, ['sommeil']),
    entry(LINA, 0, 'Une bonne journée', 'L’oral blanc s’est bien passé ! J’ai hésité au début puis tout est revenu. Je crois que je commence à me faire confiance.', 8, ['fierté']),
    entry(HABIB, -33, 'Quatre mois', 'Quatre mois aujourd’hui. Les voisins ne savent plus quoi me dire, alors ils parlent du temps. Moi aussi.', 2, ['deuil']),
    entry(HABIB, -20, 'La maison', 'La maison est trop grande sans Fatma. Je mets encore deux tasses sur la table le matin.', 2, ['deuil']),
    entry(HABIB, -15, 'Les photos', 'J’ai ouvert la boîte des photos de Djerba. Je n’ai pas pleuré tout de suite. Fatma riait sur toutes.', 3, ['souvenirs']),
    entry(HABIB, -9, 'Lettre à Fatma', 'Ma chère Fatma, ce matin j’ai arrosé ton jasmin. Les petits-enfants ont appelé, Yasmine a perdu sa première dent. Tu aurais ri.', 4, ['lettre']),
    entry(HABIB, -5, 'Le café du port', 'Hédi m’a gardé ma place au café, comme avant. On a joué aux cartes une heure. J’ai perdu, ça m’a fait plaisir.', 5, ['sortie', 'amis']),
    entry(HABIB, -2, 'Le marché', 'Je suis allé au marché seul pour la première fois. J’ai acheté les oranges que tu aimais. Ça m’a fait mal et du bien à la fois.', 5, ['sortie']),
  ];
}

export function goals(): Record<string, Goal[]> {
  return {
    [LINA]: [
      { goalId: 'goal-sleep', title: 'Mieux dormir avant les examens', category: 'Sommeil', targetDate: at(30).slice(0, 10), status: 'ACTIVE', createdAt: at(-28) },
      { goalId: 'goal-oral', title: 'Passer l’oral sans paniquer', category: 'Anxiété', targetDate: at(14).slice(0, 10), status: 'ACTIVE', createdAt: at(-20) },
      { goalId: 'goal-sport', title: 'Marcher 20 minutes trois fois par semaine', category: 'Énergie', status: 'ACHIEVED', createdAt: at(-26) },
    ],
    [HABIB]: [
      { goalId: 'goal-walk', title: 'Sortir marcher chaque matin', category: 'Énergie', status: 'ACTIVE', createdAt: at(-40) },
      { goalId: 'goal-letter', title: 'Écrire une lettre par semaine à Fatma', category: 'Deuil', status: 'ACTIVE', createdAt: at(-30) },
      { goalId: 'goal-cafe', title: 'Retourner au café du port', category: 'Relations', status: 'ACHIEVED', createdAt: at(-25) },
    ],
    [KARIM]: [{ goalId: 'goal-karim', title: 'Reprendre contact avec mes amis', category: 'Relations', status: 'ACTIVE', createdAt: at(-15) }],
    [INES]: [{ goalId: 'goal-ines', title: 'Dire non au travail sans culpabiliser', category: 'Stress', status: 'ACTIVE', createdAt: at(-10) }],
    [MOUNIRA]: [{ goalId: 'goal-mounira', title: 'Appeler une amie chaque soir à l’heure de Saïda', category: 'Deuil', status: 'ACTIVE', createdAt: at(-30) }],
    [SLIM]: [{ goalId: 'goal-slim', title: 'Parler de mon père avec mon frère', category: 'Deuil', status: 'ACTIVE', createdAt: at(-20) }],
    [HELA]: [{ goalId: 'goal-hela', title: 'Garder une demi-journée par semaine pour moi', category: 'Énergie', status: 'ACTIVE', createdAt: at(-14) }],
  };
}
export const ACTIVITIES: Record<string, { activityId: string; title: string; kind: 'HABIT' | 'TASK'; recurrence?: 'DAILY' | 'WEEKLY' | 'MONTHLY'; targetCount?: number; done?: number }[]> = {
  'goal-sleep': [{ activityId: 'act-1', title: 'Couper l’écran à 23 h', kind: 'HABIT', recurrence: 'DAILY', targetCount: 7, done: 5 }, { activityId: 'act-2', title: 'Noter trois pensées avant de dormir', kind: 'HABIT', recurrence: 'DAILY', targetCount: 7, done: 4 }],
  'goal-oral': [{ activityId: 'act-3', title: 'Répéter l’oral devant un ami', kind: 'TASK', targetCount: 1, done: 1 }, { activityId: 'act-4', title: 'Exercice de respiration avant les révisions', kind: 'HABIT', recurrence: 'DAILY', targetCount: 5, done: 3 }],
  'goal-walk': [{ activityId: 'act-5', title: 'Marcher jusqu’au port', kind: 'HABIT', recurrence: 'DAILY', targetCount: 7, done: 4 }],
  'goal-letter': [{ activityId: 'act-6', title: 'Une lettre à Fatma', kind: 'HABIT', recurrence: 'WEEKLY', targetCount: 1, done: 1 }],
  'goal-mounira': [{ activityId: 'act-7', title: 'Un appel à 19 h', kind: 'HABIT', recurrence: 'DAILY', targetCount: 7, done: 5 }],
  'goal-slim': [{ activityId: 'act-8', title: 'Proposer un café à Mourad', kind: 'TASK', targetCount: 1, done: 0 }],
  'goal-hela': [{ activityId: 'act-9', title: 'Demander à ma sœur de prendre le relais le samedi', kind: 'TASK', targetCount: 1, done: 1 }, { activityId: 'act-10', title: 'Une marche sans téléphone', kind: 'HABIT', recurrence: 'WEEKLY', targetCount: 2, done: 1 }],
};
export const REVIEWS: Record<string, { reviewId: string; therapistId: string; comment: string; createdAt: string }[]> = {
  'goal-sleep': [{ reviewId: 'rv-1', therapistId: YOUSSEF, comment: 'Très beau progrès sur l’écran du soir. On garde le rythme cette semaine, et on ajoute la respiration 4-7-8.', createdAt: at(-7, 15) }],
  'goal-letter': [{ reviewId: 'rv-2', therapistId: AMEL, comment: 'Vos lettres sont pleines de vie, Habib. Continuez à votre rythme.', createdAt: at(-7, 11) }],
};

// ------------------------------------------------------------------ worksheets
export const TEMPLATES = [
  { templateId: 'tpl-tcc', code: 'THOUGHT_RECORD', version: 2, language: 'fr', title: 'Restructuration des pensées (TCC)', description: 'Trois colonnes pour séparer ce qui arrive, ce que l’on pense, et une pensée plus juste.',
    fields: [{ key: 'situation', label: 'La situation', help: 'Où, quand, avec qui ?' }, { key: 'pensee', label: 'La pensée automatique', help: 'Ce qui vous est venu à l’esprit, mot pour mot.' }, { key: 'emotion', label: 'L’émotion et son intensité (sur 10)' }, { key: 'alternative', label: 'Une pensée plus juste', type: 'textarea', help: 'Que diriez-vous à une amie dans la même situation ?' }] },
  { templateId: 'tpl-sommeil', code: 'SLEEP_DIARY', version: 1, language: 'fr', title: 'Journal de sommeil', description: 'Une semaine de nuits notées, pour repérer ce qui aide.',
    fields: [{ key: 'coucher', label: 'Heure du coucher' }, { key: 'reveils', label: 'Réveils dans la nuit' }, { key: 'qualite', label: 'Qualité du sommeil (sur 10)' }, { key: 'remarques', label: 'Remarques', type: 'textarea' }] },
  { templateId: 'tpl-lettre', code: 'GRIEF_LETTER', version: 1, language: 'fr', title: 'Lettre à la personne disparue', description: 'Écrire ce que l’on n’a pas pu dire, ce que l’on veut garder.',
    fields: [{ key: 'souvenir', label: 'Un souvenir que je veux garder', type: 'textarea' }, { key: 'dire', label: 'Ce que j’aurais aimé te dire', type: 'textarea' }, { key: 'aujourdhui', label: 'Comment je vais aujourd’hui', type: 'textarea' }] },
  { templateId: 'tpl-cercle', code: 'ANXIETY_CYCLE', version: 1, language: 'fr', title: 'Le cercle de l’anxiété', description: 'Ce qui déclenche, ce que l’on pense, ce que le corps fait, ce que l’on fait ensuite.',
    fields: [{ key: 'declencheur', label: 'Ce qui a tout déclenché' }, { key: 'pensees', label: 'Ce que je me suis dit', type: 'textarea' }, { key: 'corps', label: 'Ce que mon corps a fait' }, { key: 'reaction', label: 'Ce que j’ai fait ensuite', type: 'textarea' }] },
  { templateId: 'tpl-valeurs', code: 'VALUES', version: 1, language: 'fr', title: 'Mes valeurs (ACT)', description: 'Ce qui compte vraiment pour moi, au-delà des difficultés du moment.',
    fields: [{ key: 'valeurs', label: 'Trois valeurs importantes pour moi', type: 'textarea' }, { key: 'pas', label: 'Un petit pas cette semaine' }] },
];
export function assignments() {
  return [
    { assignmentId: 'as-1', templateId: 'tpl-tcc', patientId: LINA, therapistId: YOUSSEF, status: 'ASSIGNED' as const, dueAt: at(4, 20), assignedAt: at(-7, 15) },
    { assignmentId: 'as-2', templateId: 'tpl-sommeil', patientId: LINA, therapistId: YOUSSEF, status: 'REVIEWED' as const, dueAt: at(-8, 20), assignedAt: at(-14, 15) },
    { assignmentId: 'as-3', templateId: 'tpl-lettre', patientId: HABIB, therapistId: AMEL, status: 'IN_PROGRESS' as const, dueAt: at(5, 20), assignedAt: at(-7, 11) },
    { assignmentId: 'as-4', templateId: 'tpl-valeurs', patientId: INES, therapistId: YOUSSEF, status: 'SUBMITTED' as const, dueAt: at(-1, 20), assignedAt: at(-6, 11) },
    { assignmentId: 'as-5', templateId: 'tpl-tcc', patientId: KARIM, therapistId: YOUSSEF, status: 'ASSIGNED' as const, dueAt: at(-2, 20), assignedAt: at(-9, 16) },
    { assignmentId: 'as-9', templateId: 'tpl-cercle', patientId: LINA, therapistId: YOUSSEF, status: 'REVIEWED' as const, dueAt: at(-15, 20), assignedAt: at(-21, 15) },
    { assignmentId: 'as-6', templateId: 'tpl-sommeil', patientId: HABIB, therapistId: AMEL, status: 'REVIEWED' as const, dueAt: at(-22, 20), assignedAt: at(-28, 11) },
    { assignmentId: 'as-7', templateId: 'tpl-lettre', patientId: MOUNIRA, therapistId: AMEL, status: 'SUBMITTED' as const, dueAt: at(1, 20), assignedAt: at(-7, 10) },
    { assignmentId: 'as-8', templateId: 'tpl-valeurs', patientId: HELA, therapistId: AMEL, status: 'IN_PROGRESS' as const, dueAt: at(4, 20), assignedAt: at(-6, 13) },
  ];
}
export const SUBMISSIONS: Record<string, { assignmentId: string; answers: Record<string, string>; submittedAt: string }> = {
  'as-9': { assignmentId: 'as-9', answers: { declencheur: 'Le planning des oraux affiché au tableau.', pensees: 'Je vais bloquer devant tout le monde, ils vont voir que je ne suis pas à ma place.', corps: 'Cœur qui bat, mains moites, envie de partir.', reaction: 'J’ai révisé jusqu’à 2 h du matin, et je n’ai presque pas dormi.' }, submittedAt: at(-16, 22) },
  'as-6': { assignmentId: 'as-6', answers: { coucher: 'Vers minuit, devant la télévision', reveils: 'À 4 h, presque toutes les nuits', qualite: '4', remarques: 'Je dors mieux les jours où je suis sorti marcher.' }, submittedAt: at(-23, 18) },
  'as-7': { assignmentId: 'as-7', answers: { souvenir: 'Nos goûters du dimanche chez notre mère, quand on se disputait la dernière makroudh.', dire: 'Que je t’en voulais d’être partie la première, et que je te remercie d’avoir toujours répondu au téléphone.', aujourdhui: 'Un peu mieux le matin. Le soir reste difficile, mais Najet m’appelle maintenant.' }, submittedAt: at(-1, 20) },
  'as-2': { assignmentId: 'as-2', answers: { coucher: '23 h 40 en moyenne', reveils: 'Deux, vers 3 h', qualite: '5', remarques: 'Mieux les soirs où je ne révise pas au lit.' }, submittedAt: at(-9, 21) },
  'as-4': { assignmentId: 'as-4', answers: { valeurs: 'La famille, l’honnêteté, la créativité.', pas: 'Peindre une heure le dimanche.' }, submittedAt: at(-1, 19) },
};
export const WORKSHEET_REVIEWS: Record<string, { assignmentId: string; comment: string; reviewedAt: string }> = {
  'as-2': { assignmentId: 'as-2', comment: 'Merci Lina. On voit bien le lien entre révisions au lit et réveils : on en parle jeudi.', reviewedAt: at(-8, 10) },
  'as-9': { assignmentId: 'as-9', comment: 'Très clair, Lina. Regardez la dernière case : réviser tard nourrit le cercle. C’est là qu’on va agir.', reviewedAt: at(-15, 10) },
  'as-6': { assignmentId: 'as-6', comment: 'Merci Habib. Vous l’avez remarqué vous-même : la marche du matin aide la nuit. Gardons-la.', reviewedAt: at(-21, 11) },
};

// ------------------------------------------------------------------ messages
export function conversations(): Conversation[] {
  return [
    { conversationId: 'cv-lina', patientId: LINA, therapistId: YOUSSEF, status: 'OPEN', lastMessageAt: at(0, 9, 12), unreadCount: 1 },
    { conversationId: 'cv-habib', patientId: HABIB, therapistId: AMEL, status: 'OPEN', lastMessageAt: at(-1, 17, 40), unreadCount: 0 },
    { conversationId: 'cv-karim', patientId: KARIM, therapistId: YOUSSEF, status: 'OPEN', lastMessageAt: at(-2, 19, 5), unreadCount: 1 },
    { conversationId: 'cv-ines', patientId: INES, therapistId: YOUSSEF, status: 'OPEN', lastMessageAt: at(-1, 8, 30), unreadCount: 0 },
    { conversationId: 'cv-mounira', patientId: MOUNIRA, therapistId: AMEL, status: 'OPEN', lastMessageAt: at(0, 7, 45), unreadCount: 1 },
    { conversationId: 'cv-hela', patientId: HELA, therapistId: AMEL, status: 'OPEN', lastMessageAt: at(-1, 23, 20), unreadCount: 1 },
    { conversationId: 'cv-slim', patientId: SLIM, therapistId: AMEL, status: 'OPEN', lastMessageAt: at(-4, 18), unreadCount: 0 },
  ];
}
const msg = (conversationId: string, senderId: string, sentAt: string, body: string, read = true): Message => ({ messageId: id('m'), conversationId, senderId, type: 'TEXT', body, sentAt, readAt: read ? sentAt : undefined });
export function messages(): Message[] {
  return [
    msg('cv-lina', LINA, at(-3, 21, 4), 'Bonsoir, c’est normal d’avoir le cœur qui s’emballe juste avant de dormir ?'),
    msg('cv-lina', YOUSSEF, at(-2, 9, 30), 'Bonjour Lina, oui, c’est une réaction fréquente quand le corps est en alerte. Essayez la respiration 4-7-8 ce soir, on en reparle jeudi.'),
    msg('cv-lina', LINA, at(-2, 22, 15), 'J’ai essayé, ça m’a aidée à m’endormir plus vite. Merci !'),
    msg('cv-lina', YOUSSEF, at(0, 9, 12), 'Bravo pour l’oral blanc ! Pensez à noter ce qui a marché dans votre journal.', false),
    msg('cv-habib', AMEL, at(-2, 11, 0), 'Bonjour Habib, comment s’est passée la promenade jusqu’au port ?'),
    msg('cv-habib', HABIB, at(-1, 17, 40), 'Bonjour Madame Amel. J’y suis allé deux fois. Il y avait du vent, comme le jour où nous nous sommes rencontrés.'),
    msg('cv-karim', KARIM, at(-2, 19, 5), 'Je ne suis pas sûr de pouvoir venir à la séance de vendredi.', false),
    msg('cv-ines', YOUSSEF, at(-1, 8, 30), 'Merci pour votre fiche sur les valeurs, Inès, très riche.'),
    msg('cv-mounira', AMEL, at(-2, 10, 30), 'Bonjour Madame Ayari, j’ai bien reçu votre lettre à Saïda. Nous la lirons ensemble jeudi si vous le souhaitez.'),
    msg('cv-mounira', MOUNIRA, at(0, 7, 45), 'Bonjour Madame Amel. Oui, je veux bien. Je l’ai relue ce matin, j’ai ajouté une phrase à la fin.', false),
    msg('cv-hela', AMEL, at(-3, 12, 50), 'Bonjour Hela. Pensez à la demi-journée pour vous cette semaine, même courte.'),
    msg('cv-hela', HELA, at(-1, 23, 20), 'Ma mère ne m’a pas reconnue ce soir. Je n’arrive pas à dormir. Je vous en parlerai demain.', false),
    msg('cv-slim', SLIM, at(-4, 17, 30), 'Je ne pourrai pas faire le bilan cette semaine, le travail me prend tout.'),
    msg('cv-slim', AMEL, at(-4, 18), 'Je comprends, Slim. Une ligne suffit, même tard le soir. Et rien ne presse.'),
  ];
}

// ------------------------------------------------------------------ content
export function library(): ContentItem[] {
  const item = (itemId: string, type: string, title: string, summary: string, topics: string[], durationMinutes: number, unlocked = true): ContentItem => ({ itemId, type, title, summary, language: 'fr', topics, durationMinutes, status: 'PUBLISHED', unlocked, publishedAt: at(-60), body: `${summary}\n\nPrenez un moment au calme. Installez-vous confortablement, relâchez les épaules et laissez votre respiration trouver son propre rythme. Il n’y a rien à réussir : seulement à remarquer ce qui se passe, sans le juger.\n\nRevenez à cette page autant de fois que vous le souhaitez.` });
  return [
    item('ct-respiration', 'EXERCISE', 'La respiration 4-7-8', 'Une technique simple pour calmer le corps avant de dormir ou avant une épreuve.', ['ANXIETY', 'SLEEP'], 5),
    item('ct-pensees', 'ARTICLE', 'Une pensée n’est pas un fait', 'Apprendre à repérer les pensées automatiques qui nourrissent l’anxiété.', ['ANXIETY'], 7),
    item('ct-sommeil', 'GUIDE', 'Dix habitudes pour un meilleur sommeil', 'Lumière, écrans, horaires : ce qui aide vraiment à s’endormir.', ['SLEEP'], 9),
    item('ct-deuil', 'ARTICLE', 'Le deuil n’a pas de calendrier', 'Chaque deuil suit son propre chemin. Quelques repères pour traverser les vagues.', ['GRIEF'], 8),
    item('ct-meditation', 'MEDITATION', 'Dix minutes de pleine conscience', 'Une méditation guidée pour revenir à l’instant présent.', ['STRESS', 'ANXIETY'], 10),
    item('ct-oral', 'EXERCISE', 'Préparer un oral sans paniquer', 'Visualisation, ancrage et respiration, étape par étape.', ['WORK_SCHOOL_STRESS', 'ANXIETY'], 12, false),
    item('ct-solitude', 'PODCAST', 'Rompre la solitude, un pas après l’autre', 'Témoignages et conseils pour recréer du lien après une perte.', ['GRIEF', 'RELATIONSHIP_PROBLEMS'], 18),
    item('ct-estime', 'GUIDE', 'Se parler avec bienveillance', 'Remplacer l’autocritique par un regard plus juste sur soi.', ['SELF_ESTEEM'], 6, false),
  ];
}

// ------------------------------------------------------------------ notifications
export function notifications(): Record<string, { notificationId: string; type: string; payload: Record<string, unknown>; status: string; createdAt: string; readAt?: string }[]> {
  const n = (type: string, payload: Record<string, unknown>, createdAt: string, read = false) => ({ notificationId: id('nt'), type, payload, status: 'SENT', createdAt, readAt: read ? createdAt : undefined });
  return {
    [LINA]: [n('MESSAGE_RECEIVED', { senderName: 'Youssef Ben Salah', preview: 'Bravo pour l’oral blanc !' }, at(0, 9, 12)), n('APPOINTMENT_REMINDER', { startsAt: at(2, 14), therapistName: 'Youssef Ben Salah' }, at(0, 8)), n('WORKSHEET_ASSIGNED', { title: 'Restructuration des pensées (TCC)' }, at(-7, 15), true), n('GOAL_REVIEWED', { title: 'Mieux dormir avant les examens' }, at(-7, 15), true)],
    [HABIB]: [n('APPOINTMENT_REMINDER', { startsAt: at(4, 10), therapistName: 'Amel Trabelsi' }, at(-1, 9)), n('MESSAGE_RECEIVED', { senderName: 'Amel Trabelsi', preview: 'Comment s’est passée la promenade ?' }, at(-2, 11), true)],
    [YOUSSEF]: [n('APPOINTMENT_REQUESTED', { patientName: 'Sami Riahi', startsAt: at(3, 11) }, at(0, 7, 50)), n('WORKSHEET_SUBMITTED', { patientName: 'Inès Haddad', title: 'Mes valeurs (ACT)' }, at(-1, 19)), n('MESSAGE_RECEIVED', { senderName: 'Karim Tlili', preview: 'Je ne suis pas sûr de pouvoir venir…' }, at(-2, 19, 5)), n('REVIEW_RECEIVED', { rating: 5 }, at(-4, 12), true)],
    [AMEL]: [
      n('MESSAGE_RECEIVED', { senderName: 'Mounira Ayari', preview: 'Je l’ai relue ce matin…' }, at(0, 7, 45)),
      n('APPOINTMENT_REQUESTED', { patientName: 'Hela Mabrouk', startsAt: at(6, 9) }, at(0, 7, 10)),
      n('MESSAGE_RECEIVED', { senderName: 'Hela Mabrouk', preview: 'Je n’arrive pas à dormir…' }, at(-1, 23, 20)),
      n('WORKSHEET_SUBMITTED', { patientName: 'Mounira Ayari', title: 'Lettre à la personne disparue' }, at(-1, 20)),
      n('MESSAGE_RECEIVED', { senderName: 'Habib Gharbi', preview: 'J’y suis allé deux fois…' }, at(-1, 17, 40), true),
      n('REVIEW_RECEIVED', { rating: 5 }, at(-5, 12), true),
    ],
  };
}

// ------------------------------------------------------------------ clinical notes, reviews, billing
export function notes() {
  return [
    { noteId: 'nt-1', patientId: LINA, content: 'Anxiété anticipatoire avant les examens, ruminations le soir, endormissement tardif.\n\nPistes : restructuration des pensées (TCC), routine du coucher, écran coupé à 23 h.', revision: 2, createdAt: at(-21, 15), updatedAt: at(-14, 15) },
    { noteId: 'nt-2', patientId: LINA, content: 'Nette amélioration du sommeil. Lina repère seule ses pensées automatiques. Prochaine étape : exposition progressive à l’oral.', revision: 1, createdAt: at(-7, 15) },
    { noteId: 'nt-3', patientId: KARIM, content: 'Isolement depuis la rupture. Évoque peu ses amis. Humeur en baisse sur trois semaines — à surveiller.', revision: 1, createdAt: at(-6, 17) },
    { noteId: 'nt-4', patientId: HABIB, content: 'Deuil de quatre mois, sans signe de complication. Rituels conservés (deux tasses). Isolement social marqué ; les sorties au port sont une ressource.\n\nPistes : lettres hebdomadaires, reprise progressive des liens (café du port).', revision: 1, createdAt: at(-35, 11) },
    { noteId: 'nt-5', patientId: HABIB, content: 'Habib parle de Fatma au passé pour la première fois. Premier marché seul. Sommeil encore court (4 h–5 h). Rester attentive à la date anniversaire du mariage, en décembre.', revision: 1, createdAt: at(-7, 11) },
    { noteId: 'nt-6', patientId: MOUNIRA, content: 'Deuil de sa sœur jumelle. Sentiment d’avoir « perdu la moitié de sa voix ». L’heure de l’appel quotidien (19 h) est le moment le plus dur.\n\nPistes : lettre à Saïda, ritualiser 19 h autrement.', revision: 1, createdAt: at(-14, 10) },
    { noteId: 'nt-7', patientId: SLIM, content: 'Deuil paternel avec rôle de pilier familial. Peu d’espace pour lui-même. Ne remplit plus ses bilans depuis dix jours — à relancer sans pression.', revision: 1, createdAt: at(-3, 12) },
    { noteId: 'nt-8', patientId: HELA, content: 'Aidante principale, épuisement. Deuil anticipé de sa mère encore vivante, culpabilité à l’idée de souffler. Humeur en baisse régulière.', revision: 1, createdAt: at(-6, 13) },
  ];
}
export const REVIEWS_OF_YOUSSEF = [
  { reviewId: 'rev-1', rating: 5, comment: 'Très à l’écoute, des conseils concrets dès la première séance.', createdAt: at(-4, 12) },
  { reviewId: 'rev-2', rating: 5, comment: 'Je dors enfin mieux. Merci pour la patience.', createdAt: at(-12, 18) },
  { reviewId: 'rev-3', rating: 4, comment: 'Bon accompagnement, j’aurais aimé des créneaux plus tôt le matin.', createdAt: at(-20, 9) },
  { reviewId: 'rev-4', rating: 5, comment: 'Il explique simplement ce qui se passe dans la tête quand on panique. Ça m’a beaucoup aidée avant mes partiels.', createdAt: at(-27, 20) },
  { reviewId: 'rev-5', rating: 5, createdAt: at(-33, 11) },
  { reviewId: 'rev-6', rating: 4, comment: 'Séances par écrit très pratiques quand on n’ose pas parler.', createdAt: at(-41, 16) },
  { reviewId: 'rev-7', rating: 5, comment: 'Bienveillant et ponctuel.', createdAt: at(-48, 10) },
  { reviewId: 'rev-8', rating: 3, comment: 'Utile, mais les exercices à faire entre les séances m’ont semblé un peu lourds au début.', createdAt: at(-55, 18) },
  { reviewId: 'rev-9', rating: 5, comment: 'Je recommande à tous les étudiants stressés.', createdAt: at(-63, 14) },
  { reviewId: 'rev-10', rating: 5, createdAt: at(-70, 9) },
  { reviewId: 'rev-11', rating: 4, comment: 'Une vraie écoute, et des outils concrets.', createdAt: at(-82, 17) },
  { reviewId: 'rev-12', rating: 5, comment: 'Merci pour tout.', createdAt: at(-95, 15) },
];
export const REVIEWS_OF_AMEL = [
  { reviewId: 'rea-1', rating: 5, comment: 'Elle m’a laissé parler de ma femme sans jamais me presser. Les séances par téléphone m’ont beaucoup aidé.', createdAt: at(-5, 12) },
  { reviewId: 'rea-2', rating: 5, comment: 'Une grande douceur, et des mots justes au bon moment.', createdAt: at(-16, 18) },
  { reviewId: 'rea-3', rating: 5, comment: 'Après le décès de mon fils, je ne pensais pas pouvoir en parler à quelqu’un. Merci.', createdAt: at(-29, 10) },
  { reviewId: 'rea-4', rating: 4, comment: 'Très humaine. Les créneaux sont surtout le matin, ce qui ne m’arrange pas toujours.', createdAt: at(-37, 9) },
  { reviewId: 'rea-5', rating: 5, createdAt: at(-44, 15) },
  { reviewId: 'rea-6', rating: 5, comment: 'Elle a aidé toute la famille à se parler après la maladie de notre père.', createdAt: at(-58, 17) },
  { reviewId: 'rea-7', rating: 4, comment: 'Patiente et à l’écoute, même quand je n’arrivais pas à dire grand-chose.', createdAt: at(-71, 11) },
  { reviewId: 'rea-8', rating: 5, comment: 'Je recommande aux personnes âgées : tout se fait par la voix, simplement.', createdAt: at(-90, 10) },
];
export const PLANS = [
  { planId: 'plan-free', code: 'ESSENTIAL', name: 'Essentiel', priceMinor: 0, currency: 'TND', interval: 'NONE' as const, features: ['MESSAGING', 'SESSIONS', 'SELF_CARE'] },
  { planId: 'plan-serenite', code: 'SERENITY', name: 'Sérénité', priceMinor: 2900, currency: 'TND', interval: 'MONTHLY' as const, features: ['MESSAGING', 'SESSIONS', 'SELF_CARE', 'AI_ASSISTANT', 'AI_JOURNAL', 'PREMIUM_CONTENT'] },
  { planId: 'plan-annuel', code: 'SERENITY_YEAR', name: 'Sérénité annuel', priceMinor: 29000, currency: 'TND', interval: 'YEARLY' as const, features: ['MESSAGING', 'SESSIONS', 'SELF_CARE', 'AI_ASSISTANT', 'AI_JOURNAL', 'PREMIUM_CONTENT', 'PRIORITY_SUPPORT'] },
];
export const CRISIS = [
  { resourceId: 'cr-samu', country: 'TN', language: 'fr', type: 'EMERGENCY', name: 'SAMU — urgences médicales', contact: '190', hours: '24 h/24, 7 j/7', verified: true, placeholder: false },
  { resourceId: 'cr-protection', country: 'TN', language: 'fr', type: 'EMERGENCY', name: 'Protection civile', contact: '198', hours: '24 h/24', verified: true, placeholder: false },
  { resourceId: 'cr-ecoute', country: 'TN', language: 'fr', type: 'HELPLINE', name: 'Ligne d’écoute psychologique (fictive pour la maquette)', contact: '80 100 000', hours: 'Tous les jours, 8 h – 22 h', verified: false, placeholder: true },
];
