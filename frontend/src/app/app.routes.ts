import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./features/landing/welcome').then(m => m.Welcome),
  },
  { path: '**', redirectTo: '' },
];
