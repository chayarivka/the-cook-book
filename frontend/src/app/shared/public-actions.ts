import { Component } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'app-public-actions',
  imports: [MatButton, RouterLink, RouterLinkActive],
  host: { class: 'flex flex-wrap justify-center gap-4' },
  template: `
    <a matButton="filled" routerLink="/login" routerLinkActive="current"
       ariaCurrentWhenActive="page">התחברות</a>
    <a matButton="filled" routerLink="/register" routerLinkActive="current"
       ariaCurrentWhenActive="page" class="outlined">הרשמה</a>
  `,
})
export class PublicActions {}
