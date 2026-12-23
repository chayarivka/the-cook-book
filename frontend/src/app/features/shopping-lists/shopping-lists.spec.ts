import { syncUnit } from '../recipes/recipe-form.model';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appConfig } from '../../app.config';
import { AuthService } from '../../core/auth/auth.service';
import { ListEditor } from './list-editor';
import { SavedLists } from './saved-lists';

const path = '/app/shopping-lists';
const api = '/api/shopping-lists';
const version = '2026-01-01T00:00:00.000Z';
const next = '2026-01-01T00:00:00.001Z';
const flour = { name: 'קמח', quantity: '1.25', unit: 'Cup' } as const;
const salt = { name: 'מלח', quantity: null, unit: 'ToTaste' } as const;
const item = { ...flour, id: 7, isPurchased: false };
const list = { id: 3, name: 'שבת', createdAt: version, updatedAt: version, items: [item] };
let http: HttpTestingController;
let harness: RouterTestingHarness;
let auth: AuthService;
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
afterEach(() => http.verify());

async function saved() {
  const page = await harness.navigateByUrl(path + '/3', ListEditor);
  http.expectOne(api + '/3').flush(list);
  harness.detectChanges();
  return page;
}
async function draft() {
  const page = await harness.navigateByUrl(path + '/new', ListEditor);
  http.expectOne('/api/recipes').flush([]);
  page.start([flour, salt]);
  page.name.setValue(' שבת ');
  harness.detectChanges();
  return page;
}

it('selects unique recipes, validates servings and requests a single preview', async () => {
  const page = await harness.navigateByUrl(path + '/new', ListEditor);
  http.expectOne('/api/recipes').flush([{ id: 9, name: 'לחם', category: { name: 'מאפים' }, servings: 4 }]);
  harness.detectChanges();
  root().querySelector<HTMLInputElement>('.choices input')!.click();
  harness.detectChanges();
  const input = root().querySelector<HTMLInputElement>('.count input')!;
  const submit = root().querySelector<HTMLButtonElement>('app-recipe-selector button')!;
  for (const value of ['0', '2.5', '2']) {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    submit.click();
    if (value !== '2') http.expectNone(api + '/preview');
  }
  const preview = http.expectOne(api + '/preview');
  expect(preview.request.body).toEqual({ recipes: [{ recipeId: 9, servings: 2 }] });
  preview.flush({ items: [flour] });
  expect(page.included()[0].quantity).toBe('1.25');
});

it('restores exclusions, strips IDs and keeps an uncertain creation draft until explicit review', async () => {
  const page = await draft();
  page.exclude(page.rows()[0]);
  expect(page.included()).toHaveLength(1);
  page.exclude(page.rows()[0]);
  page.exclude(page.rows()[1]);
  page.open('quantity', page.rows()[0]);
  page.line.controls.quantity.setValue('2');
  page.saveLine();
  page.saveName();
  page.saveName();
  const req = http.expectOne(api);
  expect(req.request.body).toEqual({ name: list.name, items: [{ ...flour, quantity: '2' }] });
  expect(req.request.headers.get('X-CSRF-Token')).toBe('abc');
  req.error(new ProgressEvent('error'));
  http.expectOne({ method: 'GET', url: api }).flush([list]);
  page.saveName();
  expect(page.recovery()).toBe('review');
  expect(page.included()[0].quantity).toBe('2');
  expect(page.candidates()[0].id).toBe(3);
});

it('keeps edits on conflict and uses the refreshed version only after review', async () => {
  const page = await saved();
  page.open('quantity', item);
  page.line.controls.quantity.setValue('4');
  page.saveLine();
  const patch = http.expectOne(api + '/3/items/7');
  expect(patch.request.body).toEqual({ updatedAt: version, quantity: '4' });
  patch.flush({}, { status: 409, statusText: 'Conflict' });
  http.expectOne(api + '/3').flush({ ...list, updatedAt: next });
  expect(page.line.controls.quantity.value).toBe('4');
  page.saveLine();
  http.expectNone(api + '/3/items/7');
  page.resume();
  page.saveLine();
  const retry = http.expectOne(api + '/3/items/7');
  expect(retry.request.body.updatedAt).toBe(next);
  retry.flush({}, { status: 422, statusText: 'Range' });
  expect(page.error()).toContain('דיוק');
  expect(page.line.controls.quantity.value).toBe('4');
});

it('confirms purchases by read after a lost response and never repeats the patch', async () => {
  const page = await saved();
  const box = root().querySelector<HTMLInputElement>('.paper input')!;
  box.click();
  expect(page.purchased()).toBe(0);
  http.expectOne(api + '/3/items/7').error(new ProgressEvent('error'));
  http.expectOne(api + '/3').flush({ ...list, updatedAt: next, items: [{ ...item, isPurchased: true }] });
  expect(page.purchased()).toBe(1);
  expect(page.recovery()).toBe('review');
});

it('retains manual special units and renames without replacing saved items', async () => {
  const page = await saved();
  page.open('manual');
  page.line.controls.unit.setValue('ToTaste');
  syncUnit(page.line);
  page.line.controls.name.setValue('מלח');
  page.saveLine();
  const add = http.expectOne(api + '/3/items');
  expect(add.request.body).toEqual({ updatedAt: version, item: salt });
  add.flush({ ...list, updatedAt: next });
  page.open('rename');
  page.name.setValue('אחר');
  page.saveName();
  const put = http.expectOne({ method: 'PUT', url: api + '/3' });
  expect(put.request.body).toEqual({ updatedAt: next, name: 'אחר' });
  put.flush({ ...list, name: 'אחר', updatedAt: '2026-01-02T00:00:00.000Z' });
  expect(page.saved()?.name).toBe('אחר');
});

