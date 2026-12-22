import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appConfig } from '../../app.config';
import { AuthService } from '../../core/auth/auth.service';
import { Dashboard } from './dashboard';
import { emptyDashboard } from './dashboard.fixture';

const url = '/api/dashboard';
const category = { id: 1, name: 'מאפים', isDefault: false };
const item = { id: 7, name: 'לחם', category, isFavorite: false, hasImage: false };
const snapshot = { recipeCount: 8, favoriteCount: 2, shoppingListCount: 3, categories: [category], recentRecipes: [item] };
let http: HttpTestingController;
let harness: RouterTestingHarness;
let page: Dashboard;
let root: HTMLElement;

beforeEach(async () => {
  TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  http = TestBed.inject(HttpTestingController);
  const restoring = TestBed.inject(AuthService).restore();
  http.expectOne('/api/auth/me').flush({ id: 1, fullName: 'A', email: 'a' }, { headers: { 'X-CSRF-Token': 'abc' } });
  await restoring;
  harness = await RouterTestingHarness.create();
  page = await harness.navigateByUrl('/app', Dashboard);
  root = harness.routeNativeElement!;
});
afterEach(() => http.verify());

it('retries a failed snapshot and offers working empty-state shortcuts', () => {
  http.expectOne(url).flush({}, { status: 503, statusText: 'Unavailable' });
  harness.detectChanges();
  root.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
  harness.detectChanges();
  http.expectOne(url).flush(emptyDashboard);
  harness.detectChanges();
  expect(root.querySelector('[data-kind=empty] a')?.getAttribute('href')).toBe('/app/recipes/new');
  expect(root.querySelector('a[href="/app/favorites"]')).toBeTruthy();
  expect(root.querySelectorAll('dd')).toHaveLength(3);
});

it('uses one snapshot and applies only confirmed changes without double counting', async () => {
  http.expectOne(url).flush(snapshot);
  harness.detectChanges();
  expect(root.querySelector('.categories')?.textContent).toContain(category.name);
  root.querySelector<HTMLButtonElement>('app-favorite-button button')!.click();
  expect(page.data()?.favoriteCount).toBe(2);
  http.expectOne('/api/recipes/7/favorite').flush({ id: 7, isFavorite: true });
  await vi.waitFor(() => expect(page.data()?.favoriteCount).toBe(3));
  page.favoriteChanged(7, true);
  expect(page.data()?.favoriteCount).toBe(3);
  page.favoriteChanged(7, false);
  expect(page.data()?.favoriteCount).toBe(2);
});

it('refreshes totals and recent cards when an owned recipe disappears', async () => {
  http.expectOne(url).flush(snapshot);
  harness.detectChanges();
  root.querySelector<HTMLButtonElement>('app-favorite-button button')!.click();
  http.expectOne('/api/recipes/7/favorite').flush({}, { status: 404, statusText: 'Missing' });
  await vi.waitFor(() => { harness.detectChanges(); expect(page.data()).toBeNull(); });
  http.expectOne(url).flush({ ...snapshot, recipeCount: 7, recentRecipes: [{ ...item, id: 9 }] });
  expect(page.data()?.recipeCount).toBe(7);
  expect(page.data()?.recentRecipes[0].id).toBe(9);
});

it('cancels pending reads on session loss and hides private data', () => {
  const read = http.expectOne(url);
  page.auth.expire('abc');
  harness.detectChanges();
  expect(read.cancelled).toBe(true);
  expect(root.querySelector('h1')).toBeNull();
});
