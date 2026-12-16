import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, of, startWith } from 'rxjs';

import { API_BASE_URL } from './api-base-url';

@Injectable({ providedIn: 'root' })
export class HealthService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  check() {
    return this.http.get<{ status: string }>(this.baseUrl + '/health', { timeout: 5000 }).pipe(
      map(body => body?.status === 'ok' ? 'connected' as const : 'error' as const),
      catchError(() => of('error' as const)),
      startWith('loading' as const),
    );
  }
}
