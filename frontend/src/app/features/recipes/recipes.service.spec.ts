import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { appConfig } from '../../app.config';
import { AuthService } from '../../core/auth/auth.service';
import { RecipesService } from './recipes.service';

let http: HttpTestingController;
let api: RecipesService;
beforeEach(async () => {
  TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  http = TestBed.inject(HttpTestingController);
  api = TestBed.inject(RecipesService);
  const restoring = TestBed.inject(AuthService).restore();
  http.expectOne('/api/auth/me').flush({ id:1,fullName:'A',email:'a' }, {headers:{'X-CSRF-Token':'abc'}});
  await restoring;
});
afterEach(() => http.verify());

it('encodes literal queries once and sends credentials without write headers', () => {
  api.suggestions('a+%_&ב').subscribe();
  const request = http.expectOne('/api/ingredients?q=a%2B%25_%26%D7%91');
  expect(request.request.withCredentials).toBe(true);
  expect(request.request.headers.has('X-CSRF-Token')).toBe(false);
  request.flush([]);
});
it('gets authenticated blobs', () => {
  api.preview(2).subscribe();
  const request = http.expectOne('/api/recipes/2/image');
  expect(request.request.responseType).toBe('blob');
  expect(request.request.withCredentials).toBe(true);
  request.flush(new Blob());
});
it.each(['image/jpeg','image/png','image/webp',null])('sends raw %s or removes with CSRF', type => {
  const file = type ? new File(['x'],'food',{type}) : null;
  api.changeImage(3,file).subscribe();
  const request = http.expectOne({method:file?'PUT':'DELETE',url:'/api/recipes/3/image'}).request;
  expect(request.body).toBe(file);
  expect(request.headers.get('Content-Type')).toBe(type);
  expect(request.headers.get('X-CSRF-Token')).toBe('abc');
  expect(request.withCredentials).toBe(true);
});
it('lists summaries using only the authenticated collection URL', () => {
  api.list().subscribe();
  const list = http.expectOne({method:'GET',url:'/api/recipes'});
  expect(list.request.withCredentials).toBe(true);
  expect(list.request.headers.has('X-CSRF-Token')).toBe(false);
  list.flush([]);
});
