import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { EMPTY, firstValueFrom, from, Observable, switchMap } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { API_BASE_URL } from '../../core/api-base-url';
import type { Category } from '../categories/categories.service';

export const recipeLabels = {
  unavailable: 'המתכון אינו זמין.',
  photoUnavailable: 'התמונה אינה זמינה',
  retryPhoto: 'טעינת התמונה מחדש',
  edit: 'עריכת המתכון',
};
export const difficulties = { Easy: 'קל', Medium: 'בינוני', Hard: 'קשה' };
export const foods = { Dairy: 'חלבי', Meat: 'בשרי', Pareve: 'פרווה' };
export const units = {
  Gram: 'גרם', Kilogram: 'קילוגרם', Milliliter: 'מיליליטר', Liter: 'ליטר', Cup: 'כוס',
  Tablespoon: 'כף', Teaspoon: 'כפית', Unit: 'יחידה', Package: 'חבילה', Pinch: 'קורט',
  ToTaste: 'לפי הטעם', AsNeeded: 'לפי הצורך',
};
export interface Line { name: string; quantity: string | null; unit: keyof typeof units }
export interface RecipeInput {
  name: string; description: string; categoryId: number; preparationTime: number; servings: number;
  difficulty: keyof typeof difficulties; foodType: keyof typeof foods;
  ingredients: Line[]; steps: { instruction: string }[];
}
export interface RecipeSummary extends Omit<RecipeInput, 'categoryId' | 'steps' | 'ingredients'> {
  createdAt: string; updatedAt: string;
  id: number; category: Pick<Category, 'id' | 'name'>; hasImage: boolean; isFavorite: boolean;
}
export interface DashboardData {
  recipeCount: number;
  favoriteCount: number;
  shoppingListCount: number;
  categories: Category[];
  recentRecipes: RecipeSummary[];
}
export type Detail = RecipeSummary & Pick<RecipeInput, 'steps' | 'ingredients'>;
export type RecipeQuery = {
  favoritesOnly?: 'true';
  q?: string;
  categoryId?: string;
  foodType?: keyof typeof foods;
  maxPreparationTime?: string;
  sort?: 'recent' | 'time' | 'alphabetical';
};
export interface Suggestion { id: number; name: string }

@Injectable({ providedIn: 'root' })
export class RecipesService {
  private readonly auth = inject(AuthService);
  private readonly pending = new Map<number, { session: string; write: Promise<boolean> }>();
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_BASE_URL).replace(/\/$/, '');
  private readonly base = this.api + '/recipes';
  private image(id: number) { return this.base + '/' + id + '/image'; }

  suggestions(q: string) { return this.http.get<Suggestion[]>(this.api + '/ingredients', { params: { q } }); }
  dashboard() { return this.afterFavorites(this.http.get<DashboardData>(this.api + '/dashboard')); }
  list(params: RecipeQuery = {}) {
    return this.afterFavorites(this.http.get<RecipeSummary[]>(this.base, { params }));
  }
  get(id: number) {
    return this.afterFavorites(this.http.get<Detail>(this.base + '/' + id), id);
  }

  // Navigation may destroy a card during a write. Read the server after it settles,
  // even on uncertain delivery. Never reuse a previous session's pending work.
  private afterFavorites<T>(read: Observable<T>, id?: number) {
    const session = this.auth.csrf;
    const writes = [...this.pending].filter(([key, op]) =>
      op.session === session && (id === undefined || key === id)).map(([, op]) => op.write);
    return writes.length ? from(Promise.allSettled(writes)).pipe(
      switchMap(() => session === this.auth.csrf ? read : EMPTY),
    ) : read;
  }

  async setFavorite(id: number, isFavorite: boolean) {
    const session = this.auth.csrf;
    if (!session || this.pending.get(id)?.session === session) throw new Error('Favorite unavailable');
    const write = firstValueFrom(this.http.patch<Pick<RecipeSummary, 'id' | 'isFavorite'>>(
      this.base + '/' + id + '/favorite', { isFavorite }, { observe: 'response' },
    )).then(({ status, body }) => {
      if (session !== this.auth.csrf || status !== 200 || body?.id !== id || body.isFavorite !== isFavorite) {
        throw new Error('Unconfirmed favorite');
      }
      return body.isFavorite;
    });
    this.pending.set(id, { session, write });
    try { return await write; }
    finally { if (this.pending.get(id)?.write === write) this.pending.delete(id); }
  }
  remove(id: number) { return this.http.delete<void>(this.base + '/' + id, { observe: 'response' }); }
  save(id: number | null, body: RecipeInput) {
    return id === null ? this.http.post<Detail>(this.base, body) : this.http.put<Detail>(this.base + '/' + id, body);
  }
  preview(id: number) { return this.http.get(this.image(id), { responseType: 'blob' }); }
  changeImage(id: number, file: File | null) {
    const url = this.image(id);
    return file ? this.http.put<void>(url, file, { headers: { 'Content-Type': file.type } }) : this.http.delete<void>(url);
  }
}
