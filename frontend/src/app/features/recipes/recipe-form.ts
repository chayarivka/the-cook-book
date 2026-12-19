import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { FormArray, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatDialog, MatDialogClose, MatDialogTitle } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, forkJoin, of, Subject, takeUntil } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { UnsavedChanges } from '../../core/unsaved-changes';
import { UiState } from '../../shared/ui-state/ui-state';
import { CategoriesService, Category } from '../categories/categories.service';
import { IngredientName } from './ingredient-name';
import { RecipeImage } from './recipe-image';
import { editor, fieldErrors, ingredient, maxRows, payload, positive, step, syncUnit } from './recipe-form.model';
import { Detail, difficulties, foods, RecipesService, units } from './recipes.service';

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

@Component({
  imports: [ReactiveFormsModule, MatButton, NgTemplateOutlet, RouterLink, UiState, IngredientName, RecipeImage],
  templateUrl: './recipe-form.html',
  styleUrl: './recipe-form.css',
})
export class RecipeForm {
  private readonly auth = inject(AuthService);
  private readonly session = this.auth.csrf;
  readonly current = computed(() => !!this.session && this.session === this.auth.csrf);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly drafts = inject(UnsavedChanges);
  private readonly dialog = inject(MatDialog);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly categories = inject(CategoriesService);
  private readonly api = inject(RecipesService);
  private readonly stop = new Subject<void>();
  private version = 0;
  private baseline = '';
  private confirming = false;
  private readonly navigating = signal(false);
  createdHere = false;
  invalidId = false;
  readonly image = viewChild(RecipeImage);
  readonly options = signal<Category[]>([]);
  readonly id = signal<number | null>(null);
  readonly existing = signal<number | null>(null);
  readonly loading = signal(false);
  readonly ready = signal(false);
  readonly pending = signal('');
  readonly error = signal('');
  readonly success = signal('');
  readonly announcement = signal('');
  readonly uncertain = signal(false);
  readonly recovery = signal(false);
  readonly conflict = signal(false);
  readonly busy = computed(() => !!this.pending() || this.navigating() || !!this.image()?.checking() || this.auth.busy() || !this.current());
  readonly difficulties = Object.entries(difficulties);
  readonly foods = Object.entries(foods);
  readonly units = Object.entries(units);
  readonly maxRows = maxRows;
  readonly syncUnit = syncUnit;
  form = editor();
  get fields() { return this.form.controls; }

