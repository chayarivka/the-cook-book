import { Component } from '@angular/core';

@Component({
  selector: 'app-account-sheet',
  template: `
    <div class="account grid place-items-center">
      <div class="sheet grid">
        <div class="cover hidden place-content-center" aria-hidden="true"><span class="book"></span></div>
        <section class="self-center"><ng-content /></section>
      </div>
    </div>
  `,
})
export class AccountSheet {}
