import { emptyDashboard } from '../dashboard/dashboard.fixture';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appConfig } from '../../app.config';
import { AuthService } from '../../core/auth/auth.service';
import { Categories } from './categories';

const url = '/api/categories';
const row = { id: 2, name: 'קינוחים', isDefault: false };
const rows = [{ id: 1, name: 'ללא קטגוריה', isDefault: true }, row];
const user = { id: 1, fullName: 'רות', email: 'test@example.test' };
let http: HttpTestingController;
let auth: AuthService;
let harness: RouterTestingHarness;
let page: Categories;
let root: HTMLElement;

beforeEach(async () => {
  TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  http = TestBed.inject(HttpTestingController);
  auth = TestBed.inject(AuthService);
  const restore = auth.restore();
  http.expectOne('/api/auth/me').flush(user, { headers: { 'X-CSRF-Token': 'first' } });
  await restore;
  harness = await RouterTestingHarness.create();
  page = await harness.navigateByUrl('/app/categories', Categories);
  root = harness.routeNativeElement!;
});
afterEach(() => http.verify());

function loaded() {
  http.expectOne({ method: 'GET', url }).flush(rows);
  harness.detectChanges();
}

it('shows loading, read-only default and regular row controls', () => {
  expect(root.textContent).toContain('טוענים');
  loaded();
  const items = root.querySelectorAll('li');
  expect(items[0].textContent).toContain('ברירת מחדל');
  expect(items[0].querySelector('button')).toBeNull();
  expect(items[1].querySelectorAll('button')).toHaveLength(2);
});

it('normalizes whitespace, counts code points, prevents double submit and reloads once', () => {
  loaded();
  const name = '🍐'.repeat(76) + ' Abא';
  page.name.setValue('  ' + '🍐'.repeat(76) + ' \u00a0 Abא ');
  page.save();
  page.save();
  const post = http.expectOne({ method: 'POST', url });
  expect(post.request.body).toEqual({ name });
  post.flush({ ...row, name });
  expect(page.name.value).toBe('');
  loaded();
  expect(root.textContent).toContain('נוספה');
});

it.each(['', '  ', '🍐'.repeat(81), 'a\t', '\nX', 'X\0', '\ud800', 'X\u007f'])(
  'rejects invalid names %j before submitting', value => {
    loaded();
    page.name.setValue(value);
    page.save();
    expect(page.name.invalid).toBe(true);
    http.expectNone(url);
  },
);

it('cancels edits, ignores unchanged names and sends a scoped rename', () => {
  loaded();
  page.edit(row);
  page.edit(null);
  expect(page.name.value).toBe('');
  page.edit(row);
  page.save();
  http.expectNone(url + '/2');
  page.edit(row);
  page.name.setValue('  מאפים ');
  page.save();
  const patch = http.expectOne({ method: 'PATCH', url: url + '/2' });
  expect(patch.request.body).toEqual({ name: 'מאפים' });
  patch.flush({ ...row, name: 'מאפים' });
  loaded();
  expect(page.editing()).toBeNull();
});

it('keeps a duplicate editable and the session valid', () => {
  loaded();
  page.name.setValue(row.name);
  page.save();
  http.expectOne(url).flush({ error: 'Category already exists' }, { status: 409, statusText: 'Conflict' });
  harness.detectChanges();
  expect(root.querySelector('#category-error')?.textContent).toContain('כבר קיימת');
  expect(auth.user()).toEqual(user);
  page.name.setValue('חדש');
  expect(page.name.valid).toBe(true);
});

it.each([['Protected category', 'ברירת המחדל'], ['Category changed', 'השתנתה']])(
  'explains %s without replaying writes', (error, message) => {
    loaded();
    page.edit(row);
    page.name.setValue('מאפים');
    page.save();
    http.expectOne(url + '/2').flush({ error }, { status: 409, statusText: 'Conflict' });
    expect(page.error()).toContain(message);
    page.save();
    page.load();
    loaded();
  },
);

it('refreshes only by GET after uncertain delivery', () => {
  loaded();
  page.name.setValue('מאפים');
  page.save();
  http.expectOne(url).error(new ProgressEvent('error'));
  expect(page.error()).toContain('לא התקבל אישור');
  page.save();
  page.load();
  loaded();
});

it('retains confirmed success through refresh failure', () => {
  loaded();
  page.name.setValue('מאפים');
  page.save();
  http.expectOne(url).flush(row);
  http.expectOne(url).error(new ProgressEvent('error'));
  expect(page.success()).toContain('נוספה');
  expect(page.refreshNeeded()).toBe(true);
  page.load();
  loaded();
  expect(page.error()).toBe('');
});

it('opens one RTL dialog, allows cancellation and only deletes on confirmation', async () => {
  loaded();
  for (const index of [0, 1]) {
    page.confirm(row);
    page.confirm(row);
    harness.detectChanges();
    const buttons = document.querySelectorAll<HTMLButtonElement>('[role=dialog] button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0].closest('[dir=rtl]')).toBeTruthy();
    http.expectNone(url + '/2');
    buttons[index].click();
    await vi.waitFor(() => expect(document.querySelector('[role=dialog]')).toBeNull());
  }
  http.expectOne({ method: 'DELETE', url: url + '/2' }).flush(null);
  loaded();
  expect(page.success()).toContain('נמחקה');
});

it('cancels the list request on navigation', async () => {
  const pending = http.expectOne(url);
  await harness.navigateByUrl('/app');
  http.expectOne('/api/dashboard').flush(emptyDashboard);
  expect(pending.cancelled).toBe(true);
});

it.each([true, false])('ignores stale list response after a session change (error=%s)', async failed => {
  const pending = http.expectOne(url);
  const login = auth.login({ email: 'new@example.test', password: 'test' });
  http.expectOne('/api/auth/login').flush({ ...user, id: 2 }, { headers: { 'X-CSRF-Token': 'second' } });
  await login;
  if (failed) pending.error(new ProgressEvent('error'));
  else pending.flush(rows);
  harness.detectChanges();
  expect(root.textContent).not.toContain(row.name);
  expect(page.items()).toEqual([]);
  expect(page.error()).toBe('');
});

it('does not skip a confirmed refresh during a failed logout', async () => {
  loaded();
  page.name.setValue('מאפים');
  page.save();
  const logout = auth.logout();
  http.expectOne(url).flush(row);
  http.expectOne('/api/auth/logout').error(new ProgressEvent('error'));
  await expect(logout).rejects.toBeTruthy();
  loaded();
});

it.each([true, false])('ignores a late write after expiry (error=%s)', failed => {
  loaded();
  page.name.setValue('חדש');
  page.save();
  const request = http.expectOne(url);
  auth.expire('first');
  if (failed) request.flush({ error: 'Category already exists' }, { status: 409, statusText: 'Conflict' });
  else request.flush(row);
  expect(page.name.errors).toBeNull();
  expect(page.success()).toBe('');
  http.expectNone(url);
  harness.detectChanges();
  expect(root.textContent).not.toContain(row.name);
});

it('refreshes once after an initial list failure', () => {
  http.expectOne(url).error(new ProgressEvent('error'));
  expect(page.refreshNeeded()).toBe(true);
  page.load();
  page.load();
  loaded();
  expect(page.refreshNeeded()).toBe(false);
  expect(page.items()).toEqual(rows);
});
