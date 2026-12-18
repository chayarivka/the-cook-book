import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogClose, MatDialogTitle } from '@angular/material/dialog';

@Component({
  imports: [MatButton, MatDialogTitle, MatDialogClose],
  template: `
    <h2 mat-dialog-title>מחיקת קטגוריה</h2>
    <div id="delete-description">
      <p>האם למחוק את הקטגוריה „<bdi>{{ name }}</bdi>”?</p>
      <p>כל המתכונים בקטגוריה זו יועברו לקטגוריה „ללא קטגוריה”. המתכונים עצמם לא יימחקו.</p>
    </div>
    <div class="flex flex-wrap gap-4">
      <button matButton="filled" [mat-dialog-close]="false">ביטול</button>
      <button matButton="filled" class="delete" [mat-dialog-close]="true">מחיקת הקטגוריה</button>
    </div>
  `,
  styles: [`
    :host { display: block; background: var(--paper); color: var(--ink); padding: var(--space-lg);
      overflow-wrap: anywhere; overflow-y: auto; }
    h2[mat-dialog-title] { padding: 0; margin: 0; font: var(--bold) 1.625rem/1.3 var(--heading); }
    h2::before { display: none; }
    .flex { margin-top: var(--space-lg); }
    .delete { --action: var(--error); }
  `],
})
export class CategoryDeleteDialog {
  readonly name = inject<string>(MAT_DIALOG_DATA);
}
