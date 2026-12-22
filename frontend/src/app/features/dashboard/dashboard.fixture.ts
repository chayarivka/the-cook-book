import type { DashboardData } from '../recipes/recipes.service';

export const emptyDashboard: DashboardData = {
  recipeCount: 0, favoriteCount: 0, shoppingListCount: 0, categories: [], recentRecipes: [],
};
