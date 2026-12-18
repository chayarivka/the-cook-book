import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';

const form = () => import('./features/auth/auth-form').then(m => m.AuthForm);

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./features/landing/welcome').then(m => m.Welcome),
  },
  { path: 'register', loadComponent: form, data: { registration: true } },
  { path: 'login', loadComponent: form },
  {
    path: 'app/categories',
    canActivate: [authGuard],
    loadComponent: () => import('./features/categories/categories').then(m => m.Categories),
  },
  {
    path: 'app/profile',
    canActivate: [authGuard],
    loadComponent: () => import('./features/profile/profile').then(m => m.Profile),
  },
  {
    path: 'app',
    canActivate: [authGuard],
    loadComponent: () => import('./features/auth/authenticated-home').then(m => m.AuthenticatedHome),
  },
  { path: '**', redirectTo: '' },
];
