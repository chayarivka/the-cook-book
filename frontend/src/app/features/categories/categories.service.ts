import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_BASE_URL } from '../../core/api-base-url';

export interface Category {
  id: number;
  name: string;
  isDefault: boolean;
}

@Injectable({ providedIn: 'root' })
export class CategoriesService {
  private readonly http = inject(HttpClient);
  private readonly url = inject(API_BASE_URL).replace(/\/$/, '') + '/categories';

  list() { return this.http.get<Category[]>(this.url); }
  create(name: string) { return this.http.post<Category>(this.url, { name }); }
  rename(id: number, name: string) { return this.http.patch<Category>(this.url + '/' + id, { name }); }
  remove(id: number) { return this.http.delete<void>(this.url + '/' + id); }
}
