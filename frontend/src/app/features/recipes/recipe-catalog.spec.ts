import { emptyDashboard } from '../dashboard/dashboard.fixture';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appConfig } from '../../app.config';
import { AuthService } from '../../core/auth/auth.service';
import { RecipeCatalog } from './recipe-catalog';

const url = '/app/recipes';
const api = '/api/recipes';
let http: HttpTestingController;
let harness: RouterTestingHarness;
let auth: AuthService;
beforeEach(async () => {
  TestBed.configureTestingModule({providers:[...appConfig.providers,provideHttpClientTesting()]});
  http = TestBed.inject(HttpTestingController);
  auth = TestBed.inject(AuthService);
  const restoring = auth.restore();
  http.expectOne('/api/auth/me').flush({id:1,fullName:'A',email:'a'}, {headers:{'X-CSRF-Token':'abc'}});
  await restoring;
  harness = await RouterTestingHarness.create();
});
afterEach(() => http.verify());

it('loads once, sanitizes errors and retries into a single empty action', async () => {
  const page = await harness.navigateByUrl(url, RecipeCatalog);
  const root = harness.routeNativeElement!;
  expect(root.querySelector('[data-kind=loading]')).toBeTruthy();
  http.expectOne(api).flush({error:'private'}, {status:500,statusText:'Error'});
  harness.detectChanges();
  expect(root.querySelector('[role=alert]')).toBeTruthy();
  expect(root.textContent).not.toContain('private');
  root.querySelector('button')!.click();
  page.retry();
  harness.detectChanges();
  http.expectOne(api).flush([]);
  harness.detectChanges();
  expect(root.querySelector('[data-kind=empty]')).toBeTruthy();
  expect(root.querySelectorAll('a[href="/app/recipes/new"]')).toHaveLength(1);
});

it('preserves confirmed success on missing results without inventing a card', async () => {
  await TestBed.inject(Router).navigateByUrl(url,{info:{createdRecipeId:42}});
  harness.detectChanges();
  http.expectOne(api).flush([]);
  harness.detectChanges();
  const root = harness.routeNativeElement!;
  expect(root.querySelector('[data-kind=success]')).toBeTruthy();
  expect(root.querySelector('[role=alert]')).toBeTruthy();
  expect(root.querySelector('article')).toBeNull();
});

it('preserves order without fetching per-card details or photos for missing images', async () => {
  await harness.navigateByUrl(url);
  http.expectOne(api).flush([9,3].map(id => ({id,category:{name:'א'},name:String(id),isFavorite: false, hasImage:false})));
  harness.detectChanges();
  http.expectOne('/api/categories').flush([]);
  const root = harness.routeNativeElement!;
  expect(Array.from(root.querySelectorAll('h2'),h => h.textContent)).toEqual(['9','3']);
  auth.expire('abc');
  harness.detectChanges();
  expect(root.textContent?.trim()).toBe('');
});

it('cancels the pending list when the session changes', async () => {
  await harness.navigateByUrl(url);
  const request = http.expectOne(api);
  auth.expire('abc');
  harness.detectChanges();
  expect(request.cancelled).toBe(true);
});
it('discards late failures after expiry', async () => {
  const page = await harness.navigateByUrl(url, RecipeCatalog);
  auth.expire('abc');
  http.expectOne(api).error(new ProgressEvent('error'));
  expect(page.state()).not.toBe('error');
});
it('expires through the existing interceptor on 401', async () => {
  await harness.navigateByUrl(url);
  http.expectOne(api).flush({}, {status:401,statusText:'Expired'});
  await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/login'));
  expect(auth.user()).toBeNull();
});

it('drops late data on session loss', async () => {
  const page = await harness.navigateByUrl(url, RecipeCatalog);
  auth.expire('abc');
  http.expectOne(api).flush([{id:5,name:'private'}]);
  expect(page.recipes()).toEqual([]);
  harness.detectChanges();
  expect(harness.routeNativeElement?.textContent).not.toContain('private');
});

