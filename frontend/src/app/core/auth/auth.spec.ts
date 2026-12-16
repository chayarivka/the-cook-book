import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appConfig } from '../../app.config';
import { AuthService } from './auth.service';
import { authGuard } from './auth.guard';

let auth: AuthService;
let http: HttpTestingController;
let client: HttpClient;
const user = { id: 1, fullName: 'שירה', email: 'test@example.test' };
const credentials = { email: user.email, password: ' א'.repeat(10) };
const headers = { 'X-CSRF-Token': 'test-session' };
const guard = () => TestBed.runInInjectionContext(authGuard);

beforeEach(() => {
  TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  auth = TestBed.inject(AuthService);
  client = TestBed.inject(HttpClient);
  http = TestBed.inject(HttpTestingController);
});
afterEach(() => http.verify());

async function login() {
  const result = auth.login(credentials);
  const req = http.expectOne('/api/auth/login');
  expect(req.request.withCredentials).toBe(true);
  expect(req.request.headers.has('X-CSRF-Token')).toBe(false);
  req.flush(user, { headers });
  await result;
}

it('shares session verification and restores CSRF before admitting protected navigation', async () => {
  const first = guard();
  const second = guard();
  http.expectOne('/api/auth/me').flush(user, { headers });
  expect(await first).toBe(true);
  expect(await second).toBe(true);
  expect(auth.csrf).toBe('test-session');
});

it.each([401, 503, 0])('distinguishes session verification failure %i', async status => {
  const result = guard();
  const req = http.expectOne('/api/auth/me');
  if (status) req.flush({}, { status, statusText: 'error' });
  else req.error(new ProgressEvent('error'));
  expect(String(await result)).toBe(status === 401 ? '/login' : '/login?verification=failed');
  expect(auth.status()).toBe(status === 401 ? 'anonymous' : 'error');
});

it('does not restore an older session after login and confirmed logout', async () => {
  const pending = auth.restore();
  const stale = http.expectOne('/api/auth/me');
  await login();
  const done = auth.logout();
  const req = http.expectOne('/api/auth/logout');
  expect(req.request.headers.get('X-CSRF-Token')).toBe('test-session');
  expect(req.request.redirect).toBe('error');
  expect(auth.user()).toEqual(user);
  req.flush(null, { status: 204, statusText: 'No Content' });
  expect(await done).toBe(true);
  stale.flush(user, { headers });
  await pending;
  expect(auth.user()).toBeNull();
  expect(auth.csrf).toBeNull();
});

it('ignores stale anonymous results after a newer login', async () => {
  const pending = auth.restore();
  const stale = http.expectOne('/api/auth/me');
  await login();
  stale.flush({}, { status: 401, statusText: 'expired' });
  await pending;
  expect(auth.user()).toEqual(user);
});

it('limits credentials and CSRF to the appropriate destinations', async () => {
  await login();
  for (const url of ['https://example.invalid/api/items', '/api-other/items', '/api/auth/register']) {
    client.post(url, {}).subscribe();
    const req = http.expectOne(url);
    expect(req.request.withCredentials).toBe(url === '/api/auth/register');
    expect(req.request.headers.has('X-CSRF-Token')).toBe(false);
    req.flush({});
  }
  client.get('/api/items').subscribe();
  const read = http.expectOne('/api/items');
  expect(read.request.headers.has('X-CSRF-Token')).toBe(false);
  read.flush({});
});

it('clears expired identity and redirects once for concurrent 401 responses', async () => {
  await login();
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  for (let i = 0; i < 2; i++) client.get('/api/items').subscribe({ error: () => {} });
  for (const req of http.match('/api/items')) req.flush({}, { status: 401, statusText: 'expired' });
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(auth.user()).toBeNull();
});

it('retains session when logout is not confirmed', async () => {
  await login();
  const done = auth.logout();
  http.expectOne('/api/auth/logout').flush({}, { status: 503, statusText: 'error' });
  await expect(done).rejects.toBeDefined();
  expect(auth.user()).toEqual(user);
  expect(auth.busy()).toBe(false);
});

it('waits for login and logout when navigation starts during a cookie change', async () => {
  const signIn = auth.login(credentials);
  const entering = guard();
  http.expectNone('/api/auth/me');
  http.expectOne('/api/auth/login').flush(user, { headers });
  expect(await signIn).toBe(true);
  expect(await entering).toBe(true);
  const signOut = auth.logout();
  const leaving = guard();
  http.expectOne('/api/auth/logout').flush(null, { status: 204, statusText: 'No Content' });
  expect(await signOut).toBe(true);
  expect(String(await leaving)).toBe('/login');
});
