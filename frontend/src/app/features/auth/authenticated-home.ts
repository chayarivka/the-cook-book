import { MatButton } from '@angular/material/button';
import { AccountSheet } from '../../shared/account-sheet';
import { UiState } from '../../shared/ui-state/ui-state';
import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  imports: [AccountSheet, UiState, MatButton, RouterLink],
  template: `
    <app-account-sheet back="/">
      @if (auth.user(); as user) {
        <h1>שלום, <bdi>{{ user.fullName }}</bdi></h1>
        <p>התחברתם לספר המתכונים האישי שלכם.</p>
        <p><a routerLink="/app/profile">הפרופיל שלי</a></p>
        @if (failed()) {
          <app-ui-state kind="error">לא התקבל אישור להתנתקות. נסו שוב או רעננו את הדף לבדיקת החיבור.</app-ui-state>
        }
        <button matButton="filled" type="button" [disabled]="auth.busy()" (click)="logout()">
          {{ auth.busy() ? 'מתנתקים…' : 'התנתקות' }}
        </button>
      }
    </app-account-sheet>
  `,
})
export class AuthenticatedHome {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly failed = signal(false);

  async logout() {
    this.failed.set(false);
    try {
      if (await this.auth.logout()) {
        await this.router.navigateByUrl('/login', { replaceUrl: true, state: { loggedOut: true } });
      }
    } catch {
      this.failed.set(true);
    }
  }
}
