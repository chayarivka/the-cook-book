import { afterNextRender, Component, computed, effect, ElementRef, inject, Injector, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { EMPTY, of, switchMap, timer } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { UiState } from '../../shared/ui-state/ui-state';
import { CategoriesService, Category } from '../categories/categories.service';
import { positive } from './positive';
import { RecipeCard } from './recipe-card';
import { CatalogPhotos } from './recipe-photo';
import { foods, RecipeQuery, RecipesService, RecipeSummary } from './recipes.service';

@Component({
  imports: [ReactiveFormsModule, RouterLink, MatButton, UiState, RecipeCard],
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
  readonly favoritesOnly = inject(ActivatedRoute).snapshot.data['favoritesOnly'] === true;
  private readonly categoryApi = inject(CategoriesService);
  private readonly request = signal<{ params: RecipeQuery; reason: 'search' | 'sort' | 'load' }>({
    params: {}, reason: 'load',
  });
  readonly filters = inject(FormBuilder).nonNullable.group({
    q: '', categoryId: '', foodType: '' as keyof typeof foods | '',
    maxPreparationTime: '', sort: 'recent' as NonNullable<RecipeQuery['sort']>,
  });
  readonly advancedSummary = computed(() => {
    const { foodType, maxPreparationTime } = this.request().params;
    return [foodType && foods[foodType], maxPreparationTime && this.state() !== 'invalid' && `עד ${maxPreparationTime} דקות`]
      .filter(Boolean).join(' · ');
  });

  readonly foodOptions = Object.entries(foods);
  readonly categories = signal<Category[]>([]);
  readonly categoryError = signal(false);
  private readonly categoryAttempt = signal(0);
  readonly showFilters = signal(false);
  readonly filtered = computed(() => {
    const { q, categoryId, foodType, maxPreparationTime } = this.request().params;
    return !!(q || categoryId || foodType || maxPreparationTime);
  });
  readonly changed = computed(() => this.filtered() || !!this.request().params.sort);
  readonly current = computed(() => !!this.session && this.session === this.auth.csrf);
  readonly recipes = signal<RecipeSummary[]>([]);
  readonly state = signal<'loading' | 'error' | 'invalid' | 'ready'>('loading');
  private readonly info = inject(Router).currentNavigation()?.extras.info as
    { createdRecipeId?: number; deleted?: boolean } | undefined;
  readonly created = this.info?.createdRecipeId;
  readonly deleted = this.info?.deleted;
  readonly missing = computed(() => !!this.created && !this.filtered() && !this.recipes().some(row => row.id === this.created));

  constructor() {
    this.filters.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      const { q, categoryId, foodType, maxPreparationTime, sort } = this.filters.getRawValue();
      const params: RecipeQuery = {};
      if (q.trim()) params.q = q.trim();
      if (categoryId) params.categoryId = categoryId;
      if (foodType) params.foodType = foodType;
      if (maxPreparationTime) params.maxPreparationTime = maxPreparationTime;
      if (sort !== 'recent') params.sort = sort;
      const previous = this.request().params;
      const sameFilters = params.q === previous.q && params.categoryId === previous.categoryId &&
        params.foodType === previous.foodType && params.maxPreparationTime === previous.maxPreparationTime;
      if (sameFilters && params.sort === previous.sort) return;
      const reason = sameFilters ? 'sort' : params.q && params.q !== previous.q ? 'search' : 'load';
      this.request.set({ params, reason });
    });

    effect(cleanup => {
      this.categoryAttempt();
      if (!this.current()) return this.categories.set([]);
      if (!this.showFilters()) return;
      this.categoryError.set(false);
      const request = this.categoryApi.list().subscribe({
        next: rows => { if (this.current()) this.categories.set(rows); },
        error: () => { if (this.current()) this.categoryError.set(true); },
      });
      cleanup(() => request.unsubscribe());
    });

    effect(cleanup => {
      const active = this.request();
      const { params, reason } = active;
      // Keep keyed cards and their private Blob URLs while only the ordering changes.
      if (!this.current() || reason !== 'sort') this.recipes.set([]);
      if (!this.current()) return;
      if (params.maxPreparationTime && !positive(params.maxPreparationTime)) return this.state.set('invalid');
      this.state.set('loading');
      const valid = () => this.current() && this.request() === active;
      const request = (reason === 'search' ? timer(300) : of(0)).pipe(
        switchMap(() => valid() ? this.api.list(this.favoritesOnly ? { ...params, favoritesOnly: 'true' } : params) : EMPTY),
      ).subscribe({
        next: rows => {
          if (!valid()) return;
          if (rows.length) this.showFilters.set(true);
          this.recipes.set(rows);
          this.state.set('ready');
          if (this.created && !this.changed()) afterNextRender(() => {
            this.host.nativeElement.querySelector('.recent')?.scrollIntoView?.({ block: 'nearest' });
          }, { injector: this.injector });
        },
        error: () => {
          if (!valid()) return;
          this.recipes.set([]);
          this.state.set('error');
        },
      });
      cleanup(() => request.unsubscribe());
    });
  }

  favoriteChanged(id: number, value: boolean | null, heading: HTMLElement) {
    if (!this.current()) return;
    if (value === null || (this.favoritesOnly && !value)) {
      this.recipes.update(rows => rows.filter(row => row.id !== id));
      heading.focus();
    } else {
      this.recipes.update(rows => rows.map(row => row.id === id ? { ...row, isFavorite: value } : row));
    }
  }

  retryCategories() { this.categoryAttempt.update(n => n + 1); }

  retry() {
    if (!this.current() || this.state() === 'loading') return;
    this.state.set('loading');
    this.request.set({ params: this.request().params, reason: 'load' });
  }
}
