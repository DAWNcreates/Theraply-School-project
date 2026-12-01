/**
 * The shapes the API actually returns.
 *
 * <p>Hand-written rather than generated from the OpenAPI document. A generator would produce all
 * 159 schemas with every field optional, and the result reads like machine output; these are the
 * ones the interface uses, named as the screens talk about them.
 *
 * <p>Fields are optional where the backend genuinely omits them, and required where it always
 * sends them — guessing the other way round is how `undefined` ends up rendered on a page.
 */

export type Uuid = string;
export type Iso = string;

export type SessionFormat = 'VIDEO' | 'AUDIO' | 'TEXT';
export type SharingScope = 'INTAKE' | 'MOOD' | 'GOALS' | 'WORKSHEETS' | 'SESSION_SUMMARIES';
export type Strength = 'MUST' | 'PREFER' | 'NONE';
export type Gender = 'FEMALE' | 'MALE' | 'NON_BINARY' | 'PREFER_NOT_TO_SAY';
export type RiskLevel = 'NONE' | 'LOW' | 'ELEVATED' | 'HIGH' | 'IMMINENT';

export interface Page<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

/* --- patients ----------------------------------------------------------- */

export interface PatientProfile {
  patientId: Uuid;
  ageRange?: string;
  concerns?: string[];
  goals?: string[];
  preferredApproaches?: string[];
  preferredFormats?: SessionFormat[];
  preferredLanguages?: string[];
  languageStrength?: Strength;
  preferredTherapistGender?: Gender;
  genderStrength?: Strength;
  communicationStyle?: string;
  goalNotes?: string;
  specialCategoryOptIn?: boolean;
  culturalPreferences?: string;
  religiousConsiderations?: string;
  completedSteps?: Record<string, string>;
  remainingSteps?: string[];
  onboardingComplete: boolean;
  onboardingCompletedAt?: Iso;
}

/* --- therapists --------------------------------------------------------- */

export interface SessionType {
  format: SessionFormat;
  durationMinutes: number;
  priceMinor: number;
  currency: string;
}

export interface Credential {
  title: string;
  institution?: string;
  year?: number;
}

export interface TherapistProfile {
  therapistId: Uuid;
  displayName: string;
  photoRef?: string;
  bio?: string;
  specializations?: string[];
  approaches?: string[];
  languages?: string[];
  clientPopulations?: string[];
  gender?: Gender;
  yearsExperience?: number;
  credentials?: Credential[];
  sessionTypes?: SessionType[];
  acceptingNewPatients?: boolean;
  aggregateRating?: number;
  reviewCount?: number;
}

export interface OwnTherapistProfile extends TherapistProfile {
  verificationStatus?: string;
  licenseNumber?: string;
  licenseAuthority?: string;
  licenseExpiresAt?: string;
}

/* --- matching ----------------------------------------------------------- */

export interface Recommendation {
  therapistId: Uuid;
  displayName: string;
  rank: number;
  score: number;
  specializations?: string[];
  approaches?: string[];
  languages?: string[];
  sessionFormats?: SessionFormat[];
  gender?: Gender;
  yearsExperience?: number;
  lowestPriceMinor?: number;
  currency?: string;
  factors?: Record<string, { weight: number; score: number }>;
  reasons?: string[];
}

export interface MatchRun {
  runId: Uuid;
  algorithmVersion: string;
  createdAt: Iso;
  recommendations: Recommendation[];
  disclaimer: string;
}

/* --- care --------------------------------------------------------------- */

export interface Relationship {
  relationshipId: Uuid;
  patientId: Uuid;
  therapistId: Uuid;
  status: 'ACTIVE' | 'ENDED';
  grantedScopes?: SharingScope[];
  startedAt: Iso;
  endedAt?: Iso;
  endReasonCode?: string;
}

export interface MyCare {
  active?: Relationship;
  history?: Relationship[];
  availableScopes: SharingScope[];
  defaultScopes: SharingScope[];
}

/* --- scheduling --------------------------------------------------------- */

