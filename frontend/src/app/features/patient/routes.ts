import { Routes } from '@angular/router';

/** The patient app. Onboarding is a route rather than a modal, so it survives a reload. */
export const patientRoutes: Routes = [
  {
    path: '',
    loadComponent: () => import('./today').then((m) => m.Today),
    title: 'Today · Theraply',
  },
  {
    path: 'onboarding',
    loadComponent: () => import('./onboarding').then((m) => m.Onboarding),
    title: 'Getting started · Theraply',
  },
  {
    path: 'care',
    loadComponent: () => import('./care').then((m) => m.Care),
    title: 'My therapist · Theraply',
  },
  {
    path: 'appointments',
    loadComponent: () => import('./appointments').then((m) => m.Appointments),
    title: 'Appointments · Theraply',
  },
  {
    path: 'messages',
    loadComponent: () => import('../shared/conversation').then((m) => m.ConversationPage),
    title: 'Messages · Theraply',
  },
  {
    path: 'journal',
    loadComponent: () => import('./journal').then((m) => m.Journal),
    title: 'Journal · Theraply',
  },
  {
    path: 'check-in',
    loadComponent: () => import('./check-in').then((m) => m.CheckInPage),
    title: 'Check in · Theraply',
  },
  {
    path: 'goals',
    loadComponent: () => import('./goals').then((m) => m.Goals),
    title: 'Goals · Theraply',
  },
  {
    path: 'worksheets',
    loadComponent: () => import('./worksheets').then((m) => m.PatientWorksheets),
    title: 'Worksheets · Theraply',
  },
  {
    path: 'assistant',
    loadComponent: () => import('./assistant').then((m) => m.Assistant),
    title: 'Reflect · Theraply',
  },
  {
    path: 'insights',
    loadComponent: () => import('./insights').then((m) => m.Insights),
    title: 'Patterns · Theraply',
  },
  {
    path: 'library',
    loadComponent: () => import('../shared/library').then((m) => m.Library),
    title: 'Library · Theraply',
  },
  {
    path: 'billing',
    loadComponent: () => import('./billing').then((m) => m.Billing),
    title: 'Billing · Theraply',
  },
  {
    path: 'safety',
    loadComponent: () => import('../shared/help').then((m) => m.Help),
    title: 'Get help now · Theraply',
  },
];
