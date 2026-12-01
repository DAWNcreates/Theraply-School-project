import { Routes } from '@angular/router';

/** The therapist app. */
export const therapistRoutes: Routes = [
  { path: '', loadComponent: () => import('./workspace').then((m) => m.Workspace), title: 'Workspace · Theraply' },
  { path: 'patients', loadComponent: () => import('./patients').then((m) => m.TherapistPatients), title: 'Patients · Theraply' },
  { path: 'patients/:patientId', loadComponent: () => import('./patient-detail').then((m) => m.PatientDetail), title: 'Patient · Theraply' },
  { path: 'schedule', loadComponent: () => import('./schedule').then((m) => m.Schedule), title: 'Schedule · Theraply' },
  { path: 'messages', loadComponent: () => import('../shared/conversation').then((m) => m.ConversationPage), title: 'Messages · Theraply' },
  { path: 'sessions', loadComponent: () => import('./sessions').then((m) => m.Sessions), title: 'Sessions · Theraply' },
  { path: 'notes', loadComponent: () => import('./notes').then((m) => m.Notes), title: 'Private notes · Theraply' },
  { path: 'worksheets', loadComponent: () => import('./worksheets').then((m) => m.TherapistWorksheets), title: 'Worksheets · Theraply' },
  { path: 'availability', loadComponent: () => import('./availability').then((m) => m.Availability), title: 'Availability · Theraply' },
  { path: 'profile', loadComponent: () => import('./profile').then((m) => m.TherapistProfilePage), title: 'Profile · Theraply' },
  { path: 'reviews', loadComponent: () => import('./reviews').then((m) => m.Reviews), title: 'Reviews · Theraply' },
];
