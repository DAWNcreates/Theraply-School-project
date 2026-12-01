import { Routes } from '@angular/router';

/** The patient app. Onboarding is a route rather than a modal, so it survives a reload. */
export const patientRoutes: Routes = [
  { path: '', loadComponent: () => import('./today').then((m) => m.Today), title: 'Aujourd’hui · Theraply' },
  { path: 'onboarding', loadComponent: () => import('./onboarding').then((m) => m.Onboarding), title: 'Premiers pas · Theraply' },
  { path: 'care', loadComponent: () => import('./care').then((m) => m.Care), title: 'Mon thérapeute · Theraply' },
  { path: 'appointments', loadComponent: () => import('./appointments').then((m) => m.Appointments), title: 'Rendez-vous · Theraply' },
  { path: 'session/:appointmentId', loadComponent: () => import('./session-room').then((m) => m.SessionRoom), title: 'Séance · Theraply' },
  { path: 'messages', loadComponent: () => import('../shared/conversation').then((m) => m.ConversationPage), title: 'Messages · Theraply' },
  { path: 'journal', loadComponent: () => import('./journal').then((m) => m.Journal), title: 'Journal · Theraply' },
  { path: 'check-in', loadComponent: () => import('./check-in').then((m) => m.CheckInPage), title: 'Comment je vais · Theraply' },
  { path: 'goals', loadComponent: () => import('./goals').then((m) => m.Goals), title: 'Objectifs · Theraply' },
  { path: 'worksheets', loadComponent: () => import('./worksheets').then((m) => m.PatientWorksheets), title: 'Fiches · Theraply' },
  { path: 'assistant', loadComponent: () => import('./assistant').then((m) => m.Assistant), title: 'Assistant · Theraply' },
  { path: 'insights', loadComponent: () => import('./insights').then((m) => m.Insights), title: 'Tendances · Theraply' },
  { path: 'library', loadComponent: () => import('../shared/library').then((m) => m.Library), title: 'Bibliothèque · Theraply' },
  { path: 'billing', loadComponent: () => import('./billing').then((m) => m.Billing), title: 'Abonnement · Theraply' },
  { path: 'safety', loadComponent: () => import('../shared/help').then((m) => m.Help), title: 'Aide immédiate · Theraply' },
];
