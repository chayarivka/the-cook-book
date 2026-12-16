import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { appConfig } from './app.config';

let http: HttpTestingController;

beforeEach(() => {
  TestBed.configureTestingModule({
    providers: [...appConfig.providers, provideHttpClientTesting()],
  });
  http = TestBed.inject(HttpTestingController);
});

afterEach(() => http.verify());

it('opens the public welcome screen and updates the live status', async () => {
  const harness = await RouterTestingHarness.create('/');
  const page = harness.routeNativeElement!;
  expect(page.querySelector('h1')?.textContent).toBe('THE COOK BOOK');
  expect(page.textContent).toContain('ברוכים הבאים');
  const status = page.querySelector('[role="status"]')!;
  expect(status.textContent).toContain('בודקים');
  http.expectOne('/api/health').flush({ status: 'ok' });
  harness.detectChanges();
  expect(status.textContent).toContain('החיבור לשרת פעיל');
});

it('redirects an unknown route home and displays connection errors', async () => {
  const harness = await RouterTestingHarness.create('/missing');
  expect(TestBed.inject(Router).url).toBe('/');
  http.expectOne('/api/health').error(new ProgressEvent('error'));
  harness.detectChanges();
  expect(harness.routeNativeElement?.textContent).toContain('אין חיבור לשרת');
});
