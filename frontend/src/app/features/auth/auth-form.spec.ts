import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { appConfig } from '../../app.config';
import { AuthForm } from './auth-form';
import { AuthenticatedHome } from './authenticated-home';

let http: HttpTestingController;
let harness: RouterTestingHarness;
const user = { id: 8, fullName: 'רות', email: 'r@example.test' };
const password = ' ' + 'א'.repeat(15) + ' ';

beforeEach(async () => {
  TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  http = TestBed.inject(HttpTestingController);
  harness = await RouterTestingHarness.create();
});
afterEach(() => http.verify());

it('shows requirements and errors, then registers without signing in or carrying the password', async () => {
  const form = await harness.navigateByUrl('/register', AuthForm);
  const page = harness.routeNativeElement!;
  expect(page.querySelector('#rules')?.textContent).toContain('72');
  await form.submit();
  harness.detectChanges();
  expect(page.querySelectorAll('[aria-invalid=true]')).toHaveLength(3);
  form.form.setValue({ fullName: ' רות ', email: ' R@example.test ', password });
  const first = form.submit();
  const request = http.expectOne('/api/auth/register');
  expect(request.request.body).toEqual({ fullName: user.fullName, email: user.email, password });
  request.flush({}, { status: 409, statusText: 'Conflict' });
  await first;
  expect(form.error()).toContain('כבר רשומה');
  const second = form.submit();
  http.expectOne('/api/auth/register').flush({ id: user.id }, { status: 201, statusText: 'Created' });
  await second;
  harness.detectChanges();
  expect(TestBed.inject(Router).url).toBe('/login');
  expect(harness.routeNativeElement?.textContent).toContain('החשבון נוצר');
  expect(harness.routeNativeElement?.querySelector<HTMLInputElement>('#password')?.value).toBe('');
});

it('handles invalid login in place, then opens the protected page and confirms logout', async () => {
  const form = await harness.navigateByUrl('/login', AuthForm);
  form.form.patchValue({ email: user.email, password });
  const invalid = form.submit();
  http.expectOne('/api/auth/login').flush({}, { status: 401, statusText: 'Unauthorized' });
  await invalid;
  expect(form.error()).toContain('שגויים');
  const success = form.submit();
  const req = http.expectOne('/api/auth/login');
  expect(req.request.body).toEqual({ email: user.email, password });
  req.flush(user, { headers: { 'X-CSRF-Token': 'test' } });
  await success;
  harness.detectChanges();
  expect(TestBed.inject(Router).url).toBe('/app');
  const home = await harness.navigateByUrl('/app', AuthenticatedHome);
  const failed = home.logout();
  http.expectOne('/api/auth/logout').flush({}, { status: 503, statusText: 'Unavailable' });
  await failed;
  expect(home.failed()).toBe(true);
  expect(TestBed.inject(Router).url).toBe('/app');
  const done = home.logout();
  http.expectOne('/api/auth/logout').flush(null, { status: 204, statusText: 'No Content' });
  await done;
  harness.detectChanges();
  expect(harness.routeNativeElement?.textContent).toContain('התנתקתם בהצלחה');
});
