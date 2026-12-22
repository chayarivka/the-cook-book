import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { RecipesService, RecipeSummary } from './recipes.service';

@Component({
  selector: 'app-favorite-button',
  template: `
    @let item = recipe();
    @if (current()) {
      <button type="button" [attr.aria-pressed]="uncertain() ? null : item.isFavorite"
        [attr.aria-label]="(uncertain() ? 'בדיקת מצב המועדפים עבור ' : 'מועדפים עבור ') + item.name"
        [attr.aria-disabled]="blocked()" [attr.aria-busy]="busy()"
        [title]="uncertain() ? 'בדיקת מצב' : item.isFavorite ? 'הסרה מהמועדפים' : 'הוספה למועדפים'"
        (click)="activate()">
        @if (uncertain()) { בדיקת מצב }
        @else {
          <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24">
            <path [attr.fill]="item.isFavorite ? 'currentColor' : 'none'" stroke="currentColor"
              stroke-width="1.8" stroke-linejoin="round"
              d="M12 21C9 18 2 13.5 2 8.5C2 3 8 1 12 6C16 1 22 3 22 8.5C22 13.5 15 18 12 21Z"/>
          </svg>
        }
      </button>
      @if (uncertain()) {
        <span role="alert">לא ניתן לאשר את השינוי. יש לבדוק את המצב השמור.</span>
      }
    }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-sm); min-width: 0; }
    button { display: inline-grid; place-items: center; border-radius: 2rem; border: 1px solid var(--gold);
      padding-inline: var(--space-md); background: var(--cream); color: var(--olive); cursor: pointer;
      font: var(--bold) 1rem var(--body); }
    button[aria-pressed=true] { background: var(--olive); color: var(--cream); }
    button:hover { box-shadow: inset 0 0 0 2px var(--gold); }
    button[aria-disabled=true] { opacity: .65; cursor: wait; }
    span { padding: var(--space-sm); background: var(--cream); border-radius: var(--radius); }
  `,
})
export class FavoriteButton {
  private readonly api = inject(RecipesService);
  private readonly auth = inject(AuthService);
  private readonly session = this.auth.csrf;
  private readonly destroy = inject(DestroyRef);
  readonly recipe = input.required<RecipeSummary>();
  readonly disabled = input(false);
  readonly changed = output<boolean | null>(); // null means missing or no longer accessible.
  readonly current = computed(() => !!this.session && this.session === this.auth.csrf);
  readonly busy = signal(false);
  readonly uncertain = signal(false);
  readonly blocked = computed(() => this.disabled() || this.busy() || this.auth.busy() || !this.current());

  async activate() {
    if (this.blocked()) return;
    const { id, isFavorite } = this.recipe();
    const active = () => !this.destroy.destroyed && this.current() && this.recipe().id === id;
    this.busy.set(true);
    try {
      let value: boolean;
      if (this.uncertain()) {
        const saved = await firstValueFrom(this.api.get(id).pipe(takeUntilDestroyed(this.destroy)));
        if (saved?.id !== id || typeof saved.isFavorite !== 'boolean') throw new Error('Invalid recipe');
        value = saved.isFavorite;
      } else {
        value = await this.api.setFavorite(id, !isFavorite);
      }
      if (!active()) return;
      this.uncertain.set(false);
      this.changed.emit(value);
    } catch (error) {
      if (!active()) return;
      if (error instanceof HttpErrorResponse && error.status === 404) this.changed.emit(null);
      else this.uncertain.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
