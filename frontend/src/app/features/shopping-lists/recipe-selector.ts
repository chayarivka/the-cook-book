import { Component, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { Subject, catchError, of, switchMap } from 'rxjs';
import { UiState } from '../../shared/ui-state/ui-state';
import { integer } from '../recipes/recipe-form.model';
import { RecipesService, RecipeSummary } from '../recipes/recipes.service';
import { Selection } from './shopping-lists.service';

@Component({
  selector: 'app-recipe-selector',
  imports: [ReactiveFormsModule, MatButton, UiState],
  styleUrl: './shopping.css',
  template: `
    <h2>בחירת מתכונים</h2>
    @if (failed()) {
      <app-ui-state kind="error">לא ניתן לטעון את המתכונים.
        <button matButton="filled" (click)="load()">ניסיון נוסף</button>
      </app-ui-state>
    } @else if (recipes(); as options) {
      @if (options.length) {
        <p>בחרו עד 50 מתכונים והתאימו את מספר המנות לכל מתכון.</p>
        <ul class="choices" role="list">
          @for (recipe of options; track recipe.id) {
            <li class="row">
              <label class="check">
                <input type="checkbox" [checked]="selected().has(recipe.id)"
                  [disabled]="selected().size >= 50 && !selected().has(recipe.id)" (change)="toggle(recipe)">
                <span><bdi>{{ recipe.name }}</bdi> · <bdi>{{ recipe.category.name }}</bdi></span>
              </label>
              @if (selected().get(recipe.id); as count) {
                <label class="count">מנות
                  <input dir="ltr" inputmode="numeric" [formControl]="count" [attr.aria-invalid]="count.invalid"
                    [attr.aria-label]="'מספר מנות עבור ' + recipe.name">
                </label>
                @if (count.invalid) { <small role="alert">{{ count.getError('message') }}</small> }
              }
            </li>
          }
        </ul>
        <div class="row">
          <span role="status">נבחרו {{ selected().size }} מתוך 50</span>
          <button matButton="filled" [disabled]="!selected().size" (click)="submit()">{{ action() }}</button>
        </div>
      } @else { <app-ui-state kind="empty">אין עדיין מתכונים בספר האישי.</app-ui-state> }
    } @else { <app-ui-state kind="loading">טוענים מתכונים…</app-ui-state> }
  `,
})
export class RecipeSelector {
  private readonly api = inject(RecipesService);
  readonly action = input.required<string>();
  readonly choose = output<Selection[]>();
  readonly recipes = signal<RecipeSummary[] | null>(null);
  readonly selected = signal(new Map<number, FormControl<string>>());
  readonly failed = signal(false);
  private readonly reload = new Subject<void>();

  constructor() {
    this.reload.pipe(switchMap(() => this.api.list().pipe(catchError(() => of(null)))), takeUntilDestroyed())
      .subscribe(rows => { this.recipes.set(rows); this.failed.set(!rows); });
    this.load();
  }
  load() { this.failed.set(false); this.reload.next(); }
  toggle(recipe: RecipeSummary) {
    const next = new Map(this.selected());
    if (!next.delete(recipe.id) && next.size < 50) {
      next.set(recipe.id, new FormControl(String(recipe.servings), { nonNullable: true, validators: integer }));
    }
    this.selected.set(next);
  }
  submit() {
    const rows = [...this.selected()];
    if (!rows.length || rows.some(([, control]) => control.invalid)) return;
    this.choose.emit(rows.map(([recipeId, control]) => ({ recipeId, servings: Number(control.value) })));
  }
}
