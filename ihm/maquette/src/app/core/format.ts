import { NAMES } from './mock/data';
/**
 * Turning the backend's vocabulary into French a person can read.
 *
 * <p>The API speaks in stable codes — `WORK_SCHOOL_STRESS`, `AGE_25_34`, `IN_PROGRESS` — which is
 * right for an API and wrong for a screen. Everything visible goes through here, so a code never
 * leaks into the interface. Maquette : tout est en français, aux formats français (dates,
 * heures sur 24 h, montants en dinars) — la cohérence de langue corrige ANO-08.
 */

/** Every code the screens can meet, said the way a French speaker would say it. */
const FR = new Map<string, string>([
  ['SUCCEEDED', 'Payé'], ['REFUNDED', 'Remboursé'], ['PENDING', 'En attente'], ['IN_REVIEW', 'En revue'], ['VERIFIED', 'Vérifié'],
  // concerns, goals, approaches
  ['ANXIETY', 'Anxiété'], ['DEPRESSION', 'Dépression'], ['STRESS', 'Stress'], ['RELATIONSHIP_PROBLEMS', 'Relations'],
  ['GRIEF', 'Deuil'], ['TRAUMA', 'Traumatisme'], ['SELF_ESTEEM', 'Estime de soi'], ['WORK_SCHOOL_STRESS', 'Stress des études ou du travail'],
  ['SLEEP', 'Sommeil'], ['FAMILY_PROBLEMS', 'Famille'], ['MANAGE_ANXIETY', 'Apaiser mon anxiété'], ['IMPROVE_RELATIONSHIPS', 'Améliorer mes relations'],
  ['IMPROVE_SLEEP', 'Mieux dormir'], ['DEVELOP_COPING_MECHANISMS', 'Trouver des stratégies pour faire face'], ['PROCESS_GRIEF', 'Traverser un deuil'],
  ['IMPROVE_CONFIDENCE', 'Prendre confiance en moi'], ['CBT', 'TCC'], ['DBT', 'TCD'], ['ACT', 'ACT'], ['MINDFULNESS', 'Pleine conscience'],
  ['PSYCHODYNAMIC', 'Psychodynamique'], ['SOLUTION_FOCUSED', 'Orientée solutions'], ['SYSTEMIC', 'Systémique'],
  // people and preferences
  ['FEMALE', 'Femme'], ['MALE', 'Homme'], ['NON_BINARY', 'Non binaire'], ['PREFER_NOT_TO_SAY', 'Je préfère ne pas le dire'],
  ['MUST', 'Indispensable'], ['PREFER', 'De préférence'], ['NONE', 'Peu importe'], ['DIRECT', 'Direct'], ['GENTLE', 'Tout en douceur'],
  ['STRUCTURED', 'Structuré'], ['EXPLORATORY', 'Exploratoire'], ['VIDEO', 'Vidéo'], ['AUDIO', 'Audio'], ['TEXT', 'Écrit'],
  // consents and scopes
  ['THERAPIST_DATA_ACCESS', 'Accès de mon thérapeute à mes données'], ['AI_PROCESSING', 'Fonctions d’IA'], ['JOURNAL_SHARING', 'Partage du journal'],
  ['TERMS', 'Conditions d’utilisation'], ['PRIVACY', 'Politique de confidentialité'], ['SESSION_SUMMARIES', 'Résumés de séance'],
  ['INTAKE', 'Questionnaire d’accueil'], ['MOOD', 'Humeur'], ['GOALS', 'Objectifs'], ['WORKSHEETS', 'Fiches'],
  // statuses
  ['REQUESTED', 'Demandé'], ['CONFIRMED', 'Confirmé'], ['CANCELLED', 'Annulé'], ['COMPLETED', 'Terminé'], ['NO_SHOW', 'Absence'],
  ['RESCHEDULED', 'Reporté'], ['ACTIVE', 'En cours'], ['ACHIEVED', 'Atteint'], ['PAUSED', 'En pause'], ['ABANDONED', 'Abandonné'],
  ['ENDED', 'Terminée'], ['PENDING', 'En attente'], ['APPROVED', 'Approuvé'], ['VERIFIED', 'Vérifié'], ['REJECTED', 'Refusé'],
  ['ASSIGNED', 'À faire'], ['IN_PROGRESS', 'En cours'], ['SUBMITTED', 'Rendue'], ['REVIEWED', 'Relue'], ['OVERDUE', 'En retard'],
  ['PAID', 'Payée'], ['OPEN', 'Ouverte'], ['DRAFT', 'Brouillon'], ['PAST_DUE', 'Impayé'], ['IN_REVIEW', 'En relecture'],
  ['SCHEDULED', 'Prévue'], ['LIVE', 'En cours'], ['READY', 'Prête'], ['FAILED', 'Échec'], ['TECH_FAILURE', 'Problème technique'],
  // channels, signals, misc
  ['IN_APP', 'Dans l’application'], ['EMAIL', 'E-mail'], ['SMS', 'SMS'], ['PUSH', 'Notification'], ['SAFETY_DEGRADED', 'Sécurité indisponible'],
  ['MODERATION_NOTICE', 'Avis de modération'], ['SAFETY_ESCALATION', 'Alerte de sécurité'], ['OPEN_SAFETY_FLAG', 'Alerte de sécurité ouverte'],
  ['NO_CHECK_IN', 'Pas de bilan récent'], ['NO_CONTACT', 'Sans contact'], ['MOOD_DECLINE', 'Humeur en baisse'], ['OVERDUE_WORKSHEET', 'Fiche en retard'],
  ['ARTICLE', 'Article'], ['EXERCISE', 'Exercice'], ['MEDITATION', 'Méditation'], ['PODCAST', 'Podcast'], ['GUIDE', 'Guide'],
  ['JOURNAL', 'Journal'], ['WORKSHEET', 'Fiche'], ['SESSION_SUMMARY', 'Résumé de séance'], ['CHECK_IN', 'Bilan'],
  ['MONTHLY', 'Mensuel'], ['YEARLY', 'Annuel'], ['MESSAGING', 'Messagerie'], ['SESSIONS', 'Séances'], ['SELF_CARE', 'Prendre soin de soi'],
  ['AI_ASSISTANT', 'Assistant IA'], ['PRIORITY_SUPPORT', 'Accompagnement prioritaire'],
  // emotions (journal intelligent)
  ['JOY', 'Joie'], ['SADNESS', 'Tristesse'], ['FEAR', 'Peur'], ['ANGER', 'Colère'], ['CALM', 'Calme'], ['HOPE', 'Espoir'],
  ['GRATITUDE', 'Gratitude'], ['LONELINESS', 'Solitude'], ['WORRY', 'Inquiétude'], ['FATIGUE', 'Fatigue'], ['PRIDE', 'Fierté'],
  ['NOSTALGIA', 'Nostalgie'], ['RELIEF', 'Soulagement'],
]);

