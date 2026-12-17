import { Component, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth/auth.service';
import { AppHeader } from './layout/app-header';
import { AppFooter } from './layout/app-footer';

@Component({
  selector: 'app-root',
  imports: [AppHeader, RouterOutlet, AppFooter],
  template: `
    <a class="skip" href="#content" (click)="$event.preventDefault(); content.focus()">דילוג לתוכן הראשי</a>
    <app-header />
    <main [class.navigating]="router.currentNavigation()" #content id="content" tabindex="-1">
      <router-outlet (activate)="onActivate(content)" />
    </main>
    <app-footer />
  `,
  styles: [`
    :host { display: flex; flex-direction: column; min-height: 100svh; }
    main { flex: 1; display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr); }
    router-outlet { display: none; }
    main.navigating:has(> router-outlet:only-child) + app-footer { visibility: hidden; }
    .skip { position: absolute; inset: var(--gap) var(--gap) auto auto; z-index: 1;
      background: var(--paper); padding: var(--gap); transform: translateY(-200%); }
    .skip:focus { transform: none; }
  `],
})
export class App {
  protected readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private initial = true;

  onActivate(content: HTMLElement) {
    if (!this.initial) {
      content.focus();
      return;
    }
    this.initial = false;
    // A protected initial route already awaited the guard. Keep public routes nonblocking.
    if (this.auth.status() === 'unknown') void this.auth.restore();
  }
}
