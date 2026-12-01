import { Routes } from '@angular/router';

/** The administration console. */
export const adminRoutes: Routes = [
  { path: '', loadComponent: () => import('./overview').then((m) => m.AdminOverview), title: 'Overview · Theraply' },
  { path: 'verification', loadComponent: () => import('./verification').then((m) => m.Verification), title: 'Verification · Theraply' },
  { path: 'safety', loadComponent: () => import('./safety').then((m) => m.SafetyQueue), title: 'Safety queue · Theraply' },
  { path: 'moderation', loadComponent: () => import('./moderation').then((m) => m.Moderation), title: 'Moderation · Theraply' },
  { path: 'users', loadComponent: () => import('./users').then((m) => m.AdminUsers), title: 'Users · Theraply' },
  { path: 'content', loadComponent: () => import('./content').then((m) => m.AdminContent), title: 'Library · Theraply' },
  { path: 'resources', loadComponent: () => import('./resources').then((m) => m.AdminResources), title: 'Crisis resources · Theraply' },
  { path: 'ai', loadComponent: () => import('./ai').then((m) => m.AdminAi), title: 'AI index · Theraply' },
  { path: 'analytics', loadComponent: () => import('./analytics').then((m) => m.Analytics), title: 'Analytics · Theraply' },
];
