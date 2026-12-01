import { Routes } from '@angular/router';
import { hasRole, signedIn } from './core/auth';

/**
 * Three areas, one shell.
 *
 * <p>Each area is guarded by role rather than merely hidden from the navigation: the backend
 * enforces authorization on every call, and the routes agree with it so nobody lands on a page
 * that can only fail.
 *
 * <p>Everything is lazily loaded, so a patient never downloads the admin console.
 */
export const routes: Routes = [
  {
    path: 'sign-in',
    loadComponent: () => import('./features/auth/sign-in').then((m) => m.SignIn),
    title: 'Sign in · Theraply',
  },
  {
    path: 'create-account',
    loadComponent: () => import('./features/auth/create-account').then((m) => m.CreateAccount),
    title: 'Create account · Theraply',
  },
  {
    // Reachable by anyone, signed in or not. That is the point of it.
    path: 'help',
    loadComponent: () => import('./features/shared/help').then((m) => m.Help),
    title: 'Get help now · Theraply',
  },

  {
    path: '',
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    canActivate: [signedIn],
    children: [
      {
        path: 'notifications',
        loadComponent: () =>
          import('./features/shared/notifications').then((m) => m.NotificationsPage),
        title: 'Notifications · Theraply',
      },
      {
        path: 'account',
        loadComponent: () => import('./features/shared/account').then((m) => m.Account),
        title: 'Account · Theraply',
      },
      {
        path: 'app',
        canActivate: [hasRole('PATIENT')],
        loadChildren: () => import('./features/patient/routes').then((m) => m.patientRoutes),
      },
      {
        path: 'therapist',
        canActivate: [hasRole('THERAPIST')],
        loadChildren: () => import('./features/therapist/routes').then((m) => m.therapistRoutes),
      },
      {
        path: 'admin',
        canActivate: [hasRole('ADMIN')],
        loadChildren: () => import('./features/admin/routes').then((m) => m.adminRoutes),
      },
      { path: '', pathMatch: 'full', redirectTo: 'app' },
    ],
  },

  { path: '**', redirectTo: '' },
];
