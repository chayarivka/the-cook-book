import dotenv from "dotenv";
import { pathToFileURL } from "node:url";
import { createDatabase } from "../config/database.js";
import { readConfig } from "../config/env.js";
import { list } from "../repositories/categories.js";
import { setFavorite } from "../repositories/recipes.js";
import { EmailConflict } from "../repositories/registration.js";
import { editItem } from "../repositories/shoppingLists.js";
import { prepareRegistration } from "../services/registration.js";
import { saveRecipe } from "../services/recipes.js";
import { createSnapshot } from "../services/shoppingLists.js";
import { registrationSchema } from "../validators/registration.js";
import { recipeInput } from "../validators/recipes.js";
import { createList } from "../validators/shoppingLists.js";
import { examples, menus } from "./demoData.js";

export async function seedDemo(env: NodeJS.ProcessEnv) {
  const database = env.NODE_ENV === "development" ? "cookbook" : env.NODE_ENV === "test" ? "cookbook_test" : null;
  const url = URL.parse(env.DATABASE_URL ?? "");
  if (!database || !url || !["postgres:", "postgresql:"].includes(url.protocol)
    || url.host !== "127.0.0.1:5432" || url.pathname !== "/" + database || url.search || url.hash) {
    throw new Error("Expected a local development or test database");
  }
  const input = registrationSchema.safeParse({
    fullName: "מטבח לדוגמה", email: env.DEMO_EMAIL, password: env.DEMO_PASSWORD,
  });
  if (!input.success) throw new Error("Invalid demo credentials");
  const createAccount = await prepareRegistration(readConfig(env).bcryptCost, input.data);
  const db = createDatabase(url.href);
  try {
    await db.$transaction(async tx => {
      // Insert first. Only the winner of the normalized email constraint can proceed.
      const { id: userId } = await createAccount(tx);
      // Internal ownership scope only. No token or usable login session is issued.
      const owner = { userId, sessionVersion: 0, jti: "", expiresAt: new Date(0) };
      const categories = new Map((await list(tx, owner)).map(c => [c.name, c.id]));
      const selections = new Map<string, { recipeId: number; servings: number }>();
      for (const { category, steps, favorite, ...fields } of examples) {
        const recipe = recipeInput.parse({
          ...fields, categoryId: categories.get(category), steps: steps.map(instruction => ({ instruction })),
        });
        if (selections.has(recipe.name)) throw new Error("Duplicate demo recipe");
        const { id } = await saveRecipe(tx, owner, recipe);
        if (favorite) await setFavorite(tx, owner, id, true);
        selections.set(recipe.name, { recipeId: id, servings: recipe.servings });
      }
      for (const menu of menus) {
        const snapshot = await createSnapshot(tx, owner, createList.parse({
          name: menu.name, recipes: menu.recipes.map(name => selections.get(name)),
        }));
        const bought = snapshot.items.find(line => line.name === menu.bought);
        if (!bought) throw new Error("Missing demo purchase");
        await editItem(tx, owner, snapshot.id, bought.id, { isPurchased: true });
      }
    }, { timeout: 15000 });
    return "created";
  } catch (error) {
    if (error instanceof EmailConflict) return "unchanged";
    throw error;
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  dotenv.config({ quiet: true });
  seedDemo(process.env).then(result => {
    console.log(result === "created" ? "Demo created." : "Account already exists. No changes made.");
  }).catch(() => {
    console.error("Demo seed failed. Check local configuration, credentials and migrations.");
    process.exitCode = 1;
  });
}
