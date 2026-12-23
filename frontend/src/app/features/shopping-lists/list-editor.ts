import { Component, computed, DestroyRef, effect, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, Subscription } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { UnsavedChanges } from '../../core/unsaved-changes';
import { clean, displayNameError } from '../../shared/display-name';
import { confirmLeave } from '../../shared/leave-dialog';
import { confirmDelete } from '../../shared/confirm-delete';
import { UiState } from '../../shared/ui-state/ui-state';
import { IngredientName } from '../recipes/ingredient-name';
import { MeasurementFields } from '../recipes/measurement-fields';
import { ingredient } from '../recipes/recipe-form.model';
import { positive } from '../recipes/positive';
import { Line, units } from '../recipes/recipes.service';
import { RecipeSelector } from './recipe-selector';
import { Item, List, Selection, ShoppingListsService, Summary } from './shopping-lists.service';

type Panel = 'recipes' | 'manual' | 'quantity' | 'rename';
type Row = Item & { excluded?: boolean };

@Component({
  imports: [ReactiveFormsModule, RouterLink, MatButton, UiState, IngredientName, RecipeSelector, MeasurementFields],
  templateUrl: './list-editor.html',
  styleUrl: './shopping.css',
})
export class ListEditor {
  private readonly api = inject(ShoppingListsService);
  private readonly auth = inject(AuthService);
  private readonly session = this.auth.csrf;
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly selector = viewChild(RecipeSelector);
  private confirmation?: ReturnType<typeof confirmDelete>;
  private requests = new Subscription();
  private nextId = -1;
  private leaving = false;
  private completed = false;
  readonly current = computed(() => !!this.session && this.session === this.auth.csrf);
  readonly id = signal<number | null>(null);
  readonly saved = signal<List | null>(null);
  readonly rows = signal<Row[]>([]);
  readonly purchased = computed(() => this.rows().filter(row => row.isPurchased).length);
  readonly included = computed(() => this.rows().filter(row => !row.excluded));
  readonly name = new FormControl('', { nonNullable: true, validators: c => displayNameError(c.value, 120, 'שם הרשימה') });
  readonly units = units;
  line = ingredient();
  editing?: Row;
  readonly panel = signal<Panel | null>(null);
  readonly draft = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly recovery = signal<'read' | 'review' | null>(null);
  readonly candidates = signal<Summary[]>([]);
  readonly missing = signal(false);

