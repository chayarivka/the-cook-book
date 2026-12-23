import { Component, computed, input } from '@angular/core';
import { difficulties, foods, RecipeSummary } from './recipes.service';

export function recipeFacts(item: RecipeSummary, servings = item.servings) {
  return [
    item.preparationTime === 1 ? 'דקה אחת' : item.preparationTime + ' דקות',
    servings === 1 ? 'מנה אחת' : servings + ' מנות',
    difficulties[item.difficulty],
    foods[item.foodType],
  ];
}

@Component({
  selector: 'app-recipe-facts',
  template: `
    @for (fact of facts(); track $index) { <span>{{ fact }}</span> }
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; gap: var(--space-sm); line-height: 1.3; }
    span + span { border-inline-start: 1px solid var(--sage); padding-inline-start: var(--space-sm); }
  `,
})
export class RecipeFacts {
  readonly recipe = input.required<RecipeSummary>();
  readonly servings = input<number>();
  readonly facts = computed(() => recipeFacts(this.recipe(), this.servings()));
}