/** `WORK_SCHOOL_STRESS` becomes `Stress des études ou du travail`. */
export function humanise(code: string | null | undefined): string {
  if (!code) {
    return '';
  }
  const known = FR.get(code.toUpperCase());
  if (known) {
    return known;
  }
  if (code.startsWith('AGE_')) {
    return code.replace('AGE_', '').replace('_PLUS', ' ans et plus').replace('_', '–') + (code.endsWith('PLUS') ? '' : ' ans');
  }
  const words = code.split(/[_\s]+/).filter(Boolean).map((w) => w.toLowerCase());
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** An amount in minor units, as the API stores money. Dinars are written « 60 DT ». */
export function money(minor: number | undefined | null, currency = 'TND'): string {
  if (minor === undefined || minor === null) {
    return '—';
  }
  const value = minor / 100;
  if (currency === 'TND') {
    return `${value.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} DT`;
  }
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency, minimumFractionDigits: minor % 100 === 0 ? 0 : 2 }).format(value);
}

const DATE = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const DATE_SHORT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const TIME = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const WEEKDAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' });
const LONG = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

export function date(iso: string | null | undefined): string {
  return iso ? DATE.format(new Date(iso)) : '—';
}

/** « 14 h 00 » : l'heure à la française, avec des espaces insécables pour qu'elle ne se coupe jamais. */
export function time(iso: string | null | undefined): string {
  return iso ? TIME.format(new Date(iso)).replace(':', ' h ') : '—';
}