  constructor() {
    this.drafts.confirm = () => this.confirm();
    inject(DestroyRef).onDestroy(() => {
      this.clear();
      this.drafts.confirm = undefined;
    });
    effect(() => { if (!this.current()) this.clear(); });
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.clear();
      const key = params.get('id');
      this.invalidId = key !== null && !positive(key);
      if (this.invalidId) return this.error.set('המתכון אינו זמין.');
      this.id.set(key ? Number(key) : null);
      this.load();
    });
    effect(onCleanup => {
      if (!this.current() || !this.ready()) return;
      const unload = (event: BeforeUnloadEvent) => {
        if (this.current() && (this.busy() || this.changed())) {
          event.preventDefault();
          event.returnValue = true;
        }
      };
      window.addEventListener('beforeunload', unload);
      onCleanup(() => window.removeEventListener('beforeunload', unload));
    });
  }

  private clear() {
    this.version++;
    this.stop.next();
    this.dialog.getDialogById('leave-recipe')?.close();
    this.image()?.reset();
    this.ready.set(false);
    this.loading.set(false);
    this.options.set([]);
    this.id.set(null);
    this.existing.set(null);
    this.uncertain.set(false);
    this.recovery.set(false);
    this.conflict.set(false);
    this.navigating.set(false);
    this.createdHere = false;
    this.form = editor();
    this.baseline = '';
    this.pending.set('');
    this.success.set('');
    this.error.set('');
    this.announcement.set('');
  }

  private changed() {
    return this.image()?.change() !== undefined ||
      (this.form.dirty && (this.form.invalid || JSON.stringify(payload(this.form)) !== this.baseline));
  }

  private async confirm() {
    if (!this.current()) return true;
    if (this.pending() || this.image()?.checking() || this.confirming) {
      this.announcement.set('יש להמתין לסיום הפעולה.');
      return false;
    }
    if (!this.changed()) return true;
    this.confirming = true;
    try {
      const dialog = this.dialog.open(LeaveDialog, { id: 'leave-recipe', direction: 'rtl', closeOnNavigation: false,
        ariaDescribedBy: 'leave-note', width: '28rem', maxWidth: '92vw', autoFocus: 'first-tabbable' });
      return (await firstValueFrom(dialog.afterClosed())) === true || !this.current();
    } finally { this.confirming = false; }
  }

  load() {
    if (!this.current() || this.loading() || this.ready() || this.invalidId) return;
    this.loading.set(true);
    this.error.set('');
    const id = this.id();
    forkJoin({ categories: this.categories.list(), recipe: id ? this.api.get(id) : of(undefined) })
      .pipe(takeUntil(this.stop)).subscribe({
        next: ({ categories, recipe }) => {
          if (!this.current()) return;
          this.loading.set(false);
          this.options.set(categories);
          if (!categories.length) return this.error.set('אין קטגוריות זמינות. יש לטעון את הרשימה מחדש.');
          this.hydrate(recipe);
          this.ready.set(true);
          if (this.router.lastSuccessfulNavigation()?.extras.state?.['saved']) this.success.set('המתכון נשמר בהצלחה.');
        },
        error: e => {
          if (!this.current()) return;
          this.loading.set(false);
          this.error.set(e.status === 404 ? 'המתכון אינו זמין.' : 'לא ניתן לטעון את פרטי המתכון. נסו שוב.');
        },
      });
  }

  private hydrate(recipe?: Detail) {
    const next = editor(recipe, this.options().find(c => c.isDefault)?.id);
    if (this.ready()) {
      // A confirmed save preserves row order and length. Keep focused controls alive.
      this.form.reset(next.getRawValue(), { emitEvent: false });
    } else {
      this.form = next;
      this.form.valueChanges.pipe(takeUntil(this.stop)).subscribe(() => this.success.set(''));
    }
    this.baseline = JSON.stringify(payload(this.form));
    this.existing.set(recipe?.hasImage ? recipe.id : null);
    this.checkCategory();
  }

  private checkCategory() {
    const field = this.fields.categoryId;
    if (field.value && !this.options().some(c => c.id === field.value)) {
      field.reset(null);
      field.markAsTouched();
      this.error.set('הקטגוריה אינה זמינה עוד. יש לבחור קטגוריה אחרת.');
    }
  }

  refreshCategories() {
    if (this.busy()) return;
    this.pending.set('טוענים קטגוריות…');
    this.categories.list().pipe(takeUntil(this.stop)).subscribe({
      next: rows => {
        if (!this.current()) return;
        this.options.set(rows);
        this.pending.set('');
        this.conflict.set(!rows.length);
        this.checkCategory();
      },
      error: () => { if (this.current()) { this.pending.set(''); this.error.set('טעינת הקטגוריות נכשלה.'); } },
    });
  }

  private focus(selector: string) {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }

  add(kind: 'steps' | 'ingredients') {
    const rows = this.fields[kind];
    if (this.busy() || rows.length >= maxRows) return;
    if (kind === 'steps') this.fields.steps.push(step());
    else this.fields.ingredients.push(ingredient());
    rows.markAsDirty();
    this.focus('#' + kind + (rows.length - 1));
  }

  remove(rows: FormArray, i: number, kind: string) {
    if (this.busy() || rows.length <= 1) return;
    rows.removeAt(i);
    rows.markAsDirty();
    this.focus('#' + kind + Math.min(i, rows.length - 1));
  }

  move(i: number, delta: number) {
    const rows = this.fields.steps;
    const to = i + delta;
    if (this.busy() || to < 0 || to >= rows.length) return;
    const row = rows.at(i);
    rows.removeAt(i);
    rows.insert(to, row);
    rows.markAsDirty();
    this.focus('#steps' + to);
    this.announcement.set('שלב ההכנה הועבר למקום ' + (to + 1) + ' מתוך ' + rows.length);
  }

  async save() {
    if (this.busy() || !this.ready() || this.uncertain()) return;
    const image = this.image()!;
    const file = image.change();
    this.error.set('');
    this.success.set('');
    if (image.error()) {
      this.error.set('יש לתקן את בחירת התמונה או לבטל אותה לפני שמירה.');
      this.focus('app-recipe-image button');
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('יש לתקן את השדות המסומנים.');
      this.focus('[aria-invalid=true], .ng-invalid:not(form):not(fieldset)');
      return;
    }
    const body = payload(this.form);
    const metadata = !this.id() || JSON.stringify(body) !== this.baseline;
    if (!metadata && file === undefined) {
      this.recovery.set(false);
      return this.createdHere ? this.finish() : this.success.set('אין שינויים לשמירה.');
    }
    const version = this.version;
    const active = () => this.current() && version === this.version;
    let uploading = false;
    try {
      if (metadata) {
        this.pending.set('שומרים את המתכון…');
        const id = this.id();
        const saved = await firstValueFrom(this.api.save(id, body).pipe(takeUntil(this.stop)));
        if (!active()) return;
        if (!saved || !positive(String(saved.id)) || (id && saved.id !== id)) throw new Error();
        this.createdHere ||= !id;
        this.id.set(saved.id);
        this.hydrate(saved);
        this.success.set('המתכון נשמר בהצלחה.');
      }
      if (file !== undefined) {
        uploading = true;
        if (this.auth.busy()) throw new Error();
        this.pending.set(file ? 'מעלים את התמונה…' : 'מסירים את התמונה…');
        const id = this.id()!;
        await firstValueFrom(this.api.changeImage(id, file).pipe(takeUntil(this.stop)));
        if (!active()) return;
        image.reset();
        // The destination loads its own authenticated preview after creation.
        if (!this.createdHere) {
          if (file && this.existing() === id) image.refresh();
          this.existing.set(file ? id : null);
        }
      }
      this.recovery.set(false);
      this.conflict.set(false);
      this.success.set('המתכון נשמר בהצלחה.');
    } catch (e) {
      if (!active()) return;
      const status = e instanceof HttpErrorResponse ? e.status : 0;
      if (uploading) {
        this.recovery.set(true);
        const rejected = [400, 403, 404, 409, 413, 415].includes(status) ||
          (e instanceof HttpErrorResponse && e.error?.error === 'Image processing busy');
        const reason = status === 413 ? 'התמונה גדולה מדי.' : status === 415 ? 'סוג הקובץ אינו נתמך.' :
          status === 400 ? 'התמונה אינה תקינה.' : status === 503 && rejected ? 'עיבוד התמונות עמוס כרגע.' : '';
        this.error.set((metadata ? 'המתכון נשמר. ' : '') + (rejected ?
          'שינוי התמונה נכשל. ' + reason : 'לא התקבל אישור לשינוי התמונה. בדקו את המצב לפני ניסיון נוסף.'));
      } else if (status === 400) {
        fieldErrors(this.form, (e as HttpErrorResponse).error?.issues);
        this.error.set('יש לבדוק את פרטי המתכון ולתקן את השדות המסומנים.');
        this.focus('[aria-invalid=true]');
      } else if (status === 404 || status === 409) {
        this.conflict.set(true);
        this.error.set('המתכון או הקטגוריה השתנו או אינם זמינים. יש לבדוק את הנתונים.');
      } else if ([403, 413, 415].includes(status)) {
        this.error.set(status === 403 ? 'אין הרשאה לשמירה. יש לבדוק את החיבור.' : 'יש לבדוק את גודל הבקשה ואת הפורמט.');
      } else {
        this.uncertain.set(true);
        this.error.set('לא התקבל אישור לשמירה. ייתכן שהמתכון נשמר. ' +
          (this.id() ? 'בדקו את המצב השמור לפני ניסיון נוסף.' : 'אין ליצור אותו שוב לפני בדיקה. לא התקבל מזהה ולכן השמירה נעולה.'));
      }
      if (uploading || status !== 400) this.focus('#feedback');
      return;
    } finally {
      if (active()) this.pending.set('');
    }
    if (this.createdHere) await this.finish(file !== undefined ? !!file : !!this.existing());
    else this.focus('#feedback');
  }

  async finish(hasImage = !!this.existing()) {
    if (!this.createdHere || this.busy() || this.changed()) return;
    this.navigating.set(true);
    const version = this.version;
    const ok = await this.router.navigate(['/app/recipes', this.id(), 'edit'],
      { replaceUrl: true, state: { saved: true } }).catch(() => false);
    if (this.current() && version === this.version) {
      this.navigating.set(false);
      if (!ok) {
        this.existing.set(hasImage ? this.id() : null);
        this.error.set('המתכון נשמר. המעבר לעריכה נכשל.');
      }
    }
  }

  checkSaved() {
    const id = this.id();
    if (!id || this.busy()) return;
    this.pending.set('בודקים את המתכון השמור…');
    this.api.get(id).pipe(takeUntil(this.stop)).subscribe({
      next: saved => {
        if (!this.current()) return;
        this.pending.set('');
        if (saved.hasImage && this.existing() === id) this.image()?.refresh();
        this.existing.set(saved.hasImage ? id : null);
        this.image()?.showStored.set(true);
        const same = JSON.stringify(payload(editor(saved))) === JSON.stringify(payload(this.form));
        this.uncertain.set(false);
        if (same) this.hydrate(saved);
        this.error.set(same ? '' : 'הגרסה השמורה שונה. שמירה נוספת תחליף אותה.');
        this.success.set(same ? 'פרטי המתכון שמורים.' : '');
      },
      error: () => { if (this.current()) { this.pending.set(''); this.error.set('בדיקת המתכון נכשלה.'); } },
    });
  }
}
