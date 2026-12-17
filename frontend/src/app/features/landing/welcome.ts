import { BrandLogo } from '../../shared/brand-logo';
import { PublicActions } from '../../shared/public-actions';
import { AuthService } from '../../core/auth/auth.service';
import { MatButton } from '@angular/material/button';
import { UiState } from '../../shared/ui-state/ui-state';
import { RouterLink } from '@angular/router';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HealthService } from '../../core/health.service';

@Component({
  imports: [RouterLink, MatButton, UiState, BrandLogo, PublicActions],
  selector: 'app-welcome',
  templateUrl: './welcome.html',
  styleUrl: './welcome.css',
})
export class Welcome {
  readonly auth = inject(AuthService);
  readonly status = toSignal(inject(HealthService).check(), { requireSync: true });
}