export function dateTime(iso: string | null | undefined): string {
  return iso ? `${DATE.format(new Date(iso))}, ${time(iso)}` : '—';
}

export function weekday(iso: string | null | undefined): string {
  return iso ? WEEKDAY.format(new Date(iso)) : '';
}

/** « jeudi 22 octobre ». */
export function longDay(iso: string | null | undefined): string {
  return iso ? LONG.format(new Date(iso)) : '—';
}

/** « Aujourd'hui », « Demain », « jeudi », ou une date — ce qu'une personne dirait vraiment. */
export function friendlyDay(iso: string | null | undefined): string {
  if (!iso) {
    return '—';
  }
  const value = new Date(iso);
  const days = Math.round((startOfDay(value).getTime() - startOfDay(new Date()).getTime()) / 86_400_000);
  if (days === 0) return 'Aujourd’hui';
  if (days === 1) return 'Demain';
  if (days === -1) return 'Hier';
  if (days > 1 && days < 7) return capital(WEEKDAY.format(value));
  return DATE_SHORT.format(value);
}

/** « il y a 3 minutes », pour les listes de messages et de notifications. */
export function ago(iso: string | null | undefined): string {
  if (!iso) {
    return '';
  }
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 45) return 'à l’instant';
  const units: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, 'second'], [3600, 'minute'], [86_400, 'hour'], [604_800, 'day'], [2_629_800, 'week'], [31_557_600, 'month'],
  ];
  const relative = new Intl.RelativeTimeFormat('fr-FR', { numeric: 'auto' });
  let previous = 1;
  for (const [limit, unit] of units) {
    if (seconds < limit) {
      return relative.format(-Math.round(seconds / previous), unit);
    }
    previous = limit;
  }
  return relative.format(-Math.round(seconds / 31_557_600), 'year');
}

export function duration(minutes: number | undefined | null): string {
  if (!minutes) {
    return '—';
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest}` : `${hours} h`;
}

/** Les initiales, là où un produit montrerait une photo. */
export function initials(name: string | null | undefined): string {
  if (!name) {
    return '—';
  }
  const parts = name.replace(/^(Dr|Pr|M\.|Mme)\.?\s+/i, '').split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] ?? '').concat(parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '').toUpperCase();
}

export function capital(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** Bonjour, bon après-midi, bonsoir — selon l'heure. */
export function greeting(): string {
  const h = new Date().getHours();
  return h < 5 ? 'Bonne nuit' : h < 18 ? 'Bonjour' : 'Bonsoir';
}

function startOfDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

/** A local `datetime-local` input value from an ISO instant, and back. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(value: string): string {
  return new Date(value).toISOString();
}

/** Today in `yyyy-MM-dd`, for date inputs. */
export function todayIso(): string {
  return isoDayOffset(0);
}

/**
 * How a patient is named on therapist screens.
 *
 * <p>Maquette : l'API d'origine ne renvoie que des identifiants (« Patient 3F2A »), ce qui oblige le
 * thérapeute à mémoriser des codes. La maquette affiche le prénom que le patient a choisi de
 * partager avec son thérapeute — reconnaître plutôt que se souvenir (Nielsen, heuristique 6).
 */
const PATIENT_NAMES = new Map<string, string>();
export function registerPatientName(id: string, name: string): void {
  PATIENT_NAMES.set(id, name);
}
export function patientLabel(patientId: string | null | undefined): string {
  if (!patientId) {
    return 'Patient';
  }
  return PATIENT_NAMES.get(patientId) ?? NAMES[patientId] ?? `Patient ${patientId.slice(0, 4).toUpperCase()}`;
}

/** A short, stable reference for any identifier. */
export function shortRef(id: string | null | undefined): string {
  return id ? id.slice(0, 8) : '—';
}

/** A code for an uppercase-code field: `Licence expirée` becomes `LICENCE_EXPIREE`. */
export function toCode(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase().replace(/[^A-Z]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
}

/** `yyyy-MM-dd` for a date some days from today (negative for the past). */
export function isoDayOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
