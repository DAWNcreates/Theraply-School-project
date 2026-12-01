export interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: string;
  /** Items in the same group sit together under one quiet heading. */
  readonly group?: string;
  /** Words people may type in the command palette to find this page. */
  readonly keywords?: string;
}

/** What each audience sees, in the order it matters to them — in French, grouped by intent. */
export const NAV: Record<string, NavItem[]> = {
  PATIENT: [
    { path: '/app', label: 'Aujourd’hui', icon: 'House', keywords: 'accueil tableau de bord' },
    { path: '/app/care', label: 'Mon thérapeute', icon: 'HeartHandshake', group: 'Mon suivi', keywords: 'psychologue choisir matching changer' },
    { path: '/app/appointments', label: 'Rendez-vous', icon: 'CalendarDays', group: 'Mon suivi', keywords: 'réserver séance agenda créneau' },
    { path: '/app/messages', label: 'Messages', icon: 'MessageCircle', group: 'Mon suivi', keywords: 'écrire conversation' },
    { path: '/app/check-in', label: 'Comment je vais', icon: 'Activity', group: 'Bien-être', keywords: 'humeur bilan respirer respiration anxiété sommeil' },
    { path: '/app/journal', label: 'Journal', icon: 'NotebookPen', group: 'Bien-être', keywords: 'écrire entrée' },
    { path: '/app/goals', label: 'Objectifs', icon: 'Target', group: 'Bien-être', keywords: 'habitudes progrès' },
    { path: '/app/worksheets', label: 'Fiches', icon: 'ClipboardList', group: 'Bien-être', keywords: 'exercice devoir tcc' },
    { path: '/app/assistant', label: 'Assistant', icon: 'Sparkles', group: 'Réfléchir', keywords: 'ia question intelligence' },
    { path: '/app/insights', label: 'Tendances', icon: 'ChartLine', group: 'Réfléchir', keywords: 'émotions thèmes analyse' },
    { path: '/app/library', label: 'Bibliothèque', icon: 'BookOpen', group: 'Ressources', keywords: 'articles exercices méditation' },
    { path: '/app/billing', label: 'Abonnement', icon: 'CreditCard', group: 'Ressources', keywords: 'paiement facture' },
  ],
  THERAPIST: [
    { path: '/therapist', label: 'Tableau de bord', icon: 'LayoutGrid', keywords: 'accueil journée' },
    { path: '/therapist/patients', label: 'Patients', icon: 'Users', group: 'Suivi', keywords: 'dossier' },
    { path: '/therapist/schedule', label: 'Agenda', icon: 'CalendarDays', group: 'Suivi', keywords: 'rendez-vous demandes' },
    { path: '/therapist/sessions', label: 'Séances', icon: 'Video', group: 'Suivi', keywords: 'visio rejoindre clôture' },
    { path: '/therapist/messages', label: 'Messages', icon: 'MessageCircle', group: 'Suivi', keywords: 'écrire conversation' },
    { path: '/therapist/notes', label: 'Notes privées', icon: 'Lock', group: 'Clinique', keywords: 'confidentiel' },
    { path: '/therapist/worksheets', label: 'Fiches', icon: 'ClipboardList', group: 'Clinique', keywords: 'exercices assigner' },
    { path: '/therapist/availability', label: 'Disponibilités', icon: 'Clock', group: 'Cabinet', keywords: 'créneaux horaires' },
    { path: '/therapist/profile', label: 'Profil', icon: 'IdCard', group: 'Cabinet', keywords: 'présentation diplôme' },
    { path: '/therapist/reviews', label: 'Avis', icon: 'Star', group: 'Cabinet', keywords: 'notes patients' },
  ],
};
