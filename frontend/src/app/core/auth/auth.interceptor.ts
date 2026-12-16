import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { tap } from 'rxjs';
import { API_BASE_URL } from '../api-base-url';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const api = new URL(inject(API_BASE_URL), document.baseURI);
  const target = new URL(request.url, document.baseURI);
  const prefix = api.pathname.replace(/\/$/, '') + '/';
  if (target.origin !== api.origin || !target.pathname.startsWith(prefix)) return next(request);

  const path = target.pathname.slice(prefix.length);
  const auth = inject(AuthService);
  const router = inject(Router);
  const token = ['auth/login', 'auth/register', 'auth/me', 'health'].includes(path) ? null : auth.csrf;
  const write = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
  return next(request.clone({
    withCredentials: true,
    redirect: 'error',
    setHeaders: token && write ? { 'X-CSRF-Token': token } : {},
  })).pipe(tap({ error: error => {
    if (token && error instanceof HttpErrorResponse && error.status === 401 && auth.expire(token)) {
      void router.navigateByUrl('/login', { replaceUrl: true, state: { expired: true } });
    }
  }}));
};
