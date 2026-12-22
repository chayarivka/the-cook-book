import { afterNextRender, Component, computed, effect, ElementRef, inject, Injector, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { AuthService } from '../../core/auth/auth.service';
import { UiState } from '../../shared/ui-state/ui-state';
import { RecipeCard } from './recipe-card';
import { CatalogPhotos } from './recipe-photo';
import { RecipesService, RecipeSummary } from './recipes.service';

@Component({
  imports: [RouterLink, MatButton, UiState, RecipeCard],
  providers: [CatalogPhotos],
  templateUrl: './recipe-catalog.html',
  styleUrl: './recipe-catalog.css',
})
export class RecipeCatalog {
  private readonly auth = inject(AuthService);
  private readonly session = this.auth.csrf;
  private readonly api = inject(RecipesService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly attempt = signal(0);
  readonly current = computed(() => !!this.session && this.session === this.auth.csrf);
  readonly recipes = signal<RecipeSummary[]>([]);
  readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly info = inject(Router).currentNavigation()?.extras.info as
    { createdRecipeId?: number; deleted?: boolean } | undefined;
  readonly created = this.info?.createdRecipeId;
  readonly deleted = this.info?.deleted;
  readonly missing = computed(() => !!this.created && !this.recipes().some(row => row.id === this.created));

  constructor() {
    effect(cleanup => {
      this.attempt();
      if (!this.current()) {
        this.recipes.set([]);
        return;
      }
      const request = this.api.list().subscribe({
        next: rows => {
          if (!this.current()) return;
          this.recipes.set(rows);
          this.state.set('ready');
          if (this.created) afterNextRender(() => {
            this.host.nativeElement.querySelector('.recent')?.scrollIntoView?.({ block: 'nearest' });
          }, { injector: this.injector });
        },
        error: () => { if (this.current()) this.state.set('error'); },
      });
      cleanup(() => request.unsubscribe());
    });
  }

  retry() {
    if (!this.current() || this.state() === 'loading') return;
    this.state.set('loading');
    this.attempt.update(value => value + 1);
  }
}
