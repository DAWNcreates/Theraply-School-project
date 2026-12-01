import { Routes } from '@angular/router';
import { hasRole, signedIn } from './core/auth';

/**
 * Deux espaces, un cadre : patient et thérapeute. (L'administration n'est pas dans la maquette.)
 */
export const routes: Routes = [
  { path: 'sign-in', loadComponent: () => import('./features/auth/sign-in').then((m) => m.SignIn), title: 'Connexion · Theraply' },
  { path: 'create-account', loadComponent: () => import('./features/auth/create-account').then((m) => m.CreateAccount), title: 'Créer un compte · Theraply' },
  // Reachable by anyone, signed in or not. That is the point of it.
  { path: 'help', loadComponent: () => import('./features/shared/help').then((m) => m.Help), title: 'Aide immédiate · Theraply' },
  {
    path: '',
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    canActivate: [signedIn],
    children: [
      { path: 'notifications', loadComponent: () => import('./features/shared/notifications').then((m) => m.NotificationsPage), title: 'Notifications · Theraply' },
      { path: 'fondements', loadComponent: () => import('./features/shared/foundations').then((m) => m.Foundations), title: 'Fondements · Theraply' },
      { path: 'account', loadComponent: () => import('./features/shared/account').then((m) => m.Account), title: 'Mon compte · Theraply' },
      { path: 'app', canActivate: [hasRole('PATIENT')], loadChildren: () => import('./features/patient/routes').then((m) => m.patientRoutes) },
      { path: 'therapist', canActivate: [hasRole('THERAPIST')], loadChildren: () => import('./features/therapist/routes').then((m) => m.therapistRoutes) },
      { path: '', pathMatch: 'full', redirectTo: 'app' },
    ],
  },
  { path: '**', redirectTo: '' },
];
