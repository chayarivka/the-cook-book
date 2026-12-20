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
  http.expectOne(api).flush([9,3].map(id => ({id,category:{name:'א'},name:String(id),hasImage:false})));
  harness.detectChanges();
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
  expect(list.cancelled).toBe(true);
});

it('does not start queued images after expiry or retain visible cards', async () => {
  await harness.navigateByUrl(url);
  http.expectOne(api).flush(Array.from({length:8},(_,i) => ({id:i+1,category:{name:'א'},hasImage:true})));
  harness.detectChanges();
  const pending = http.match(req => req.url.endsWith('/image'));
  expect(pending).toHaveLength(4);
  auth.expire('abc');
  pending[0].flush(new Blob());
  await Promise.resolve();
  harness.detectChanges();
  expect(pending.every(req => req.cancelled)).toBe(true);
  expect(harness.routeNativeElement?.querySelector('article')).toBeNull();
});
