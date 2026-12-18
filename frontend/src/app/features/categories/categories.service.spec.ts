import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { appConfig } from '../../app.config';
import { AuthService } from '../../core/auth/auth.service';
import { CategoriesService } from './categories.service';

let http: HttpTestingController;
let api: CategoriesService;
beforeEach(async () => {
  TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  http = TestBed.inject(HttpTestingController);
  api = TestBed.inject(CategoriesService);
  const pending = TestBed.inject(AuthService).restore();
  http.expectOne('/api/auth/me').flush({ id: 1, fullName: 'רות', email: 'a@example.test' },
    { headers: { 'X-CSRF-Token': 'session' } });
  await pending;
});
afterEach(() => http.verify());

it('uses the shared interceptor for credentials and CSRF and never sends ownership fields', () => {
  const name = 'מאפים';
  api.list().subscribe();
  api.create(name).subscribe();
  api.rename(7, name).subscribe();
  api.remove(7).subscribe();
  for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
    const path = ['PATCH', 'DELETE'].includes(method) ? '/7' : '';
    const req = http.expectOne({ method, url: '/api/categories' + path });
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.headers.get('X-CSRF-Token')).toBe(method === 'GET' ? null : 'session');
    expect(req.request.body).toEqual(['POST', 'PATCH'].includes(method) ? { name } : null);
    req.flush(null);
  }
});
