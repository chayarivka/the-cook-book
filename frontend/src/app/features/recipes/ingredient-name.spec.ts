import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appConfig } from '../../app.config';
import { AuthService } from '../../core/auth/auth.service';
import { IngredientName } from './ingredient-name';

let http: HttpTestingController;
beforeEach(async () => {
  TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
  http = TestBed.inject(HttpTestingController);
  const restoring = TestBed.inject(AuthService).restore();
  http.expectOne('/api/auth/me').flush({id:1,fullName:'A',email:'a'}, {headers:{'X-CSRF-Token':'abc'}});
  await restoring;
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); http.verify(); });
function row(index: number) {
  const fixture = TestBed.createComponent(IngredientName);
  const input = new FormControl('prefilled',{nonNullable:true});
  fixture.componentRef.setInput('control',input);
  fixture.componentRef.setInput('position',index);
  fixture.componentRef.setInput('id','name'+index);
  fixture.detectChanges();
  return { fixture, input, page: fixture.componentInstance };
}
it('does not search during hydration and cancels immediately on new input', () => {
  const {input,page} = row(1);
  vi.advanceTimersByTime(500);
  http.verify();
  input.setValue('a');
  vi.advanceTimersByTime(299);
  http.verify();
  vi.advanceTimersByTime(1);
  const first = http.expectOne('/api/ingredients?q=a');
  input.setValue('ab');
  expect(first.cancelled).toBe(true);
  vi.advanceTimersByTime(300);
  http.expectOne('/api/ingredients?q=ab').flush([{id:1,name:'abc'}]);
  expect(page.suggestions()).toHaveLength(1);
  input.setValue('');
  expect(page.suggestions()).toEqual([]);
});
it('destroys each search independently and allows free text after failure', () => {
  const a = row(1), b = row(2);
  a.input.setValue('a');
  b.input.setValue('b');
  vi.advanceTimersByTime(300);
  const first = http.expectOne('/api/ingredients?q=a');
  a.fixture.destroy();
  expect(first.cancelled).toBe(true);
  http.expectOne('/api/ingredients?q=b').flush({}, {status:503,statusText:'Unavailable'});
  expect(b.page.failed()).toBe(true);
  expect(b.input.valid).toBe(true);
});
