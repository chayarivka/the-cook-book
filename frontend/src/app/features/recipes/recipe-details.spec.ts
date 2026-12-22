import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appConfig } from '../../app.config';
import { AuthService } from '../../core/auth/auth.service';
import { RecipeDetails } from './recipe-details';
import { Detail } from './recipes.service';

const path = '/app/recipes/5';
const url = '/api/recipes/5';
const item: Detail = {
  id: 5, createdAt: '2026-01-01', updatedAt: '2026-01-01', name: '<img>', category: { id: 1, name: 'מאפים' },
  description: 'לחם ביתי', servings: 1, preparationTime: 20, difficulty: 'Easy', foodType: 'Pareve',
  isFavorite: false, hasImage: false, steps: [{ instruction: 'ללוש' }, { instruction: 'לאפות' }],
  ingredients: [{ name: 'קמח', quantity: '2.125', unit: 'Cup' }, { name: 'מלח', quantity: null, unit: 'ToTaste' },
    { name: 'מים', quantity: null, unit: 'AsNeeded' }],
};
let http: HttpTestingController;
let auth: AuthService;
let harness: RouterTestingHarness;
let page: RecipeDetails;
const root = () => harness.routeNativeElement!;
beforeEach(async () => {
  TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  http = TestBed.inject(HttpTestingController);
  auth = TestBed.inject(AuthService);
  const restoring = auth.restore();
  http.expectOne('/api/auth/me').flush({ id: 1, fullName: 'A', email: 'a' }, { headers: { 'X-CSRF-Token': 'abc' } });
  await restoring;
  harness = await RouterTestingHarness.create();
});
afterEach(() => { vi.restoreAllMocks(); http.verify(); });

async function open(photo = false) {
  page = await harness.navigateByUrl(path, RecipeDetails);
  http.expectOne({ method: 'GET', url }).flush({ ...item, hasImage: photo });
  harness.detectChanges();
}

async function choose(confirm: boolean) {
  page.confirm();
  page.confirm();
  harness.detectChanges();
  http.expectNone({ method: 'DELETE', url });
  const buttons = document.querySelectorAll<HTMLButtonElement>('[role=dialog] button');
  expect(buttons).toHaveLength(2);
  expect(document.querySelector('[role=dialog]')?.textContent).toContain(item.name);
  buttons[confirm ? 1 : 0].click();
  await vi.waitFor(() => expect(document.querySelector('[role=dialog]')).toBeNull());
}

it('renders text safely with localized ordered lines, steps, edit and catalog links', async () => {
  await open();
  expect(root().querySelector('h1')?.textContent).toBe(item.name);
  expect(root().querySelector('img')).toBeNull();
  expect(root().querySelector('.mark')).toBeTruthy();
  for (const label of ['מאפים', 'מנה אחת', '20 דקות', 'קל', 'פרווה', 'לחם ביתי']) {
    expect(root().textContent).toContain(label);
  }
  expect(Array.from(root().querySelectorAll('ul li'), e => e.textContent.trim().replace(/\s+/g, ' ')))
    .toEqual(['2.125 כוס קמח', 'מלח לפי הטעם', 'מים לפי הצורך']);
  expect(Array.from(root().querySelectorAll('ol li'), e => e.textContent)).toEqual(['ללוש', 'לאפות']);
  expect(root().querySelector('a[href="/app/recipes/5/edit"]')).toBeTruthy();
  expect(root().querySelector('a[href="/app/recipes"]')).toBeTruthy();
});

it.each(['01', '2147483648', 'bad'])('rejects invalid route %s before reading', async key => {
  await harness.navigateByUrl('/app/recipes/' + key, RecipeDetails);
  expect(root().textContent).toContain('אינו זמין');
});

it('cancels stale reads and retries only the current detail', async () => {
  await harness.navigateByUrl(path, RecipeDetails);
  const stale = http.expectOne(url);
  page = await harness.navigateByUrl(path + '1', RecipeDetails);
  expect(stale.cancelled).toBe(true);
  http.expectOne(url + '1').flush({}, { status: 503, statusText: 'Failed' });
  page.retry();
  harness.detectChanges();
  http.expectOne(url + '1').flush({}, { status: 404, statusText: 'Missing' });
  harness.detectChanges();
  expect(root().textContent).toContain('אינו זמין');
});

it('keeps the text on image failure and cancels the photo retry on expiry', async () => {
  await open(true);
  http.expectOne(url + '/image').flush(new Blob(), { status: 404, statusText: 'Missing' });
  harness.detectChanges();
  expect(root().textContent).toContain('התמונה אינה זמינה');
  expect(root().querySelector('article')).toBeTruthy();
  root().querySelector<HTMLButtonElement>('.cover button')!.click();
  harness.detectChanges();
  const photo = http.expectOne(url + '/image');
  auth.expire('abc');
  harness.detectChanges();
  expect(photo.cancelled).toBe(true);
  expect(root().querySelector('article')).toBeNull();
});

it('cancels without a mutation and confirms once with credentials and CSRF', async () => {
  await open();
  await choose(false);
  await choose(true);
  page.confirm();
  const req = http.expectOne({ method: 'DELETE', url });
  expect(req.request.withCredentials).toBe(true);
  expect(req.request.headers.get('X-CSRF-Token')).toBe('abc');
  req.flush(null, { status: 204, statusText: 'No Content' });
  expect(page.recipe()).toBeNull();
  await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/app/recipes'));
  harness.detectChanges();
  http.expectOne('/api/recipes').flush([]);
  harness.detectChanges();
  expect(root().textContent).toContain('נמחק בהצלחה');
});

