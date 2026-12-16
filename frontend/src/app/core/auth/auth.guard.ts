import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';

export const authGuard = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.restore();
  if (auth.user()) return true;
  return router.createUrlTree(['/login'], {
    queryParams: auth.status() === 'error' ? { verification: 'failed' } : {},
  });
};
