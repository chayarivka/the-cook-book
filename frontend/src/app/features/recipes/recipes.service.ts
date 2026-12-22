import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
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
  id: number; category: Pick<Category, 'id' | 'name'>; hasImage: boolean;
}
export type Detail = RecipeSummary & Pick<RecipeInput, 'steps' | 'ingredients'>;
export type RecipeQuery = {
  q?: string;
  categoryId?: string;
  foodType?: keyof typeof foods;
  maxPreparationTime?: string;
  sort?: 'recent' | 'time' | 'alphabetical';
};
export interface Suggestion { id: number; name: string }

@Injectable({ providedIn: 'root' })
export class RecipesService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_BASE_URL).replace(/\/$/, '');
  private readonly base = this.api + '/recipes';
  private image(id: number) { return this.base + '/' + id + '/image'; }

  suggestions(q: string) { return this.http.get<Suggestion[]>(this.api + '/ingredients', { params: { q } }); }
  list(params: RecipeQuery = {}) { return this.http.get<RecipeSummary[]>(this.base, { params }); }
  get(id: number) { return this.http.get<Detail>(this.base + '/' + id); }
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