it('protects unsaved drafts on navigation', async () => {
  const page = await draft();
  const nav = harness.navigateByUrl(path);
  await vi.waitFor(() => expect(document.querySelector('#leave-note')).toBeTruthy());
  document.querySelector<HTMLButtonElement>('mat-dialog-container button')!.click();
  await nav;
  expect(page.name.value).toBe(' שבת ');
});

it('cancels pending reads and clears private content on expiry', async () => {
  const page = await saved();
  page.purchase(item, root().querySelector<HTMLInputElement>('.paper input')!);
  const req = http.expectOne(api + '/3/items/7');
  auth.expire('abc');
  harness.detectChanges();
  expect(req.cancelled).toBe(true);
  expect(page.rows()).toEqual([]);
  expect(root().textContent).not.toContain(item.name);
});

it('requires confirmation and reconciles uncertain deletion using a collection read', async () => {
  const page = await harness.navigateByUrl(path, SavedLists);
  http.expectOne(api).flush([list]);
  page.remove(list);
  harness.detectChanges();
  document.querySelectorAll<HTMLButtonElement>('mat-dialog-container button')[1].click();
  const req = await vi.waitFor(() => http.expectOne({ method: 'DELETE', url: api + '/3' }));
  expect(req.request.body).toEqual({ updatedAt: version });
  req.error(new ProgressEvent('error'));
  http.expectOne({ method: 'GET', url: api }).flush([]);
  expect(page.lists()).toEqual([]);
});

it('uses the confirmed append version for subsequent changes and keeps the selected recipes on 422', async () => {
  const page = await saved();
  page.open('recipes');
  harness.detectChanges();
  http.expectOne('/api/recipes').flush([{ id: 2, name: 'לחם', category: { name: 'מאפים' }, servings: 3 }]);
  harness.detectChanges();
  root().querySelector<HTMLInputElement>('.choices input')!.click();
  harness.detectChanges();
  const submit = root().querySelector<HTMLButtonElement>('app-recipe-selector button')!;
  submit.click();
  const request = http.expectOne(api + '/3/recipes');
  expect(request.request.body).toEqual({ updatedAt: version, recipes: [{ recipeId: 2, servings: 3 }] });
  request.flush({}, { status: 422, statusText: 'Range' });
  harness.detectChanges();
  const count = root().querySelector<HTMLInputElement>('.count input')!;
  expect(count.value).toBe('3');
  count.value = '4';
  count.dispatchEvent(new Event('input'));
  submit.click();
  const revised = http.expectOne(api + '/3/recipes');
  expect(revised.request.body.recipes[0].servings).toBe(4);
  revised.flush({ ...list, updatedAt: next });
  harness.detectChanges();
  root().querySelector<HTMLInputElement>('.paper input')!.click();
  const patch = http.expectOne(api + '/3/items/7');
  expect(patch.request.body).toEqual({ updatedAt: next, isPurchased: true });
  patch.flush({ ...list, updatedAt: '2026-01-02T00:00:00.000Z', items: [{ ...item, isPurchased: true }] });
  expect(page.purchased()).toBe(1);
});

it('keeps pending changes when switching directly between saved IDs is cancelled', async () => {
  const page = await saved();
  page.open('rename');
  page.name.setValue('טיוטה');
  page.name.markAsDirty();
  const nav = harness.navigateByUrl(path + '/4');
  await vi.waitFor(() => expect(document.querySelector('#leave-note')).toBeTruthy());
  document.querySelector<HTMLButtonElement>('mat-dialog-container button')!.click();
  await nav;
  expect(page.name.value).toBe('טיוטה');
  expect(page.id()).toBe(3);
});

it.each(['rename', 'quantity-7', 'manual'])('restores focus to the recreated %s action after cancellation', async id => {
  await saved();
  const trigger = () => root().querySelector<HTMLButtonElement>('#open-' + id)!;
  trigger().click();
  harness.detectChanges();
  root().querySelector<HTMLButtonElement>('.panel button.link')!.click();
  harness.detectChanges();
  await vi.waitFor(() => expect(document.activeElement === trigger()).toBe(true));
});

it('associates the rename error with the field and restores keyboard focus on Escape', async () => {
  const page = await saved();
  page.open('rename');
  harness.detectChanges();
  const input = root().querySelector<HTMLInputElement>('#list-name')!;
  page.name.setValue('');
  page.saveName();
  harness.detectChanges();
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(input.getAttribute('aria-describedby')).toBe('list-name-error');
  expect(root().querySelector('#list-name-error')?.textContent).toContain(page.name.getError('message'));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  harness.detectChanges();
  expect(page.name.value).toBe(list.name);
  await vi.waitFor(() => expect(document.activeElement?.id).toBe('open-rename'));
});

it('isolates saved timestamps in chronological display order', async () => {
  await harness.navigateByUrl(path, SavedLists);
  http.expectOne(api).flush([list]);
  harness.detectChanges();
  expect(root().querySelector('time[dir=ltr]')?.getAttribute('datetime')).toBe(version);
});
