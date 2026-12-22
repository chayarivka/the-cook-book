import { emptyDashboard } from './features/dashboard/dashboard.fixture';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './app';
import { appConfig } from './app.config';
import { AuthService } from './core/auth/auth.service';

let fixture: ComponentFixture<App>;
let http: HttpTestingController;
let router: Router;
let auth: AuthService;
let root: HTMLElement;
const user = { id: 1, fullName: 'רות', email: 'demo@example.test' };
const headers = { 'X-CSRF-Token': 'test' };
const unavailable = { status: 503, statusText: 'Unavailable' };

beforeEach(() => {
  TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  http = TestBed.inject(HttpTestingController);
  router = TestBed.inject(Router);
  auth = TestBed.inject(AuthService);
  fixture = TestBed.createComponent(App);
  root = fixture.nativeElement;
  fixture.detectChanges();
});
afterEach(() => http.verify());

async function visit(path: string) {
  await router.navigateByUrl(path);
  fixture.detectChanges();
}

it('keeps public routes available through pending and failed restoration and allows retry', async () => {
  await visit('/register');
  const pending = http.expectOne('/api/auth/me');
  await visit('/login');
  expect(auth.status()).toBe('loading');
  pending.flush({}, unavailable);
  await vi.waitFor(() => expect(auth.status()).toBe('error'));
  await fixture.whenStable();
  expect(root.querySelector('header [role=alert]')).toBeTruthy();
  await visit('/register');
  expect(root.querySelector('#fullName')).toBeTruthy();
  root.querySelector<HTMLButtonElement>('header [role=alert] button')!.click();
  http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
  await vi.waitFor(() => expect(auth.status()).toBe('anonymous'));
  await fixture.whenStable();
  expect(root.querySelector('[aria-current=page]')?.textContent).toContain('הרשמה');
});

