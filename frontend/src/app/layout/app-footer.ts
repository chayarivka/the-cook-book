import { Component } from '@angular/core';

@Component({
  selector: 'app-footer',
  template: `
    <footer class="flex flex-wrap items-center justify-center gap-4">
      <span>לכל מתכון יש סיפור</span>
      <small dir="ltr" lang="en">© {{ year }} THE COOK BOOK</small>
    </footer>
  `,
  styles: [`
    footer { background: var(--olive); color: var(--cream); padding: var(--gap) var(--gutter);
      border-top: 1px solid var(--gold); }
    span { font-family: var(--heading); font-weight: var(--bold); }
    small { margin: 0; font-family: var(--brand); }
  `],
})
export class AppFooter {
  readonly year = new Date().getFullYear();
}
