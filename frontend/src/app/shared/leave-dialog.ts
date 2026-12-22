import { Component } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog, MatDialogClose, MatDialogTitle } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

@Component({
  imports: [MatButton, MatDialogClose, MatDialogTitle],
  template: `
    <h2 mat-dialog-title>יש שינויים שלא נשמרו</h2>
    <p id="leave-note">יציאה מהעמוד תגרום לאובדן השינויים שביצעתם.</p>
    <div class="flex flex-wrap gap-2">
      <button matButton="filled" [mat-dialog-close]="false">המשך עריכה</button>
      <button matButton="filled" [mat-dialog-close]="true">יציאה ללא שמירה</button>
    </div>`,
  styles: [`
    :host { background:var(--paper); color:var(--ink); padding:var(--space-lg); overflow:auto; }
    h2[mat-dialog-title] { padding:0; margin:0; color:inherit; font:var(--bold) 1.625rem var(--heading); }
    .flex { margin-top:var(--gap); }
  `],
})
class LeaveDialog {}

export async function confirmLeave(dialog: MatDialog) {
  const ref = dialog.open(LeaveDialog, { id: 'leave-recipe', direction: 'rtl', closeOnNavigation: false,
    ariaDescribedBy: 'leave-note', width: '28rem', maxWidth: '92vw', autoFocus: 'first-tabbable' });
  return (await firstValueFrom(ref.afterClosed())) === true;
}