export interface Appointment {
  appointmentId: Uuid;
  patientId: Uuid;
  therapistId: Uuid;
  startsAt: Iso;
  endsAt: Iso;
  patientZone?: string;
  format: SessionFormat;
  status: 'REQUESTED' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW' | 'RESCHEDULED';
  seriesId?: Uuid;
  priceMinor?: number;
  currency?: string;
  rescheduleCount?: number;
}

export interface Slot {
  startsAt: Iso;
  endsAt: Iso;
}

/* --- messaging ---------------------------------------------------------- */

export interface Conversation {
  conversationId: Uuid;
  patientId: Uuid;
  therapistId: Uuid;
  status: 'OPEN' | 'READ_ONLY';
  lastMessageAt?: Iso;
  unreadCount?: number;
}

export interface Message {
  messageId: Uuid;
  conversationId: Uuid;
  senderId: Uuid;
  type: 'TEXT' | 'VOICE' | 'ATTACHMENT';
  body?: string;
  attachmentId?: Uuid;
  sentAt: Iso;
  readAt?: Iso;
}

export interface MessagePage {
  messages: Message[];
  nextCursor?: string;
  hasMore: boolean;
}

/* --- wellbeing ---------------------------------------------------------- */

export interface JournalEntry {
  entryId: Uuid;
  patientId: Uuid;
  title?: string;
  body: string;
  mood?: number;
  tags?: string[];
  createdAt: Iso;
  updatedAt?: Iso;
}

export interface CheckIn {
  checkInId: Uuid;
  occurredAt: Iso;
  mood?: number;
  anxiety?: number;
  stress?: number;
  sleepHours?: number;
  energy?: number;
  socialActivity?: number;
  exerciseMinutes?: number;
  note?: string;
}

export interface Goal {
  goalId: Uuid;
  title: string;
  category?: string;
  targetDate?: string;
  status: 'ACTIVE' | 'ACHIEVED' | 'PAUSED' | 'ABANDONED';
  createdAt: Iso;
}

/* --- sessions ----------------------------------------------------------- */

export interface TherapySession {
  sessionId: Uuid;
  appointmentId: Uuid;
  patientId: Uuid;
  therapistId: Uuid;
  mode: SessionFormat;
  status: string;
  scheduledStart: Iso;
  scheduledEnd: Iso;
  startedAt?: Iso;
  endedAt?: Iso;
  durationSeconds?: number;
  /** Maquette only: the waiting room was opened early, for the demonstration. */
  demoOpen?: boolean;
}

/* --- ai ----------------------------------------------------------------- */

export interface CrisisContact {
  name: string;
  contact: string;
  type: string;
  hours?: string;
  verified: boolean;
}

export interface Citation {
  sourceId: Uuid;
  sourceType: string;
  title?: string;
  createdAt: Iso;
}

export interface AiAnswer {
  answer?: string;
  citations: Citation[];
  blocked: boolean;
  resources: CrisisContact[];
  disclaimer: string;
}

export interface AiSettings {
  smartJournal: boolean;
  personalRag: boolean;
}

export interface Insight {
  entryId: Uuid;
  status: 'PENDING' | 'READY' | 'FAILED';
  emotions: { emotion: string; intensity: number }[];
  themes: string[];
  reflectionPrompts: string[];
  failureCode?: string;
  createdAt: Iso;
  disclaimer: string;
}

export interface Dashboard {
  weeks: {
    weekStart: string;
    entriesAnalysed: number;
    emotions: { emotion: string; occurrences: number; averageIntensity: number }[];
    themes: { theme: string; occurrences: number }[];
  }[];
  recurringThemes: { theme: string; occurrences: number; weeks: number }[];
  disclaimer: string;
}

/* --- content ------------------------------------------------------------ */

export interface ContentItem {
  itemId: Uuid;
  type: string;
  title: string;
  summary?: string;
  body?: string;
  url?: string;
  language: string;
  topics?: string[];
  durationMinutes?: number;
  status?: string;
  unlocked?: boolean;
  requiresFeature?: string;
  publishedAt?: Iso;
}
