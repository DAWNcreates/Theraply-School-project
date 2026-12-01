import { Routes } from '@angular/router';

/** The therapist app. */
export const therapistRoutes: Routes = [
  { path: '', loadComponent: () => import('./workspace').then((m) => m.Workspace), title: 'Tableau de bord · Theraply' },
  { path: 'patients', loadComponent: () => import('./patients').then((m) => m.TherapistPatients), title: 'Patients · Theraply' },
  { path: 'patients/:patientId', loadComponent: () => import('./patient-detail').then((m) => m.PatientDetail), title: 'Dossier patient · Theraply' },
  { path: 'schedule', loadComponent: () => import('./schedule').then((m) => m.Schedule), title: 'Agenda · Theraply' },
  { path: 'messages', loadComponent: () => import('../shared/conversation').then((m) => m.ConversationPage), title: 'Messages · Theraply' },
  { path: 'sessions', loadComponent: () => import('./sessions').then((m) => m.Sessions), title: 'Séances · Theraply' },
  { path: 'notes', loadComponent: () => import('./notes').then((m) => m.Notes), title: 'Notes privées · Theraply' },
  { path: 'worksheets', loadComponent: () => import('./worksheets').then((m) => m.TherapistWorksheets), title: 'Fiches · Theraply' },
  { path: 'availability', loadComponent: () => import('./availability').then((m) => m.Availability), title: 'Disponibilités · Theraply' },
  { path: 'profile', loadComponent: () => import('./profile').then((m) => m.TherapistProfilePage), title: 'Profil · Theraply' },
  { path: 'reviews', loadComponent: () => import('./reviews').then((m) => m.Reviews), title: 'Avis · Theraply' },
];
