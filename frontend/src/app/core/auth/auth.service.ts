import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../api-base-url';

interface User { id: number; fullName: string; email: string }
interface Credentials { email: string; password: string }
type Session = { status: 'authenticated'; user: User; csrf: string }
  | { status: 'unknown' | 'loading' | 'anonymous' | 'error' };

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_BASE_URL).replace(/\/$/, '');
  private readonly base = this.api + '/auth';
  private readonly state = signal<Session>({ status: 'unknown' });
  readonly status = computed(() => this.state().status);
  readonly user = computed(() => {
    const state = this.state();
    return state.status === 'authenticated' ? state.user : null;
  });
  private readonly change = signal<Promise<boolean> | null>(null);
  readonly busy = computed(() => this.change() !== null);
  private pending?: Promise<void>;
  private generation = 0;

  get csrf() {
    const state = this.state();
    return state.status === 'authenticated' ? state.csrf : null;
  }

  expire(token: string) {
    if (token !== this.csrf) return false;
    this.generation++;
    this.state.set({ status: 'anonymous' });
    return true;
  }

  private accept(response: HttpResponse<User>) {
    const csrf = response.headers.get('X-CSRF-Token');
    const user = response.body;
    if (!csrf || !user || !Number.isInteger(user.id) ||
        typeof user.fullName !== 'string' || typeof user.email !== 'string') {
      this.state.set({ status: 'error' });
      throw new Error('Invalid session response');
    }
    this.state.set({ status: 'authenticated', user, csrf });
  }

  restore(): Promise<void> {
    const change = this.change();
    if (change) return change.then(() => {}, () => {});
    if (this.status() === 'loading') return this.pending!;
    if (this.status() !== 'unknown' && this.status() !== 'error') return Promise.resolve();
    this.state.set({ status: 'loading' });
    const version = ++this.generation;
    this.pending = firstValueFrom(this.http.get<User>(this.base + '/me', { observe: 'response' }))
      .then(response => {
        if (version === this.generation) this.accept(response);
      }).catch(error => {
        if (version !== this.generation) return;
        const anonymous = error instanceof HttpErrorResponse && error.status === 401;
        this.state.set({ status: anonymous ? 'anonymous' : 'error' });
      });
    return this.pending;
  }

  register(data: Credentials & { fullName: string }) {
    return firstValueFrom(this.http.post<{ id: number }>(this.base + '/register', data));
  }

  // A guard must wait for cookie changes instead of starting a competing /me.
  private update(operation: () => Promise<boolean>) {
    if (this.busy()) return Promise.resolve(false);
    const request = operation().finally(() => this.change.set(null));
    this.change.set(request);
    return request;
  }

  login(data: Credentials) {
    return this.update(async () => {
      const version = ++this.generation;
      try {
        const response = await firstValueFrom(this.http.post<User>(this.base + '/login', data,
          { observe: 'response' }));
        if (version !== this.generation) return false;
        this.accept(response);
        return true;
      } finally {
        if (this.status() === 'loading') this.state.set({ status: 'unknown' });
      }
    });
  }

  changeName(fullName: string) {
    return this.update(async () => {
      const state = this.state();
      if (state.status !== 'authenticated') return false;
      const user = await firstValueFrom(this.http.patch<User>(this.api + '/users/me', { fullName }));
      if (state !== this.state() || user.id !== state.user.id) return false;
      this.state.set({ ...state, user });
      return true;
    });
  }

  changePassword(currentPassword: string, newPassword: string) {
    return this.update(async () => {
      const token = this.csrf;
      if (!token) return false;
      try {
        const response = await firstValueFrom(this.http.patch<void>(this.api + '/users/me/password',
          { currentPassword, newPassword }, { observe: 'response' }));
        if (response.status !== 204) throw new Error('Unconfirmed change');
        return this.expire(token);
      } catch (error) {
        // A lost response may follow a committed password change. Never replay it.
        if (token === this.csrf && (!(error instanceof HttpErrorResponse) ||
            ![400, 401, 403, 429].includes(error.status))) {
          this.generation++;
          this.state.set({ status: 'unknown' });
        }
        throw error;
      }
    });
  }

  logout() {
    return this.update(async () => {
      const token = this.csrf;
      if (!token) return false;
      await firstValueFrom(this.http.post<void>(this.base + '/logout', {}));
      return this.expire(token);
    });
  }
}
