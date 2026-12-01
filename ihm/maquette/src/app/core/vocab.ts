import { humanise } from './format';

/**
 * The controlled vocabularies, mirrored from the API contract, with their French labels.
 */

export interface Option {
  value: string;
  label: string;
}

const options = (values: readonly string[]): Option[] => values.map((value) => ({ value, label: humanise(value) }));

export const CONCERNS = options(['ANXIETY', 'DEPRESSION', 'STRESS', 'RELATIONSHIP_PROBLEMS', 'GRIEF', 'TRAUMA', 'SELF_ESTEEM', 'WORK_SCHOOL_STRESS', 'SLEEP', 'FAMILY_PROBLEMS']);

export const THERAPY_GOALS = options(['MANAGE_ANXIETY', 'IMPROVE_RELATIONSHIPS', 'IMPROVE_SLEEP', 'DEVELOP_COPING_MECHANISMS', 'PROCESS_GRIEF', 'IMPROVE_CONFIDENCE']);

export const APPROACHES = options(['CBT', 'DBT', 'ACT', 'MINDFULNESS', 'PSYCHODYNAMIC', 'SOLUTION_FOCUSED']);

export const FORMATS = options(['VIDEO', 'AUDIO', 'TEXT']);

export const GENDERS = options(['FEMALE', 'MALE', 'NON_BINARY', 'PREFER_NOT_TO_SAY']);

export const STRENGTHS = options(['MUST', 'PREFER', 'NONE']);

export const AGE_RANGES = options(['AGE_18_24', 'AGE_25_34', 'AGE_35_44', 'AGE_45_54', 'AGE_55_64', 'AGE_65_PLUS']);

export const COMMUNICATION_STYLES = options(['DIRECT', 'GENTLE', 'STRUCTURED', 'EXPLORATORY']);

export const LANGUAGES: Option[] = [
  { value: 'fr', label: 'Français' },
  { value: 'en', label: 'Anglais' },
];

export const SCOPES: { value: string; label: string; explains: string }[] = [
  { value: 'INTAKE', label: 'Ce qui m’amène', explains: 'Vos réponses au questionnaire d’accueil : motifs, objectifs, préférences.' },
  { value: 'MOOD', label: 'Mes bilans d’humeur', explains: 'Vos notes quotidiennes d’humeur, d’anxiété, de sommeil et d’énergie. Pas votre journal.' },
  { value: 'GOALS', label: 'Mes objectifs', explains: 'Les objectifs que vous vous fixez et leur avancement.' },
  { value: 'WORKSHEETS', label: 'Mes fiches', explains: 'Les fiches d’exercice qu’il vous confie, et vos réponses.' },
  { value: 'SESSION_SUMMARIES', label: 'Résumés de séance', explains: 'Les résumés rédigés pour vous après une séance.' },
];

/** Session formats, with what each actually means for the person choosing. */
export const FORMAT_HINTS: Record<string, string> = {
  VIDEO: 'En face à face, à l’écran',
  AUDIO: 'La voix seulement, sans caméra',
  TEXT: 'Par écrit, dans la messagerie',
};

/** The same scopes, as the therapist reads them: what they are allowed to see. */
export const SCOPE_FOR_THERAPIST: Record<string, string> = {
  INTAKE: 'Questionnaire d’accueil',
  MOOD: 'Bilans',
  GOALS: 'Objectifs',
  WORKSHEETS: 'Fiches',
  SESSION_SUMMARIES: 'Résumés de séance',
};