it('cancels the pending collection on navigation', async () => {
  await harness.navigateByUrl(url);
  const list = http.expectOne(api);
  await harness.navigateByUrl('/app');
  http.expectOne('/api/dashboard').flush(emptyDashboard);
  expect(list.cancelled).toBe(true);
});

it('does not start queued images after expiry or retain visible cards', async () => {
  await harness.navigateByUrl(url);
  http.expectOne(api).flush(Array.from({length:8},(_,i) => ({id:i+1,category:{name:'א'},isFavorite: false, hasImage:true})));
  harness.detectChanges();
  const categories = http.expectOne('/api/categories');
  const pending = http.match(req => req.url.endsWith('/image'));
  expect(pending).toHaveLength(4);
  auth.expire('abc');
  pending[0].flush(new Blob());
  await Promise.resolve();
  harness.detectChanges();
  expect(categories.cancelled).toBe(true);
  expect(pending.every(req => req.cancelled)).toBe(true);
  expect(harness.routeNativeElement?.querySelector('article')).toBeNull();
});

const categoryUrl = '/api/categories';
const summary = { id: 7, name: 'לחם', category: { id: 3, name: 'מאפים' }, isFavorite: false, hasImage: false };

async function catalog(photo = false) {
  const page = await harness.navigateByUrl(url, RecipeCatalog);
  http.expectOne(api).flush([{ ...summary, hasImage: photo }]);
  harness.detectChanges();
  return page;
}

it('debounces only search and sends the latest literal term once', async () => {
  const page = await catalog();
  http.expectOne(categoryUrl).flush([]);
  vi.useFakeTimers();
  try {
    const q = page.filters.controls.q;
    q.setValue('ק');
    harness.detectChanges();
    vi.advanceTimersByTime(200);
    q.setValue('  קמח%_+&  ');
    harness.detectChanges();
    vi.advanceTimersByTime(299);
    http.expectNone(r => r.url === api);
    vi.advanceTimersByTime(1);
    const request = http.expectOne(r => r.url === api);
    expect(request.request.params.get('q')).toBe('קמח%_+&');
    expect(request.request.withCredentials).toBe(true);
    request.flush([summary]);
    q.setValue('קמח%_+&');
    harness.detectChanges();
    vi.advanceTimersByTime(300);
  } finally {
    vi.useRealTimers();
  }
});

it('applies other controls immediately, cancels stale work and resets to the plain catalog', async () => {
  const page = await catalog(true);
  http.expectOne(categoryUrl).flush([summary.category]);
  const image = http.expectOne(api + '/7/image');
  page.filters.controls.q.setValue('קמח');
  harness.detectChanges();
  expect(image.cancelled).toBe(true);
  page.filters.patchValue({ categoryId: '3', maxPreparationTime: '15', foodType: 'Dairy' });
  harness.detectChanges();
  const first = http.expectOne(r => r.url === api);
  page.filters.controls.sort.setValue('time');
  harness.detectChanges();
  expect(first.cancelled).toBe(true);
  const latest = http.expectOne(r => r.url === api);
  expect(Object.fromEntries(latest.request.params.keys().map(k => [k, latest.request.params.get(k)])))
    .toEqual({ q: 'קמח', categoryId: '3', maxPreparationTime: '15', foodType: 'Dairy', sort: 'time' });
  latest.flush([]);
  harness.detectChanges();
  const root = harness.routeNativeElement!;
  expect(root.textContent).toContain('לא נמצאו מתכונים');
  expect(root.textContent).not.toContain('מתחיל כאן');
  expect(root.querySelector('.summary [role=status]')?.textContent).toContain('0');
  root.querySelector<HTMLButtonElement>('.summary button')!.click();
  harness.detectChanges();
  http.expectOne(api).flush([summary]);
  harness.detectChanges();
  expect(root.querySelector('article')).toBeTruthy();
  expect(page.filters.controls.sort.value).toBe('recent');
});

