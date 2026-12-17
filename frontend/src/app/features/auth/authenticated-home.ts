import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  imports: [RouterLink],
  styleUrl: './auth.css',
  template: `
    <main>
      <section>
        <a class="brand" routerLink="/" dir="ltr">THE COOK BOOK</a>
        @if (auth.user(); as user) {
          <h1>שלום, <bdi>{{ user.fullName }}</bdi></h1>
          <p>התחברתם לספר המתכונים האישי שלכם.</p>
          <p><a routerLink="/app/profile">הפרופיל שלי</a></p>
          @if (failed()) {
            <p role="alert">לא התקבל אישור להתנתקות. נסו שוב או רעננו את הדף לבדיקת החיבור.</p>
          }
          <button type="button" [disabled]="auth.busy()" (click)="logout()">
            {{ auth.busy() ? 'מתנתקים…' : 'התנתקות' }}
          </button>
        }
      </section>
    </main>`,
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
