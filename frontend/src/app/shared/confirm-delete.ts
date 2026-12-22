import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogClose, MatDialogTitle } from '@angular/material/dialog';

@Component({
  imports: [MatButton, MatDialogTitle, MatDialogClose],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <div id="delete-description">
      <p>האם למחוק את {{ data.subject }} „<bdi>{{ data.name }}</bdi>”?</p>
      <p>{{ data.consequence }}</p>
    </div>
    <div class="flex flex-wrap gap-4">
      <button matButton="filled" [mat-dialog-close]="false">ביטול</button>
      <button matButton="filled" class="delete" [mat-dialog-close]="true">מחיקת {{ data.subject }}</button>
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
class ConfirmDelete {
  readonly data = inject<DeletePrompt>(MAT_DIALOG_DATA);
}

interface DeletePrompt { title: string; subject: string; name: string; consequence: string }

export function confirmDelete(dialog: MatDialog, data: DeletePrompt) {
  return dialog.open<ConfirmDelete, DeletePrompt, boolean>(ConfirmDelete, {
    data, direction: 'rtl', ariaDescribedBy: 'delete-description',
    width: '28rem', maxWidth: '92vw', maxHeight: '90dvh', autoFocus: 'first-tabbable',
  });
}
