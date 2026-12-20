import { AccountSheet } from '../../shared/account-sheet';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  imports: [AccountSheet, RouterLink],
  template: `
    <app-account-sheet>
      @if (auth.user(); as user) {
        <h1>שלום, <bdi>{{ user.fullName }}</bdi></h1>
        <p>התחברתם לספר המתכונים האישי שלכם.</p>
        <p><a class="action-link" routerLink="/app/recipes">המתכונים שלי</a></p>
        <p><a class="action-link" routerLink="/app/recipes/new">הוספת מתכון</a></p>
        <p><a class="action-link" routerLink="/app/categories">הקטגוריות שלי</a></p>
        <p><a class="action-link" routerLink="/app/profile">הפרופיל שלי</a></p>
      }
    </app-account-sheet>
  `,
})
export class AuthenticatedHome {
  readonly auth = inject(AuthService);
}
