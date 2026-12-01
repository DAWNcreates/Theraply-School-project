import { humanise } from './format';

/**
 * The controlled vocabularies, mirrored from the API contract.
 *
 * <p>These are enums in the backend, fixed at compile time, so the interface carries the same
 * list rather than waiting on a round trip to draw a form. The reference endpoint
 * (`/api/v1/reference/{vocabulary}`) remains the source of truth for translated labels; when the
 * UI gains a second language, the pickers should read from it instead.
 */

export interface Option {
  value: string;
  label: string;
}

const options = (values: readonly string[]): Option[] =>
  values.map((value) => ({ value, label: humanise(value) }));

export const CONCERNS = options([
  'ANXIETY',
  'DEPRESSION',
  'STRESS',
  'RELATIONSHIP_PROBLEMS',
  'GRIEF',
  'TRAUMA',
  'SELF_ESTEEM',
  'WORK_SCHOOL_STRESS',
  'SLEEP',
  'FAMILY_PROBLEMS',
]);

export const THERAPY_GOALS = options([
  'MANAGE_ANXIETY',
  'IMPROVE_RELATIONSHIPS',
  'IMPROVE_SLEEP',
  'DEVELOP_COPING_MECHANISMS',
  'PROCESS_GRIEF',
  'IMPROVE_CONFIDENCE',
]);

export const APPROACHES = options([
  'CBT',
  'DBT',
  'ACT',
  'MINDFULNESS',
  'PSYCHODYNAMIC',
  'SOLUTION_FOCUSED',
]);

export const FORMATS = options(['VIDEO', 'AUDIO', 'TEXT']);

export const GENDERS = options(['FEMALE', 'MALE', 'NON_BINARY', 'PREFER_NOT_TO_SAY']);

export const STRENGTHS = options(['MUST', 'PREFER', 'NONE']);

export const AGE_RANGES = options([
  'AGE_18_24',
  'AGE_25_34',
  'AGE_35_44',
  'AGE_45_54',
  'AGE_55_64',
  'AGE_65_PLUS',
]);

export const COMMUNICATION_STYLES = options(['DIRECT', 'GENTLE', 'STRUCTURED', 'EXPLORATORY']);

export const LANGUAGES: Option[] = [
  { value: 'en', label: 'English' },
  { value: 'fr', label: 'French' },
];

export const SCOPES: { value: string; label: string; explains: string }[] = [
  {
    value: 'INTAKE',
    label: 'What brought me here',
    explains: 'The answers you gave when setting up — concerns, goals, preferences.',
  },
  {
    value: 'MOOD',
    label: 'Check-ins',
    explains: 'Your daily mood, anxiety, sleep and energy numbers. Not your journal.',
  },
  { value: 'GOALS', label: 'Goals', explains: 'The goals you set and how you are tracking them.' },
  {
    value: 'WORKSHEETS',
    label: 'Worksheets',
    explains: 'Worksheets they assign you, and the answers you submit.',
  },
  {
    value: 'SESSION_SUMMARIES',
    label: 'Session summaries',
    explains: 'Summaries written for you after a session.',
  },
];

/** Session formats, with what each actually means for the person choosing. */
export const FORMAT_HINTS: Record<string, string> = {
  VIDEO: 'Face to face, on camera',
  AUDIO: 'Voice only',
  TEXT: 'Written, in the chat',
};
