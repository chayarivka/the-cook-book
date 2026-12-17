import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { API_BASE_URL } from './api-base-url';
import { HealthService } from './health.service';

let http: HttpTestingController;

beforeEach(() => {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: API_BASE_URL, useValue: '/custom' },
    ],
  });
  http = TestBed.inject(HttpTestingController);
});

afterEach(() => http.verify());

it('checks the configured API and reports loading before success', () => {
  const states: string[] = [];
  TestBed.inject(HealthService).check().subscribe(state => states.push(state));
  expect(states).toEqual(['loading']);
  http.expectOne({ method: 'GET', url: '/custom/health' }).flush({ status: 'ok' });
  expect(states).toEqual(['loading', 'connected']);
});

it('rejects unexpected responses even with HTTP 200', () => {
  const states: string[] = [];
  TestBed.inject(HealthService).check().subscribe(state => states.push(state));
  http.expectOne('/custom/health').flush({ status: 'unknown' });
  expect(states).toEqual(['loading', 'error']);
});

it('reports network failure after loading', () => {
  const states: string[] = [];
  TestBed.inject(HealthService).check().subscribe(state => states.push(state));
  http.expectOne('/custom/health').error(new ProgressEvent('error'));
  expect(states).toEqual(['loading', 'error']);
});
