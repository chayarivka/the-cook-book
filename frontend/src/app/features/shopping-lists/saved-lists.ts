import { Component, computed, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { Subscription } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { confirmDelete } from '../../shared/confirm-delete';
import { UiState } from '../../shared/ui-state/ui-state';
import { ShoppingListsService, Summary } from './shopping-lists.service';

@Component({
  imports: [DatePipe, RouterLink, MatButton, UiState],
  styleUrl: './shopping.css',
  template: `
    @if (current()) {
      <div class="row">
        <h1>רשימות הקניות שלי</h1>
        <a matButton="filled" routerLink="new">רשימה חדשה</a>
      </div>
      @if (notice()) { <app-ui-state [kind]="warning() ? 'error' : 'success'">{{ notice() }}</app-ui-state> }
      @if (failed()) {
        <app-ui-state kind="error">לא ניתן לטעון את הרשימות.
          <button matButton="filled" (click)="load()">ניסיון נוסף</button>
        </app-ui-state>
      } @else if (lists(); as rows) {
        <ul class="paper" role="list">
          @for (list of rows; track list.id) {
            <li class="row saved-list">
              <a class="action-link" [routerLink]="[list.id]"><bdi>{{ list.name }}</bdi></a>
              <small>עדכון אחרון <time dir="ltr" [attr.datetime]="list.updatedAt">{{ list.updatedAt | date:'dd/MM/yyyy HH:mm' }}</time></small>
              <button class="link" [disabled]="busy()" [attr.aria-label]="'מחיקת רשימה ' + list.name"
                (click)="remove(list)">מחיקה</button>
            </li>
          } @empty {
            <app-ui-state kind="empty">עדיין אין רשימות שמורות. אפשר להתחיל ממתכונים או להוסיף מצרכים ידנית.</app-ui-state>
          }
        </ul>
      } @else { <app-ui-state kind="loading">טוענים רשימות…</app-ui-state> }
    }
  `,
})
export class SavedLists {
  private readonly api = inject(ShoppingListsService);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  private readonly session = this.auth.csrf;
  readonly current = computed(() => !!this.session && this.session === this.auth.csrf);
  readonly lists = signal<Summary[] | null>(null);
  readonly failed = signal(false);
  readonly busy = signal(false);
  readonly warning = signal(false);
  readonly notice = signal('');
  private readonly requests = new Subscription();
  private confirmation?: ReturnType<typeof confirmDelete>;

  constructor() {
    effect(cleanup => {
      if (!this.current()) return;
      this.load();
      cleanup(() => {
        this.requests.unsubscribe();
        this.confirmation?.close();
        this.lists.set(null);
      });
    });
  }

  load() {
    this.lists.set(null);
    this.failed.set(false);
    this.requests.add(this.api.all().subscribe({
      next: rows => { if (this.current()) this.lists.set(rows); },
      error: () => this.failed.set(true),
    }));
  }

  remove(list: Summary) {
    if (!this.current() || this.busy()) return;
    this.busy.set(true);
    this.confirmation = confirmDelete(this.dialog, {
      title: 'מחיקת רשימה', subject: 'הרשימה', name: list.name, consequence: 'כל הפריטים יימחקו לצמיתות.',
    });
    this.requests.add(this.confirmation.afterClosed().subscribe(ok => {
      if (!ok || !this.current()) return this.busy.set(false);
      this.requests.add(this.api.delete(list).subscribe({
        next: () => {
          if (!this.current()) return;
          this.lists.update(rows => rows?.filter(row => row.id !== list.id) ?? null);
          this.warning.set(false);
          this.notice.set('הרשימה נמחקה.');
          this.busy.set(false);
        },
        error: error => {
          if (!this.current()) return;
          this.warning.set(true);
          this.notice.set(error.status === 409 ? 'הרשימה השתנתה. יש לבדוק את העדכון לפני מחיקה.'
            : 'המחיקה לא אושרה. יש לבדוק את הרשימות השמורות.');
          this.busy.set(false);
          this.load();
        },
      }));
    }));
  }
}
