import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-account-sheet',
  imports: [RouterLink],
  template: `
    <main class="account grid place-items-center">
      <div class="sheet grid">
        <div class="cover grid place-content-center">
          <a class="brand" [routerLink]="back()" lang="en" dir="ltr">THE COOK BOOK</a>
          <p class="slogan hidden sm:block">לכל מתכון יש סיפור</p>
        </div>
        <section class="self-center"><ng-content /></section>
      </div>
    </main>
  `,
})
export class AccountSheet {
  readonly back = input.required<'/' | '/app'>();
}
