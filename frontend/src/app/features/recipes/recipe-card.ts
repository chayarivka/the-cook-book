import { Component, computed, ElementRef, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { recipeLabels, RecipeSummary } from './recipes.service';
import { RecipeFacts } from './recipe-facts';
import { CatalogPhotos, storedPhoto } from './recipe-photo';

@Component({
  selector: 'app-recipe-card',
  imports: [RouterLink, MatButton, RecipeFacts],
  templateUrl: './recipe-card.html',
  styleUrl: './recipe-card.css',
})
export class RecipeCard {
  readonly labels = recipeLabels;
  readonly recipe = input.required<RecipeSummary>();
  readonly created = input(false);
  private readonly near = inject(CatalogPhotos).watch(inject(ElementRef).nativeElement);
  readonly photo = storedPhoto(computed(() => this.near() && this.recipe().hasImage ? this.recipe().id : null));
}
