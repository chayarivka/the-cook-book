import { Component, computed, effect, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { UiState } from '../../shared/ui-state/ui-state';
import { RecipeCard } from '../recipes/recipe-card';
import { CatalogPhotos } from '../recipes/recipe-photo';
import { DashboardData, RecipesService } from '../recipes/recipes.service';

@Component({
  imports: [RouterLink, MatButton, UiState, RecipeCard],
  providers: [CatalogPhotos],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class Dashboard {
  readonly auth = inject(AuthService);
  private readonly api = inject(RecipesService);
  private readonly session = this.auth.csrf;
  readonly current = computed(() => !!this.session && this.session === this.auth.csrf);
  private readonly revision = signal(0);
  readonly data = signal<DashboardData | null>(null);
  readonly failed = signal(false);

  constructor() {
    effect(cleanup => {
      this.data.set(null);
      this.failed.set(false);
      if (!this.current()) return;
      const revision = this.revision();
      const active = () => this.current() && this.revision() === revision;
      const request = this.api.dashboard().subscribe({
        next: data => { if (active()) this.data.set(data); },
        error: () => { if (active()) this.failed.set(true); },
      });
      cleanup(() => request.unsubscribe());
    });
  }

  reload() { this.revision.update(n => n + 1); }

  favoriteChanged(id: number, value: boolean | null) {
    if (!this.current()) return;
    if (value === null) return this.reload();
    this.data.update(data => {
      const previous = data?.recentRecipes.find(item => item.id === id);
      if (!data || !previous || previous.isFavorite === value) return data;
      return {
        ...data,
        favoriteCount: data.favoriteCount + (value ? 1 : -1),
        recentRecipes: data.recentRecipes.map(item => item.id === id ? { ...item, isFavorite: value } : item),
      };
    });
  }
}
