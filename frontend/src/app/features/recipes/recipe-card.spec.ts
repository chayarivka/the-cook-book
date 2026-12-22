import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appConfig } from '../../app.config';
import { AuthService } from '../../core/auth/auth.service';
import { RecipeCard } from './recipe-card';
import { CatalogPhotos } from './recipe-photo';
import { RecipeSummary } from './recipes.service';

const row: RecipeSummary = {id:7,createdAt:'2026-01-01',updatedAt:'2026-01-02',category:{id:1,name:'ארוחות'},
  name:'<img>',description:'קיץ',foodType:'Dairy',difficulty:'Easy',servings:1,preparationTime:1,isFavorite: false, hasImage:true};
const url = '/api/recipes/7/image';
let fixture: ComponentFixture<RecipeCard>;
let http: HttpTestingController;
let root: HTMLElement;
const revoke = vi.fn();
beforeEach(async () => {
  class URLs extends URL {
    static override createObjectURL = () => 'blob:test';
    static override revokeObjectURL = revoke;
  }
  vi.stubGlobal('URL',URLs);
  TestBed.configureTestingModule({providers:[...appConfig.providers,provideHttpClientTesting(),CatalogPhotos]});
  http = TestBed.inject(HttpTestingController);
  const restoring = TestBed.inject(AuthService).restore();
  http.expectOne('/api/auth/me').flush({id:1,fullName:'A',email:'a'}, {headers:{'X-CSRF-Token':'abc'}});
  await restoring;
});
afterEach(() => { fixture.destroy(); vi.unstubAllGlobals(); revoke.mockClear(); http.verify(); });
function render(recipe = row) {
  fixture = TestBed.createComponent(RecipeCard);
  root = fixture.nativeElement;
  fixture.componentRef.setInput('recipe',recipe);
  fixture.detectChanges();
}
it('escapes names, localizes metadata and labels the edit link without an image request', () => {
  render({...row,hasImage:false});
  for (const text of ['<img>','דקה אחת','מנה אחת','קל','חלבי']) expect(root.textContent).toContain(text);
  expect(root.querySelector('img')).toBeNull();
  expect(root.querySelector('h2 a')?.getAttribute('href')).toBe('/app/recipes/7');
  expect(root.querySelector('a.action-link')?.getAttribute('aria-label')).toContain(row.name);
  expect(root.querySelector('a.action-link')?.getAttribute('href')).toBe('/app/recipes/7/edit');
});
it('observes eligible cards and cancels offscreen work', () => {
  let change!: (entries: object[]) => void;
  const unobserve = vi.fn();
  vi.stubGlobal('IntersectionObserver',class {
    constructor(callback: typeof change) { change = callback; }
    observe() {}
    unobserve = unobserve;
  });
  render();
  http.expectNone(url);
  change([{target:root,isIntersecting:true}]);
  fixture.detectChanges();
  const pending = http.expectOne(url);
  change([{target:root,isIntersecting:false}]);
  fixture.detectChanges();
  expect(pending.cancelled).toBe(true);
  fixture.destroy();
  expect(unobserve).toHaveBeenCalledWith(root);
});
it('offers local retry on invalid content and revokes a broken decoded photo', () => {
  render();
  http.expectOne(url).flush(new Blob(['x'],{type:'text/html'}));
  fixture.detectChanges();
  root.querySelector('button')!.click();
  fixture.detectChanges();
  http.expectOne(url).flush(new Blob(['x'],{type:'image/webp'}));
  fixture.detectChanges();
  root.querySelector('img')!.dispatchEvent(new Event('error'));
  fixture.detectChanges();
  expect(revoke).toHaveBeenCalledWith('blob:test');
  expect(root.querySelector('button')).toBeTruthy();
});
it('releases a stored URL on session loss', () => {
  render();
  http.expectOne(url).flush(new Blob(['x'],{type:'image/webp'}));
  fixture.detectChanges();
  TestBed.inject(AuthService).expire('abc');
  fixture.detectChanges();
  expect(revoke).toHaveBeenCalledOnce();
  expect(root.querySelector('img')).toBeNull();
});
it('cancels a replaced ID and its successor on destruction', () => {
  render();
  const first = http.expectOne(url);
  fixture.componentRef.setInput('recipe',{...row,id:8});
  fixture.detectChanges();
  expect(first.cancelled).toBe(true);
  const second = http.expectOne('/api/recipes/8/image');
  fixture.destroy();
  expect(second.cancelled).toBe(true);
});