  constructor() {
    const guard = inject(UnsavedChanges);
    const confirm = () => this.confirm();
    guard.confirm = confirm;
    inject(DestroyRef).onDestroy(() => {
      this.clear();
      if (guard.confirm === confirm) guard.confirm = undefined;
    });
    inject(ActivatedRoute).paramMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.clear();
      if (!this.current()) return;
      const key = params.get('id');
      if (key === null) return this.panel.set('recipes');
      if (!positive(key)) return this.missing.set(true);
      this.id.set(Number(key));
      this.read();
    });
    effect(cleanup => {
      if (!this.current()) return this.clear();
      const unload = (event: BeforeUnloadEvent) => {
        if (this.busy() || this.dirty()) { event.preventDefault(); event.returnValue = true; }
      };
      window.addEventListener('beforeunload', unload);
      cleanup(() => window.removeEventListener('beforeunload', unload));
    });
  }

  private clear() {
    this.requests.unsubscribe();
    this.requests = new Subscription();
    this.confirmation?.close();
    this.dialog.getDialogById('leave-recipe')?.close();
    this.saved.set(null);
    this.id.set(null);
    this.rows.set([]);
    this.draft.set(false);
    this.completed = false;
    this.busy.set(false);
    this.missing.set(false);
    this.recovery.set(null);
    this.candidates.set([]);
    this.name.reset();
    this.closePanel(false);
  }

  private dirty() {
    return !this.completed && (this.draft() || this.name.dirty || this.line.dirty ||
      !!this.selector()?.selected().size || !!this.recovery());
  }

  private async confirm() {
    if (!this.current()) return true;
    if (this.busy() || this.leaving) return false;
    if (!this.dirty()) return true;
    this.leaving = true;
    try { return await confirmLeave(this.dialog) || !this.current(); }
    finally { this.leaving = false; }
  }

  private focus(selector: string) {
    requestAnimationFrame(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus());
  }

  open(panel: Panel, row?: Row) {
    this.error.set('');
    this.message.set('');
    this.editing = row;
    this.line = ingredient(row);
    if (panel === 'rename') this.name.reset(this.saved()!.name);
    this.panel.set(panel);
    this.focus(panel === 'rename' ? '#list-name' : '.panel input, .panel button');
  }

  closePanel(restoreFocus = true) {
    const panel = this.panel();
    if (restoreFocus && panel) {
      this.focus(this.editing ? '#open-quantity-' + this.editing.id : '#open-' + panel);
    }
    this.panel.set(null);
    this.editing = undefined;
    this.line = ingredient();
    if (this.saved()) this.name.reset(this.saved()!.name);
    this.error.set('');
    this.message.set('');
  }

  private accept(list: List) {
    this.saved.set(list);
    this.rows.set(list.items);
  }

  read() {
    if (this.busy() || !this.current()) return;
    const id = this.id();
    this.busy.set(true);
    const read: Observable<List | Summary[]> = id ? this.api.get(id) : this.api.all();
    this.requests.add(read.subscribe({
      next: data => {
        if (!this.current()) return;
        this.busy.set(false);
        if (Array.isArray(data)) this.candidates.set(data);
        else if (data.id === id) this.accept(data);
        else return this.error.set('לא ניתן לאמת את הרשימה.');
        if (this.recovery()) {
          this.recovery.set('review');
          this.focus('.review button');
        }
        else this.error.set('');
      },
      error: e => {
        if (!this.current()) return;
        this.busy.set(false);
        if (e.status === 404) this.missing.set(true);
        else this.error.set('לא ניתן לטעון את הנתונים. נסו שוב.');
      },
    }));
  }

  resume() {
    this.recovery.set(null);
    this.candidates.set([]);
    this.error.set('');
    if (this.editing && !this.rows().some(row => row.id === this.editing!.id)) {
      this.error.set('הפריט כבר לא ברשימה. אפשר להוסיף אותו כפריט ידני.');
      this.panel.set('manual');
      this.editing = undefined;
    }
  }

  private write(request: Observable<List>, action: string) {
    if (this.busy() || !this.current() || this.recovery() || this.missing()) return;
    const id = this.id();
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    const recover = (conflict: boolean) => {
      this.busy.set(false);
      this.error.set(action + (conflict ? ' — הרשימה השתנתה במקביל.' : ' — הפעולה לא אושרה. ייתכן שכבר נשמרה.'));
      this.recovery.set('read');
      this.read();
    };
    this.requests.add(request.subscribe({
      next: list => {
        if (!this.current()) return;
        if (!list || !positive(String(list.id)) || !Array.isArray(list.items) || !list.updatedAt ||
          (id && (id !== list.id || list.updatedAt <= this.saved()!.updatedAt))) return recover(false);
        this.busy.set(false);
        this.accept(list);
        this.closePanel();
        this.message.set('השינויים נשמרו.');
        if (!id) {
          this.completed = true;
          void this.router.navigate(['/app/shopping-lists', list.id], { replaceUrl: true });
        }
      },
      error: e => {
        if (!this.current()) return;
        this.busy.set(false);
        if (e.status === 422) this.error.set('הכמות גדולה מדי או שהשינוי קטן מדי לדיוק של ארבע ספרות אחרי הנקודה.');
        else if ([400, 403, 413, 415].includes(e.status)) this.error.set('השמירה נדחתה. בדקו את הנתונים ואת גודל הרשימה.');
        else recover(e.status === 409);
      },
    }));
  }

  choose(recipes: Selection[]) {
    const saved = this.saved();
    if (saved) return this.write(this.api.append(saved, recipes), 'הוספת מתכונים');
    if (this.busy() || !this.current()) return;
    this.busy.set(true);
    this.error.set('');
    this.requests.add(this.api.preview(recipes).subscribe({
      next: preview => {
        if (!this.current()) return;
        this.busy.set(false);
        this.start(preview.items);
      },
      error: e => {
        this.busy.set(false);
        this.error.set(e.status === 422 ? 'הכמויות מחוץ לטווח הנתמך. שנו את מספר המנות.'
          : 'לא ניתן להפיק רשימה. בדקו שהמתכונים זמינים ונסו שוב.');
      },
    }));
  }

  private draftRow(line: Line): Row {
    return { ...line, id: this.nextId--, isPurchased: false };
  }

  start(items: Line[]) {
    this.rows.set(items.map(item => this.draftRow(item)));
    this.closePanel(false);
    this.draft.set(true);
    this.focus('#list-name');
  }

  saveName() {
    this.name.markAsTouched();
    if (this.name.invalid) return this.focus('#list-name');
    const name = clean(this.name.value);
    const saved = this.saved();
    if (saved) return this.write(this.api.rename(saved, name), 'שינוי שם');
    const items = this.included().map(({ name, quantity, unit }) => ({ name, quantity, unit }));
    if (items.length > 5000) return this.error.set('ניתן לשמור עד 5,000 פריטים. סמנו פריטים שאינם דרושים.');
    this.write(this.api.create(name, items), 'יצירת רשימה');
  }

  saveLine() {
    this.line.markAllAsTouched();
    if (this.line.invalid) return this.focus('.panel [aria-invalid=true]');
    const { name, quantity, unit } = this.line.getRawValue();
    const line: Line = { name: clean(name), quantity, unit: unit! };
    const saved = this.saved();
    const row = this.editing;
    if (saved) {
      if (row) this.write(this.api.change(saved, row.id, { quantity: quantity! }), 'עריכת כמות');
      else this.write(this.api.add(saved, line), 'הוספת פריט');
      return;
    }
    if (row) this.replace(row, { ...row, quantity });
    else this.rows.update(rows => [...rows, this.draftRow(line)]);
    this.closePanel();
  }

  replace(row: Row, next: Row) { this.rows.update(rows => rows.map(item => item.id === row.id ? next : item)); }
  exclude(row: Row) { this.replace(row, { ...row, excluded: !row.excluded }); }

  purchase(row: Row, box: HTMLInputElement) {
    box.checked = row.isPurchased;
    this.write(this.api.change(this.saved()!, row.id, { isPurchased: !row.isPurchased }), (row.isPurchased ? 'ביטול רכישה של ' : 'סימון רכישה של ') + row.name);
  }

  remove(row: Row) {
    if (this.busy() || !this.current()) return;
    this.confirmation = confirmDelete(this.dialog, {
      title: 'הסרת פריט', subject: 'הפריט', name: row.name, consequence: 'הפריט יוסר מהרשימה השמורה.',
    });
    this.requests.add(this.confirmation.afterClosed().subscribe(ok => {
      if (ok && this.current()) this.write(this.api.change(this.saved()!, row.id, null), 'הסרת ' + row.name);
    }));
  }
}