it('validates minutes and retries categories independently of filtered results', async () => {
  const page = await catalog();
  http.expectOne(categoryUrl).flush({}, { status: 503, statusText: 'Unavailable' });
  harness.detectChanges();
  expect(page.categoryError()).toBe(true);
  expect(page.recipes()).toHaveLength(1);
  page.retryCategories();
  harness.detectChanges();
  http.expectOne(categoryUrl).flush([summary.category]);
  page.filters.controls.maxPreparationTime.setValue('0');
  harness.detectChanges();
  expect(harness.routeNativeElement!.querySelector('#time-error')).toBeTruthy();
  page.filters.controls.maxPreparationTime.setValue('25');
  harness.detectChanges();
  const filtered = api + '?maxPreparationTime=25';
  http.expectOne(filtered).flush({}, { status: 500, statusText: 'Failed' });
  page.retry();
  harness.detectChanges();
  http.expectOne(filtered).flush([summary]);
  expect(page.recipes()).toEqual([summary]);
});

it('ignores late list results before cleanup and discards filters on re-entry', async () => {
  const page = await catalog();
  http.expectOne(categoryUrl).flush([]);
  page.filters.controls.sort.setValue('alphabetical');
  harness.detectChanges();
  const old = http.expectOne(api + '?sort=alphabetical');
  page.filters.controls.foodType.setValue('Meat');
  old.flush([{ ...summary, id: 999 }]);
  expect(page.recipes()).toEqual([summary]);
  harness.detectChanges();
  expect(page.recipes()).toEqual([]);
  const pending = http.expectOne(r => r.url === api);
  await harness.navigateByUrl('/app');
  http.expectOne('/api/dashboard').flush(emptyDashboard);
  expect(pending.cancelled).toBe(true);
  await harness.navigateByUrl(url);
  http.expectOne(api).flush([]);
});

it('does not send a pending search after session loss', async () => {
  const page = await catalog();
  http.expectOne(categoryUrl).flush([summary.category]);
  page.filters.controls.q.setValue('לחם');
  harness.detectChanges();
  auth.expire('abc');
  harness.detectChanges();
  await new Promise(resolve => setTimeout(resolve, 330));
  expect(page.categories()).toEqual([]);
  expect(page.recipes()).toEqual([]);
});

it('keeps an existing photo request alive when sorting the same cards', async () => {
  const page = await catalog(true);
  http.expectOne(categoryUrl).flush([]);
  const image = http.expectOne(api + '/7/image');
  const card = harness.routeNativeElement!.querySelector('article');
  page.filters.controls.sort.setValue('time');
  harness.detectChanges();
  http.expectOne(api + '?sort=time').flush([{ ...summary, hasImage: true }]);
  harness.detectChanges();
  expect(harness.routeNativeElement!.querySelector('article')).toBe(card);
  expect(image.cancelled).toBe(false);
  image.flush(new Blob());
});

const favorites = '/app/favorites';
const favoriteList = api + '?favoritesOnly=true';
const heart = () => harness.routeNativeElement!.querySelector<HTMLButtonElement>('app-favorite-button button')!;
const patchHeart = () => http.expectOne({ method: 'PATCH', url: api + '/7/favorite' });

it('uses the same catalog for an empty favorites collection and keeps its reset scoped', async () => {
  const page = await harness.navigateByUrl(favorites, RecipeCatalog);
  http.expectOne(favoriteList).flush([]);
  harness.detectChanges();
  const root = harness.routeNativeElement!;
  expect(root.querySelector('h1')?.textContent).toBe('המועדפים שלי');
  expect(root.textContent).toContain('עדיין אין מתכונים במועדפים');
  expect(root.querySelector('a[href="/app/recipes"]')).toBeTruthy();
  expect(page.favoritesOnly).toBe(true);
});

