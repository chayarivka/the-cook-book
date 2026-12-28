import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appConfig } from './app.config';

let http: HttpTestingController;

beforeEach(() => {
  TestBed.configureTestingModule({
    providers: [...appConfig.providers, provideHttpClientTesting()],
  });
  http = TestBed.inject(HttpTestingController);
});

afterEach(() => http.verify());

it('presents a private cookbook without a health probe', async () => {
  const harness = await RouterTestingHarness.create('/');
  const page = harness.routeNativeElement!;
  expect(page.querySelectorAll('h1')).toHaveLength(1);
  expect(page.querySelector('h1')?.textContent).toBe('THE COOK BOOK');
  expect(page.textContent).toContain('לכל מתכון יש סיפור');
  expect(page.textContent).toContain('ספר המתכונים שלכם פרטי');
  expect(page.querySelectorAll('li')).toHaveLength(3);
  expect(Array.from(page.querySelectorAll<HTMLImageElement>('img[alt]:not([alt=""])'), img => img.getAttribute('src')))
    .toEqual(['kitchen', 'notebook', 'baking'].map(name => '/images/landing/landing-' + name + '.webp'));
  expect(page.querySelector('app-ui-state')).toBeNull();
  http.expectNone('/api/health');
});

it('redirects an unknown route home without checking server health', async () => {
  await RouterTestingHarness.create('/missing');
  expect(TestBed.inject(Router).url).toBe('/');
  http.expectNone('/api/health');
});

it('redirects anonymous category navigation before loading private data', async () => {
  const harness = await RouterTestingHarness.create();
  const navigate = harness.navigateByUrl('/app/categories');
  await vi.waitFor(() => http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' }));
  await navigate;
  expect(TestBed.inject(Router).url).toBe('/login');
  http.expectNone('/api/categories');
});

it.each(['/app/favorites', '/app/recipes', '/app/recipes/new', '/app/recipes/8/edit', '/app/recipes/8'])('protects %s before fetching any data', async path => {
  const harness = await RouterTestingHarness.create();
  const navigating = harness.navigateByUrl(path);
  await vi.waitFor(() => http.expectOne('/api/auth/me').flush({}, {status:401,statusText:'Unauthorized'}));
  await navigating;
  expect(TestBed.inject(Router).url).toBe('/login');
  http.verify();
});
