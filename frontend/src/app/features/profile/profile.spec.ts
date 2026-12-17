import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { appConfig } from '../../app.config';
import { AuthService } from '../../core/auth/auth.service';
import { Profile } from './profile';

const user = { id: 7, email: 'test@example.test', fullName: 'רות' };
const currentPassword = 'a'.repeat(16);
const newPassword = ' ' + 'א'.repeat(34) + ' ';
let http: HttpTestingController;
let auth: AuthService;
let harness: RouterTestingHarness;
let profile: Profile;

beforeEach(async () => {
  TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  http = TestBed.inject(HttpTestingController);
  auth = TestBed.inject(AuthService);
  const pending = auth.restore();
  http.expectOne('/api/auth/me').flush(user, { headers: { 'X-CSRF-Token': 'test' } });
  await pending;
  harness = await RouterTestingHarness.create();
  profile = await harness.navigateByUrl('/app/profile', Profile);
});
afterEach(() => http.verify());

function change() {
  profile.passwords.setValue({ currentPassword, newPassword, confirmation: newPassword });
  const done = profile.savePassword();
  const req = http.expectOne({ method: 'PATCH', url: '/api/users/me/password' });
  expect(req.request.headers.get('X-CSRF-Token')).toBe('test');
  expect(req.request.body).toEqual({ currentPassword, newPassword });
  return { req, done };
}

it('shows private details and applies a confirmed rename without replacing the session', async () => {
  expect(harness.routeNativeElement?.textContent).toContain(user.email);
  expect(profile.name.value).toBe(user.fullName);
  profile.name.setValue('  ');
  await profile.saveName();
  profile.name.setValue(' שרה ');
  const done = profile.saveName();
  const req = http.expectOne({ method: 'PATCH', url: '/api/users/me' });
  expect(req.request.body).toEqual({ fullName: 'שרה' });
  expect(auth.user()).toEqual(user);
  req.flush({ ...user, fullName: 'שרה' });
  await done;
  expect(auth.user()?.fullName).toBe('שרה');
  expect(auth.csrf).toBe('test');
});

it('ignores a late name response after session expiry', async () => {
  const done = profile.saveName();
  auth.expire('test');
  http.expectOne('/api/users/me').flush(user);
  await done;
  expect(auth.user()).toBeNull();
  expect(profile.saved()).toBe(false);
});

it('blocks invalid and mismatched passwords locally', async () => {
  profile.passwords.setValue({ currentPassword, newPassword, confirmation: currentPassword });
  await profile.savePassword();
  expect(profile.passwords.hasError('mismatch')).toBe(true);
  profile.passwords.patchValue({ newPassword: 'א'.repeat(37), confirmation: 'א'.repeat(37) });
  await profile.savePassword();
  expect(profile.passwords.controls.newPassword.invalid).toBe(true);
});

it.each([400, 429])('handles %i without signing out or retaining password fields', async status => {
  const { done, req } = change();
  req.flush({}, { status, statusText: 'Rejected' });
  await done;
  expect(profile.passwordError()).toBeTruthy();
  expect(profile.passwords.controls.currentPassword.value).toBe('');
  expect(auth.user()).toEqual(user);
});

it('requires login after confirmed success', async () => {
  const { done, req } = change();
  req.flush(null, { status: 204, statusText: 'No Content' });
  await done;
  harness.detectChanges();
  expect(auth.csrf).toBeNull();
  expect(TestBed.inject(Router).url).toBe('/login');
  expect(harness.routeNativeElement?.textContent).toContain('הסיסמה שונתה בהצלחה');
});

it('does not claim success or retry when the response is lost', async () => {
  const { done, req } = change();
  req.error(new ProgressEvent('error'));
  await done;
  harness.detectChanges();
  expect(auth.status()).toBe('unknown');
  expect(auth.user()).toBeNull();
  expect(harness.routeNativeElement?.textContent).toContain('לא ניתן לאשר');
  expect(harness.routeNativeElement?.textContent).not.toContain('בהצלחה');
});

it('expires the old session on a rename conflict after a password change', async () => {
  const done = profile.saveName();
  http.expectOne('/api/users/me').flush({ error: 'Session changed' }, { status: 409, statusText: 'Conflict' });
  await done;
  expect(auth.user()).toBeNull();
  expect(profile.saved()).toBe(false);
});

it('clears submitted secrets immediately and ignores late password confirmation after expiry', async () => {
  const { done, req } = change();
  expect(profile.passwords.getRawValue()).toEqual({ currentPassword: '', newPassword: '', confirmation: '' });
  auth.expire('test');
  req.flush(null, { status: 204, statusText: 'No Content' });
  await done;
  expect(TestBed.inject(Router).url).toBe('/app/profile');
});
