import { UnsavedChanges } from '../core/unsaved-changes';
import { Component, effect, ElementRef, inject, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { NavigationEnd, NavigationSkipped, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../core/auth/auth.service';
import { BrandLogo } from '../shared/brand-logo';
import { PublicActions } from '../shared/public-actions';
import { UiState } from '../shared/ui-state/ui-state';

@Component({
  selector: 'app-header',
  imports: [BrandLogo, PublicActions, UiState, MatButton, RouterLink, RouterLinkActive],
  templateUrl: './app-header.html',
  styleUrl: './app-header.css',
})
export class AppHeader {
  readonly auth = inject(AuthService);
  private readonly drafts = inject(UnsavedChanges);
  readonly router = inject(Router);
  private readonly toggle = viewChild.required<ElementRef<HTMLButtonElement>>('toggle');
  private readonly navigation = viewChild.required<ElementRef<HTMLElement>>('navigation');
  private readonly home = viewChild.required<ElementRef<HTMLAnchorElement>>('home');
  readonly open = signal(false);
  readonly failed = linkedSignal({ source: this.auth.user, computation: () => false });
  readonly signingOut = signal(false);

  constructor() {
    effect(() => {
      this.auth.status();
      untracked(() => this.closeMenu(true));
    });
    this.router.events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event instanceof NavigationSkipped) this.closeMenu();
      if (event instanceof NavigationEnd) this.open.set(false);
    });
  }

  closeMenu(replacingLinks = false) {
    if (!this.open() && !replacingLinks) return;
    const nav = this.navigation().nativeElement;
    if (nav.contains(nav.ownerDocument.activeElement)) {
      const toggle = this.toggle().nativeElement;
      toggle.focus();
      // The mobile toggle is hidden at desktop widths.
      if (nav.contains(nav.ownerDocument.activeElement)) this.home().nativeElement.focus();
    }
    this.open.set(false);
  }

  async logout() {
    if (this.auth.busy()) return;
    const session = this.auth.csrf;
    if (this.drafts.confirm && !await this.drafts.confirm()) return;
    if (this.auth.busy() || session !== this.auth.csrf) return;
    this.failed.set(false);
    // Move focus before the pending request disables the logout button.
    this.closeMenu(true);
    this.signingOut.set(true);
    try {
      if (await this.auth.logout()) {
        await this.router.navigateByUrl('/login', { replaceUrl: true, state: { loggedOut: true } });
      }
    } catch {
      this.failed.set(true);
    } finally {
      this.signingOut.set(false);
    }
  }
}
