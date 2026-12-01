/**
 * Turning the backend's vocabulary into English a person can read.
 *
 * <p>The API speaks in stable codes — `WORK_SCHOOL_STRESS`, `AGE_25_34`, `IN_PROGRESS` — which is
 * right for an API and wrong for a screen. Everything visible goes through here, so a code never
 * leaks into the interface, and a new code degrades to readable words rather than shouting.
 */

/** Words that should keep their own casing when a code is humanised. */
const KEEP = new Map<string, string>([
  ['AI', 'AI'],
  ['CBT', 'CBT'],
  ['DBT', 'DBT'],
  ['ACT', 'ACT'],
  ['SMS', 'SMS'],
  ['ICS', 'ICS'],
  ['URL', 'URL'],
  ['ID', 'ID'],
]);

/** Phrases worth saying differently from a mechanical de-underscoring. */
const PHRASES = new Map<string, string>([
  ['WORK_SCHOOL_STRESS', 'Work or school stress'],
  ['RELATIONSHIP_PROBLEMS', 'Relationships'],
  ['FAMILY_PROBLEMS', 'Family'],
  ['SELF_ESTEEM', 'Self-esteem'],
  ['DEVELOP_COPING_MECHANISMS', 'Develop coping strategies'],
  ['PROCESS_GRIEF', 'Work through grief'],
  ['IMPROVE_CONFIDENCE', 'Build confidence'],
  ['MANAGE_ANXIETY', 'Manage anxiety'],
  ['IMPROVE_RELATIONSHIPS', 'Improve relationships'],
  ['IMPROVE_SLEEP', 'Sleep better'],
  ['SOLUTION_FOCUSED', 'Solution-focused'],
  ['PREFER_NOT_TO_SAY', 'Prefer not to say'],
  ['NON_BINARY', 'Non-binary'],
  ['THERAPIST_DATA_ACCESS', 'Therapist access to my data'],
  ['AI_PROCESSING', 'AI features'],
  ['JOURNAL_SHARING', 'Journal sharing'],
  ['TERMS', 'Terms of service'],
  ['PRIVACY', 'Privacy notice'],
  ['SESSION_SUMMARIES', 'Session summaries'],
  ['IN_APP', 'In app'],
  ['NO_SHOW', 'No show'],
  ['PAST_DUE', 'Past due'],
  ['IN_PROGRESS', 'In progress'],
  ['IN_REVIEW', 'In review'],
  ['TECH_FAILURE', 'Technical failure'],
  ['SAFETY_DEGRADED', 'Safety unavailable'],
  ['MODERATION_NOTICE', 'Moderation notice'],
  ['SAFETY_ESCALATION', 'Safety flag'],
  ['OPEN_SAFETY_FLAG', 'Open safety flag'],
  ['NO_CHECK_IN', 'No check-ins'],
  ['NO_CONTACT', 'No contact'],
  ['MOOD_DECLINE', 'Mood declining'],
  ['OVERDUE_WORKSHEET', 'Overdue worksheet'],
]);

/** `WORK_SCHOOL_STRESS` becomes `Work or school stress`. */
export function humanise(code: string | null | undefined): string {
  if (!code) {
    return '';
  }
  const phrase = PHRASES.get(code);
  if (phrase) {
    return phrase;
  }
  if (code.startsWith('AGE_')) {
    const range = code.replace('AGE_', '').replace('_PLUS', '+').replace('_', '–');
    return range;
  }
  const words = code.split(/[_\s]+/).filter(Boolean);
  return words
    .map((word, index) => {
      const kept = KEEP.get(word.toUpperCase());
      if (kept) {
        return kept;
      }
      const lower = word.toLowerCase();
      return index === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
    })
    .join(' ');
}

/** An amount in minor units, as the API stores money. */
export function money(minor: number | undefined | null, currency = 'EUR'): string {
  if (minor === undefined || minor === null) {
    return '—';
  }
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
  }).format(minor / 100);
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const DATE_SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const TIME = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long' });

export function date(iso: string | null | undefined): string {
  return iso ? DATE.format(new Date(iso)) : '—';
}

export function time(iso: string | null | undefined): string {
  return iso ? TIME.format(new Date(iso)) : '—';
}

export function dateTime(iso: string | null | undefined): string {
  return iso ? `${DATE.format(new Date(iso))}, ${TIME.format(new Date(iso))}` : '—';
}

export function weekday(iso: string | null | undefined): string {
  return iso ? WEEKDAY.format(new Date(iso)) : '';
}

/**
 * "Today", "Tomorrow", "Tuesday", or a date — whichever a person would actually say.
 */
export function friendlyDay(iso: string | null | undefined): string {
  if (!iso) {
    return '—';
  }
  const value = new Date(iso);
  const today = new Date();
  const days = Math.round(
    (startOfDay(value).getTime() - startOfDay(today).getTime()) / 86_400_000,
  );
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  if (days > 1 && days < 7) return WEEKDAY.format(value);
  return DATE_SHORT.format(value);
}

/** "3 minutes ago", for message and notification lists. */
export function ago(iso: string | null | undefined): string {
  if (!iso) {
    return '';
  }
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 45) return 'just now';
  const units: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, 'second'],
    [3600, 'minute'],
    [86_400, 'hour'],
    [604_800, 'day'],
    [2_629_800, 'week'],
    [31_557_600, 'month'],
  ];
  const relative = new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' });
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
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** The initials shown where a product would otherwise show a photograph. */
export function initials(name: string | null | undefined): string {
  if (!name) {
    return '—';
  }
  const parts = name.replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/i, '').split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] ?? '').concat(parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '')
    .toUpperCase();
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
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * How a patient is named on therapist and admin screens.
 *
 * <p>The APIs those screens read return identifiers, never names — deliberately, so a list of
 * patients is not a list of people. The short form is stable and enough to tell rows apart.
 */
export function patientLabel(patientId: string | null | undefined): string {
  return patientId ? `Patient ${patientId.slice(0, 4).toUpperCase()}` : 'Patient';
}

/** A short, stable reference for any identifier shown in an admin table. */
export function shortRef(id: string | null | undefined): string {
  return id ? id.slice(0, 8) : '—';
}

/** A code for an uppercase-code field: `Licence expired` becomes `LICENCE_EXPIRED`. */
export function toCode(text: string): string {
  return text
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

/** `yyyy-MM-dd` for a date some days from today (negative for the past). */
export function isoDayOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
