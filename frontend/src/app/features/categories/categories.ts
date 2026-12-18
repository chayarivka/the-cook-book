import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { UiState } from '../../shared/ui-state/ui-state';
import { CategoriesService, Category } from './categories.service';
import { CategoryDeleteDialog } from './category-delete-dialog';

function clean(value: string) {
  return value.trim().replace(/\s+/gu, ' ');
}

@Component({
  imports: [ReactiveFormsModule, MatButton, NgTemplateOutlet, UiState],
  templateUrl: './categories.html',
  styleUrl: './categories.css',
})
export class Categories {
  private readonly api = inject(CategoriesService);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly dialog = inject(MatDialog);
  private confirmation?: MatDialogRef<CategoryDeleteDialog>;
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('input');
  private readonly session = this.auth.csrf;
  readonly current = computed(() => !!this.session && this.session === this.auth.csrf);
  readonly items = signal<Category[]>([]);
  readonly editing = signal<Category | null>(null);
  readonly pending = signal('');
  readonly success = signal('');
  readonly error = signal('');
  readonly refreshNeeded = signal(false);
  readonly busy = computed(() => !!this.pending() || this.auth.busy() || !this.current());
  readonly actionsDisabled = computed(() => this.busy() || !!this.editing() || this.refreshNeeded());
  readonly name = new FormControl('', { nonNullable: true, validators: control => {
    const value = clean(control.value);
    if (/[\p{Cc}\p{Cs}]/u.test(control.value)) return { message: 'שם הקטגוריה מכיל תווים לא תקינים.' };
    if (!value) return { message: 'יש להזין שם קטגוריה.' };
    return Array.from(value).length > 80 ? { message: 'שם הקטגוריה יכול להכיל עד 80 תווים.' } : null;
  } });

  constructor() {
    this.destroy.onDestroy(() => this.confirmation?.close());
    effect(() => {
      if (!this.current()) {
        this.confirmation?.close();
        this.items.set([]);
        this.pending.set('');
        this.error.set('');
        this.success.set('');
        this.resetEditor();
      }
    });
    this.load();
  }

  load() {
    // A confirmed write still needs its GET while a logout is pending.
    if (this.pending() || !this.current()) return;
    this.pending.set('טוענים את הקטגוריות…');
    this.error.set('');
    this.api.list().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: rows => {
        if (!this.current()) return;
        this.items.set(rows);
        this.pending.set('');
        this.refreshNeeded.set(false);
      },
      error: () => {
        if (!this.current()) return;
        this.pending.set('');
        this.error.set('לא ניתן לטעון את הקטגוריות. נסו שוב.');
        this.refreshNeeded.set(true);
      },
    });
  }

  edit(row: Category | null) {
    if (this.busy() || row?.isDefault) return;
    this.success.set('');
    this.error.set('');
    this.resetEditor(row);
    this.focusInput();
  }

  private resetEditor(row: Category | null = null) {
    this.editing.set(row);
    this.name.reset(row?.name ?? '');
  }

  private focusInput() {
    afterNextRender(() => this.input()?.nativeElement.focus(), { injector: this.injector });
  }

  save() {
    if (this.busy() || this.refreshNeeded()) return;
    this.name.markAsTouched();
    if (this.name.invalid) return;
    const row = this.editing();
    const name = clean(this.name.value);
    if (row?.name === name) return this.edit(null);
    if (row) this.write(this.api.rename(row.id, name), 'שם הקטגוריה עודכן בהצלחה.');
    else this.write(this.api.create(name), 'הקטגוריה נוספה בהצלחה.');
  }

  confirm(row: Category) {
    if (this.actionsDisabled() || row.isDefault || this.confirmation) return;
    this.confirmation = this.dialog.open(CategoryDeleteDialog, {
      data: row.name, direction: 'rtl', ariaDescribedBy: 'delete-description',
      width: '28rem', maxWidth: '92vw', maxHeight: '90dvh', autoFocus: 'first-tabbable',
    });
    this.confirmation.afterClosed().pipe(takeUntilDestroyed(this.destroy)).subscribe(confirmed => {
      this.confirmation = undefined;
      if (confirmed && !this.busy()) {
        this.write(this.api.remove(row.id), 'הקטגוריה נמחקה. המתכונים הועברו לקטגוריה „ללא קטגוריה”.');
      }
    });
  }

  private write(request: Observable<unknown>, message: string) {
    this.pending.set('שומרים את השינויים…');
    this.success.set('');
    this.error.set('');
    request.pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => {
        if (!this.current()) return;
        this.pending.set('');
        this.success.set(message);
        this.resetEditor();
        this.load();
        this.focusInput();
      },
      error: (response: HttpErrorResponse) => {
        if (!this.current()) return;
        this.pending.set('');
        if (response.status === 409 && response.error?.error === 'Category already exists') {
          this.name.setErrors({ message: 'כבר קיימת קטגוריה בשם זה.' });
          this.focusInput();
          return;
        }
        if (response.status === 400) {
          this.error.set('יש להזין שם קטגוריה תקין.');
          return;
        }
        this.refreshNeeded.set(true);
        if (response.status === 409 && response.error?.error === 'Protected category') {
          this.error.set('לא ניתן לשנות או למחוק את קטגוריית ברירת המחדל.');
        } else if (response.status === 409 || response.status === 404) {
          this.error.set('הקטגוריה השתנתה או אינה זמינה עוד. רעננו את הרשימה.');
        } else if (response.status === 403) {
          this.error.set('אין הרשאה לפעולה. רעננו את הדף.');
        } else if (response.error?.error === 'Default category unavailable') {
          this.error.set('קטגוריית ברירת המחדל אינה זמינה. המחיקה בוטלה.');
        } else {
          this.error.set('לא התקבל אישור לשינוי. רעננו את הרשימה לבדיקת המצב.');
        }
        this.resetEditor();
      },
    });
  }
}
