import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_BASE_URL } from '../../core/api-base-url';
import type { Line } from '../recipes/recipes.service';

export interface Selection { recipeId: number; servings: number }
export interface Summary { id: number; name: string; updatedAt: string; createdAt: string }
export interface Item extends Line { id: number; isPurchased: boolean }
export interface List extends Summary { items: Item[] }

@Injectable({ providedIn: 'root' })
export class ShoppingListsService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL).replace(/\/$/, '') + '/shopping-lists';

  all() { return this.http.get<Summary[]>(this.base); }
  get(id: number) { return this.http.get<List>(this.base + '/' + id); }
  preview(recipes: Selection[]) { return this.http.post<{ items: Line[] }>(this.base + '/preview', { recipes }); }
  create(name: string, items: Line[]) { return this.http.post<List>(this.base, { name, items }); }
  delete({ id, updatedAt }: Summary) {
    return this.http.delete<void>(this.base + '/' + id, { body: { updatedAt } });
  }
  rename({ id, updatedAt }: List, name: string) {
    return this.http.put<List>(this.base + '/' + id, { updatedAt, name });
  }
  append({ id, updatedAt }: List, recipes: Selection[]) {
    return this.http.post<List>(this.base + '/' + id + '/recipes', { updatedAt, recipes });
  }
  add({ id, updatedAt }: List, item: Line) {
    return this.http.post<List>(this.base + '/' + id + '/items', { updatedAt, item });
  }
  change({ id, updatedAt }: List, itemId: number, patch: { quantity: string } | { isPurchased: boolean } | null) {
    const url = this.base + '/' + id + '/items/' + itemId;
    return patch ? this.http.patch<List>(url, { updatedAt, ...patch })
      : this.http.delete<List>(url, { body: { updatedAt } });
  }
}
