import { Component, input } from '@angular/core';
import { difficulties, foods, RecipeSummary } from './recipes.service';

@Component({
  selector: 'app-recipe-facts',
  template: `
    @let item = recipe();
    <span>{{ item.preparationTime === 1 ? 'דקה אחת' : item.preparationTime + ' דקות' }}</span>
    <span>{{ item.servings === 1 ? 'מנה אחת' : item.servings + ' מנות' }}</span>
    <span>{{ difficulties[item.difficulty] }}</span>
    <span>{{ foods[item.foodType] }}</span>
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; gap: var(--space-sm); line-height: 1.3; }
    span + span { border-inline-start: 1px solid var(--sage); padding-inline-start: var(--space-sm); }
  `,
})
export class RecipeFacts {
  readonly recipe = input.required<RecipeSummary>();
  readonly difficulties = difficulties;
  readonly foods = foods;
}
