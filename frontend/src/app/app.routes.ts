import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';

import { leaveEditor } from './core/unsaved-changes';

const shopping = () => import('./features/shopping-lists/list-editor').then(m => m.ListEditor);
const catalog = () => import('./features/recipes/recipe-catalog').then(m => m.RecipeCatalog);
const recipe = () => import('./features/recipes/recipe-form').then(m => m.RecipeForm);
const form = () => import('./features/auth/auth-form').then(m => m.AuthForm);

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./features/landing/welcome').then(m => m.Welcome),
  },
  {
    path: 'app/shopping-lists', canActivate: [authGuard],
    loadComponent: () => import('./features/shopping-lists/saved-lists').then(m => m.SavedLists),
  },
  { path: 'app/shopping-lists/new', canActivate: [authGuard], canDeactivate: [leaveEditor], loadComponent: shopping },
  { path: 'app/shopping-lists/:id', canActivate: [authGuard], canDeactivate: [leaveEditor], loadComponent: shopping },
  { path: 'app/recipes', canActivate: [authGuard], loadComponent: catalog },
  { path: 'app/favorites', canActivate: [authGuard], loadComponent: catalog, data: { favoritesOnly: true } },
  { path: 'app/recipes/new', loadComponent: recipe, canActivate: [authGuard], canDeactivate: [leaveEditor] },
  { path: 'app/recipes/:id/edit', loadComponent: recipe, canActivate: [authGuard], canDeactivate: [leaveEditor] },
  {
    path: 'app/recipes/:id', canActivate: [authGuard],
    loadComponent: () => import('./features/recipes/recipe-details').then(m => m.RecipeDetails),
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
    loadComponent: () => import('./features/dashboard/dashboard').then(m => m.Dashboard),
  },
  { path: '**', redirectTo: '' },
];
