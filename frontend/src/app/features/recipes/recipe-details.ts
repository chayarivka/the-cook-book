import { Component, computed, effect, ElementRef, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { formatQuantity, scaleQuantity } from './serving-calculator';
import { filter, map, Subscription } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { confirmDelete } from '../../shared/confirm-delete';
import { UiState } from '../../shared/ui-state/ui-state';
import { positive } from './positive';
import { FavoriteButton } from './favorite-button';
import { isolateMeasurements, RecipePdfService } from './recipe-pdf.service';
import { RecipeFacts } from './recipe-facts';
import { storedPhoto } from './recipe-photo';
import { Detail, recipeLabels, RecipesService, units } from './recipes.service';

@Component({
  imports: [ReactiveFormsModule, MatButton, RouterLink, UiState, RecipeFacts, FavoriteButton],
  templateUrl: './recipe-details.html',
  styleUrl: './recipe-details.css',
})
export class RecipeDetails {
  private readonly api = inject(RecipesService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  private readonly session = this.auth.csrf;
  private readonly key = toSignal(inject(ActivatedRoute).paramMap.pipe(map(p => p.get('id'))));
  private readonly attempt = signal(0);
  private requests = new Subscription();
  private confirmation?: ReturnType<typeof confirmDelete>;
  readonly current = computed(() => !!this.session && this.session === this.auth.csrf);
  readonly labels = recipeLabels;
  readonly recipe = signal<Detail | null>(null);
  readonly state = signal<'loading' | 'ready' | 'missing' | 'failed' | 'deleting' | 'uncertain' | 'deleted'>('loading');
  readonly disabled = computed(() => this.state() !== 'ready' || this.auth.busy() || !this.current());
  readonly units = units;
  readonly instructions = computed(() => this.recipe()?.steps.map(step => isolateMeasurements(step.instruction)));
  readonly description = computed(() => isolateMeasurements(this.recipe()?.description ?? ''));
  readonly servings = new FormControl('', {
    nonNullable: true,
    validators: control => positive(control.value) ? null : { servings: true },
  });
  readonly selected = toSignal(this.servings.valueChanges.pipe(
    filter(() => this.servings.valid), map(Number),
  ), { initialValue: 1 });
  readonly canIncrease = computed(() => positive(String(this.selected() + 1)));
  readonly ingredients = computed(() => {
    const item = this.recipe();
    if (!item || this.selected() === item.servings) return item?.ingredients ?? [];
    return item.ingredients.map(line => line.quantity === null ? line : {
      ...line, quantity: formatQuantity(scaleQuantity(line.quantity, item.servings, this.selected())),
    });
  });
  readonly photo = storedPhoto(computed(() => {
    const item = this.recipe();
    return item?.hasImage && this.current() ? item.id : null;
  }));

  private readonly pdf = inject(RecipePdfService);
  private readonly cover = viewChild<ElementRef<HTMLImageElement>>('cover');
  readonly exporting = signal(false);
  readonly exportNotice = signal('');

  async download() {
    const item = this.recipe();
    if (!item || this.exporting() || this.disabled() || this.servings.invalid || this.photo.loading()) return;
    const scope = this.requests;
    const servings = this.selected();
    let changed = false;
    const selection = this.servings.valueChanges.subscribe(() => changed = true);
    scope.add(selection);
    const active = () => !scope.closed && !this.router.currentNavigation() && this.matches(item.id)
      && this.recipe() === item && !this.disabled() && !changed
      && this.servings.valid && this.selected() === servings;
    this.exporting.set(true);
    this.exportNotice.set('');
    try {
      const pictured = await this.pdf.download(
        { ...item, servings, ingredients: this.ingredients() }, this.cover()?.nativeElement, active,
      );
      if (active()) this.exportNotice.set(item.hasImage && !pictured
        ? 'הקובץ נוצר ללא התמונה שלא הייתה זמינה.' : 'קובץ ה־PDF מוכן.');
    } catch {
      if (active()) this.exportNotice.set('יצירת הקובץ נכשלה. ניתן לבחור בהדפסה ולשמור כ־PDF.');
    } finally {
      selection.unsubscribe();
      if (!scope.closed) this.exporting.set(false);
    }
  }

  print() {
    if (!this.disabled() && this.servings.valid && !this.exporting()) window.print();
  }

  constructor() {
    effect(cleanup => {
      const key = this.key();
      this.attempt();
      this.exporting.set(false);
      this.exportNotice.set('');
      this.recipe.set(null);
      if (!this.current() || !key || !positive(key)) return this.state.set('missing');
      const id = Number(key);
      const requests = new Subscription();
      this.requests = requests;
      cleanup(() => {
        requests.unsubscribe();
        this.confirmation?.close();
        this.confirmation = undefined;
      });
      this.state.set('loading');
      requests.add(this.api.get(id).subscribe({
        next: item => {
          if (!this.matches(id)) return;
          if (item.id !== id) return this.state.set('failed');
          this.servings.reset(String(item.servings));
          this.recipe.set(item);
          this.state.set('ready');
        },
        error: error => {
          if (this.matches(id)) this.state.set(error.status === 404 ? 'missing' : 'failed');
        },
      }));
    });
  }

  favoriteChanged(id: number, value: boolean | null) {
    const item = this.recipe();
    if (!this.matches(id) || item?.id !== id) return;
    if (value === null) {
      this.confirmation?.close();
      this.recipe.set(null);
      this.state.set('missing');
    } else {
      this.recipe.set({ ...item, isFavorite: value });
    }
  }

  private matches(id: number) {
    return this.current() && this.key() === String(id);
  }

  retry() {
    if (this.state() !== 'failed' && this.state() !== 'uncertain') return;
    this.state.set('loading');
    this.attempt.update(n => n + 1);
  }

  confirm() {
    const item = this.recipe();
    if (!item || !this.matches(item.id) || this.disabled() || this.confirmation) return;
    const ref = this.confirmation = confirmDelete(this.dialog, {
      title: 'מחיקת מתכון', subject: 'המתכון', name: item.name,
      consequence: 'המתכון יוסר מהספר האישי. לא ניתן לבטל פעולה זו.',
    });
    this.requests.add(ref.afterClosed().subscribe(confirmed => {
      this.confirmation = undefined;
      if (confirmed !== true || !this.matches(item.id) || this.disabled() || this.recipe() !== item) return;
      this.remove(item.id);
    }));
  }

  private remove(id: number) {
    this.state.set('deleting');
    this.requests.add(this.api.remove(id).subscribe({
      next: response => {
        if (!this.matches(id)) return;
        if (response.status !== 204) return this.state.set('uncertain');
        this.recipe.set(null);
        this.state.set('deleted');
        void this.router.navigate(['/app/recipes'], {
          replaceUrl: true, info: { deleted: true },
        }).catch(() => false); // A manual catalog link remains if navigation fails.
      },
      error: error => {
        if (!this.matches(id)) return;
        if (error.status === 404) {
          this.recipe.set(null);
          this.state.set('missing');
        } else {
          // A lost response can follow a committed deletion. Only a new read can re-enable actions.
          this.state.set('uncertain');
        }
      },
    }));
  }
}