it('waits for confirmation, sends one authenticated PATCH and retains the ordinary catalog card', async () => {
  const page = await catalog();
  http.expectOne(categoryUrl).flush([]);
  expect(heart().getAttribute('aria-label')).toContain(summary.name);
  heart().click();
  heart().click();
  harness.detectChanges();
  expect(heart().getAttribute('aria-pressed')).toBe('false');
  expect(heart().getAttribute('aria-disabled')).toBe('true');
  const patch = patchHeart();
  expect(patch.request.body).toEqual({ isFavorite: true });
  expect(patch.request.withCredentials).toBe(true);
  expect(patch.request.headers.get('X-CSRF-Token')).toBe('abc');
  patch.flush({ id: 7, isFavorite: true });
  await vi.waitFor(() => expect(page.recipes()[0].isFavorite).toBe(true));
  harness.detectChanges();
  expect(heart().getAttribute('aria-pressed')).toBe('true');
});

it('removes the last filtered favorite, then clears filters without leaving favorites', async () => {
  const page = await harness.navigateByUrl(favorites, RecipeCatalog);
  const saved = { ...summary, isFavorite: true };
  http.expectOne(favoriteList).flush([saved]);
  harness.detectChanges();
  http.expectOne(categoryUrl).flush([summary.category]);
  page.filters.patchValue({ foodType: 'Dairy', sort: 'time' });
  harness.detectChanges();
  http.expectOne(api + '?foodType=Dairy&sort=time&favoritesOnly=true').flush([saved]);
  harness.detectChanges();
  heart().click();
  const patch = patchHeart();
  expect(patch.request.body).toEqual({ isFavorite: false });
  expect(page.recipes()).toHaveLength(1);
  patch.flush({ id: 7, isFavorite: false });
  await vi.waitFor(() => expect(page.recipes()).toEqual([]));
  harness.detectChanges();
  expect(harness.routeNativeElement!.textContent).toContain('לא נמצאו מתכונים');
  expect(page.filters.controls.foodType.value).toBe('Dairy');
  page.filters.reset();
  harness.detectChanges();
  http.expectOne(favoriteList).flush([]);
  harness.detectChanges();
  expect(harness.routeNativeElement!.textContent).toContain('עדיין אין מתכונים במועדפים');
});

it('waits for a pending write on navigation and reads the favorites collection once', async () => {
  await catalog();
  http.expectOne(categoryUrl).flush([]);
  heart().click();
  const patch = patchHeart();
  await harness.navigateByUrl(favorites, RecipeCatalog);
  http.expectNone(favoriteList);
  patch.flush({ id: 7, isFavorite: true });
  await vi.waitFor(() => http.expectOne(favoriteList).flush([{ ...summary, isFavorite: true }]));
  harness.detectChanges();
  http.expectOne(categoryUrl).flush([]);
  expect(heart().getAttribute('aria-pressed')).toBe('true');
});

it('ignores an expired session response and clears private favorite data', async () => {
  const page = await catalog();
  http.expectOne(categoryUrl).flush([]);
  heart().click();
  const patch = patchHeart();
  auth.expire('abc');
  harness.detectChanges();
  patch.flush({ id: 7, isFavorite: true });
  await harness.fixture.whenStable();
  expect(page.recipes()).toEqual([]);
  expect(harness.routeNativeElement!.textContent?.trim()).toBe('');
});

it('filters by category radio and keeps collapsed filters visible until reset', async () => {
  const page = await catalog();
  http.expectOne(categoryUrl).flush([summary.category]);
  harness.detectChanges();
  const root = harness.routeNativeElement!;
  const radios = root.querySelectorAll<HTMLInputElement>('[type=radio]');
  expect(radios[0].checked).toBe(true);
  radios[1].click();
  harness.detectChanges();
  http.expectOne(api + '?categoryId=3').flush([summary]);
  page.filters.patchValue({ maxPreparationTime: '25', foodType: 'Dairy' });
  harness.detectChanges();
  http.expectOne(r => r.url === api && r.params.get('categoryId') === '3').flush([]);
  harness.detectChanges();
  expect(root.querySelector('details')?.open).toBe(false);
  expect(root.querySelector('summary')?.textContent).toContain('חלבי · עד 25 דקות');
  root.querySelector<HTMLButtonElement>('.summary button')!.click();
  harness.detectChanges();
  http.expectOne(api).flush([summary]);
  expect(radios[0].checked).toBe(true);
  expect(root.querySelector('summary strong')).toBeNull();
});