it('requires a read and new consent after a lost deletion response', async () => {
  await open();
  await choose(true);
  http.expectOne({ method: 'DELETE', url }).error(new ProgressEvent('error'));
  page.confirm();
  expect(page.state()).toBe('uncertain');
  page.retry();
  harness.detectChanges();
  http.expectOne({ method: 'GET', url }).flush(item);
  harness.detectChanges();
  expect(page.state()).toBe('ready');
  expect(document.querySelector('[role=dialog]')).toBeNull();
});

it('closes pending consent on a route change', async () => {
  await open();
  page.confirm();
  harness.detectChanges();
  await harness.navigateByUrl(path + '1', RecipeDetails);
  http.expectOne(url + '1').flush({ ...item, id: 51 });
  await vi.waitFor(() => expect(document.querySelector('[role=dialog]')).toBeNull());
  expect(page.recipe()?.id).toBe(51);
});

it('ignores an old mutation after session expiry', async () => {
  await open();
  await choose(true);
  const req = http.expectOne({ method: 'DELETE', url });
  auth.expire('abc');
  harness.detectChanges();
  expect(req.cancelled).toBe(true);
  expect(page.recipe()).toBeNull();
});

it('keeps deleted content cleared if navigation fails', async () => {
  await open();
  vi.spyOn(TestBed.inject(Router), 'navigate').mockRejectedValue(new Error());
  await choose(true);
  http.expectOne(url).flush(null, { status: 204, statusText: 'No Content' });
  harness.detectChanges();
  expect(root().querySelector('article')).toBeNull();
  expect(root().querySelector('a[href="/app/recipes"]')).toBeTruthy();
});

it('discards consent if the session changes while confirming', async () => {
  await open();
  page.confirm();
  harness.detectChanges();
  auth.expire('abc');
  harness.detectChanges();
  await vi.waitFor(() => expect(document.querySelector('[role=dialog]')).toBeNull());
  expect(page.recipe()).toBeNull();
});

it('clears a recipe already removed elsewhere without claiming a successful deletion', async () => {
  await open();
  await choose(true);
  http.expectOne({ method: 'DELETE', url }).flush({}, { status: 404, statusText: 'Missing' });
  harness.detectChanges();
  expect(root().textContent).toContain('אינו זמין');
  expect(root().querySelector('article')).toBeNull();
  expect(root().querySelector('[data-kind=success]')).toBeNull();
});

it('requires a read even for a successful HTTP status other than 204', async () => {
  await open();
  await choose(true);
  http.expectOne({ method: 'DELETE', url }).flush(null, { status: 202, statusText: 'Accepted' });
  expect(page.state()).toBe('uncertain');
  page.retry();
  harness.detectChanges();
  http.expectOne({ method: 'GET', url }).flush({}, { status: 404, statusText: 'Missing' });
  expect(page.recipe()).toBeNull();
  expect(page.state()).toBe('missing');
});

it('reconciles a lost favorite response and a failed read without replaying the write', async () => {
  await open();
  const heart = root().querySelector<HTMLButtonElement>('app-favorite-button button')!;
  heart.click();
  http.expectOne({ method: 'PATCH', url: url + '/favorite' }).error(new ProgressEvent('error'));
  await vi.waitFor(() => {
    harness.detectChanges();
    expect(heart.textContent).toContain('בדיקת מצב');
  });
  expect(page.recipe()?.isFavorite).toBe(false);
  heart.click();
  http.expectOne({ method: 'GET', url }).flush({}, { status: 503, statusText: 'Unavailable' });
  await vi.waitFor(() => {
    harness.detectChanges();
    expect(heart.getAttribute('aria-busy')).toBe('false');
  });
  heart.click();
  http.expectOne({ method: 'GET', url }).flush({ ...item, isFavorite: true });
  await vi.waitFor(() => expect(page.recipe()?.isFavorite).toBe(true));
  harness.detectChanges();
  expect(heart.getAttribute('aria-pressed')).toBe('true');
  expect(root().querySelector('[role=alert]')).toBeNull();
});

it.each([{ id: 8, isFavorite: true }, { id: 5, isFavorite: false }])('rejects an inconsistent confirmation %j', async body => {
  await open();
  root().querySelector<HTMLButtonElement>('app-favorite-button button')!.click();
  http.expectOne(url + '/favorite').flush(body);
  await vi.waitFor(() => {
    harness.detectChanges();
    expect(root().querySelector('[role=alert]')).toBeTruthy();
  });
  expect(page.recipe()?.isFavorite).toBe(false);
});

it('discards a previous favorite response when the active recipe changes', async () => {
  await open();
  root().querySelector<HTMLButtonElement>('app-favorite-button button')!.click();
  const patch = http.expectOne(url + '/favorite');
  await harness.navigateByUrl(path + '1', RecipeDetails);
  http.expectOne(url + '1').flush({ ...item, id: 51 });
  harness.detectChanges();
  patch.flush({ id: 5, isFavorite: true });
  await harness.fixture.whenStable();
  expect(page.recipe()).toEqual({ ...item, id: 51 });
});

it('clears a missing recipe after a favorite request', async () => {
  await open();
  root().querySelector<HTMLButtonElement>('app-favorite-button button')!.click();
  http.expectOne(url + '/favorite').flush({}, { status: 404, statusText: 'Missing' });
  await vi.waitFor(() => expect(page.state()).toBe('missing'));
  expect(page.recipe()).toBeNull();
});
