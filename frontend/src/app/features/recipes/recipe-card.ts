import { Component, computed, ElementRef, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { difficulties, foods, RecipeSummary } from './recipes.service';
import { CatalogPhotos, storedPhoto } from './recipe-photo';

@Component({
  selector: 'app-recipe-card',
  imports: [RouterLink, MatButton],
  templateUrl: './recipe-card.html',
  styleUrl: './recipe-card.css',
})
export class RecipeCard {
  readonly recipe = input.required<RecipeSummary>();
  readonly created = input(false);
  readonly difficulties = difficulties;
  readonly foods = foods;
  private readonly near = inject(CatalogPhotos).watch(inject(ElementRef).nativeElement);
  readonly photo = storedPhoto(computed(() => this.near() && this.recipe().hasImage ? this.recipe().id : null));
}