it('renders one shell and closes the mobile disclosure on Escape or navigation', async () => {
  await visit('/login');
  http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
  await vi.waitFor(() => expect(auth.status()).toBe('anonymous'));
  await fixture.whenStable();
  for (const tag of ['header', 'footer', 'main', 'header nav']) {
    expect(root.querySelectorAll(tag)).toHaveLength(1);
  }
  const toggle = root.querySelector<HTMLButtonElement>('[aria-controls]')!;
  toggle.click();
  fixture.detectChanges();
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  const link = root.querySelector<HTMLAnchorElement>('header nav a')!;
  link.focus();
  link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  fixture.detectChanges();
  expect(document.activeElement).toBe(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  toggle.click();
  fixture.detectChanges();
  link.focus();
  await visit('/register');
  expect(document.activeElement).toBe(root.querySelector('main'));
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
});

it('emphasizes login in the header and registration in the landing hero', async () => {
  await visit('/');
  http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
  await fixture.whenStable();

  expect(root.querySelector('header nav a:not(.outlined)')?.getAttribute('href')).toBe('/login');
  expect(root.querySelector('header nav a.outlined')?.getAttribute('href')).toBe('/register');
  expect(root.querySelector('main nav a:not(.outlined)')?.getAttribute('href')).toBe('/register');
  expect(root.querySelector('main nav a.outlined')?.getAttribute('href')).toBe('/login');
});

it('shares pending restoration with the guard and shows only current account destinations', async () => {
  await visit('/');
  http.expectNone('/api/health');
  const pending = http.expectOne('/api/auth/me');
  const navigation = visit('/app/profile');
  pending.flush(user, { headers });
  await navigation;
  expect(root.querySelector('header .home')?.getAttribute('href')).toBe('/app');
  expect([...root.querySelectorAll('header nav a')].map(a => a.getAttribute('href')))
    .toEqual(['/app', '/app/recipes', '/app/favorites', '/app/shopping-lists', '/app/recipes/new', '/app/categories', '/app/profile']);
  expect(root.querySelectorAll('[aria-current=page]')).toHaveLength(1);
  expect(root.querySelector('[aria-current=page]')?.getAttribute('href')).toBe('/app/profile');
  await visit('/');
  http.expectNone('/api/health');
  expect(root.querySelector('main nav a')?.getAttribute('href')).toBe('/app');
  expect(root.querySelectorAll('main nav a')).toHaveLength(1);
});

it('reports failed logout, prevents double submission and redirects only after confirmation', async () => {
  await visit('/login');
  http.expectOne('/api/auth/me').flush(user, { headers });
  await fixture.whenStable();
  await visit('/app');
  http.expectOne('/api/dashboard').flush(emptyDashboard);
  const logout = root.querySelector<HTMLButtonElement>('header nav button')!;
  logout.click();
  logout.click();
  const request = http.expectOne('/api/auth/logout');
  expect(request.request.headers.get('X-CSRF-Token')).toBe('test');
  request.flush({}, unavailable);
  await fixture.whenStable();
  expect(root.querySelector('header [role=alert]')?.textContent).toContain('לא התקבל אישור');
  expect(router.url).toBe('/app');
  logout.click();
  http.expectOne('/api/auth/logout').flush(null, { status: 204, statusText: 'No Content' });
  await fixture.whenStable();
  expect(router.url).toBe('/login');
  expect(root.textContent).toContain('התנתקתם בהצלחה');
});

it('keeps the newer login visible when the original public session check fails late', async () => {
  await visit('/login');
  const stale = http.expectOne('/api/auth/me');
  const restoring = auth.restore();
  const login = auth.login({ email: user.email, password: 'test-only' });
  http.expectOne('/api/auth/login').flush(user, { headers });
  await login;
  stale.flush({}, unavailable);
  await restoring;
  fixture.detectChanges();
  expect(root.querySelector('header nav button')?.textContent).toContain('התנתקות');
  expect(root.querySelector('header [role=alert]')).toBeNull();
});

it.each(['/login', '/register'])('clears the form and confirms logout from %s', async path => {
  await visit(path);
  http.expectOne('/api/auth/me').flush(user, { headers });
  await vi.waitFor(() => expect(auth.user()).toEqual(user));
  await fixture.whenStable();
  for (const input of root.querySelectorAll<HTMLInputElement>('form input')) {
    input.value = 'test-value';
    input.dispatchEvent(new Event('input'));
  }
  root.querySelector<HTMLButtonElement>('header nav button')!.click();
  const request = http.expectOne('/api/auth/logout');
  expect(root.textContent).not.toContain('התנתקתם בהצלחה');
  request.flush(null, { status: 204, statusText: 'No Content' });
  await vi.waitFor(() => expect(root.textContent).toContain('התנתקתם בהצלחה'));
  await fixture.whenStable();
  expect(router.url).toBe('/login');
  expect(root.querySelector('main [role=status]')?.textContent).toContain('התנתקתם בהצלחה');
  expect(root.querySelector<HTMLInputElement>('#password')?.value).toBe('');
  expect(root.querySelector<HTMLInputElement>('#email')?.value).toBe('');
});

it('returns focus to the menu toggle when the current page is selected', async () => {
  await visit('/login');
  http.expectOne('/api/auth/me').flush(user, { headers });
  await vi.waitFor(() => expect(auth.user()).toEqual(user));
  await fixture.whenStable();
  await visit('/app');
  http.expectOne('/api/dashboard').flush(emptyDashboard);
  const toggle = root.querySelector<HTMLButtonElement>('[aria-controls]')!;
  toggle.click();
  fixture.detectChanges();
  const current = root.querySelector<HTMLAnchorElement>('header [aria-current=page]')!;
  current.focus();
  current.click();
  await fixture.whenStable();
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(toggle);
});

it('moves focus before restoration replaces the public links', async () => {
  await visit('/login');
  const toggle = root.querySelector<HTMLButtonElement>('[aria-controls]')!;
  toggle.click();
  fixture.detectChanges();
  root.querySelector<HTMLAnchorElement>('header nav a')!.focus();
  http.expectOne('/api/auth/me').flush(user, { headers });
  await vi.waitFor(() => expect(auth.user()).toEqual(user));
  await fixture.whenStable();
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(toggle);
});
