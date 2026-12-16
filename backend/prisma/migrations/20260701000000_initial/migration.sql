-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Difficulty" AS ENUM ('Easy', 'Medium', 'Hard');

-- CreateEnum
CREATE TYPE "FoodType" AS ENUM ('Dairy', 'Meat', 'Pareve');

-- CreateEnum
CREATE TYPE "MeasurementUnit" AS ENUM ('Gram', 'Kilogram', 'Milliliter', 'Liter', 'Cup', 'Tablespoon', 'Teaspoon', 'Unit', 'Package', 'Pinch', 'ToTaste', 'AsNeeded');

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "fullName" VARCHAR(100) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Recipe" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "categoryId" INTEGER NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" VARCHAR(1000) NOT NULL,
    "imagePath" VARCHAR(500),
    "preparationTime" INTEGER NOT NULL,
    "servings" INTEGER NOT NULL,
    "difficulty" "Difficulty" NOT NULL,
    "foodType" "FoodType" NOT NULL,
    "isFavorite" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Recipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ingredient" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "name" VARCHAR(120) NOT NULL,

    CONSTRAINT "Ingredient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeIngredient" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "recipeId" INTEGER NOT NULL,
    "ingredientId" INTEGER NOT NULL,
    "quantity" DECIMAL(12,4),
    "unit" "MeasurementUnit" NOT NULL,
    "sortOrder" INTEGER NOT NULL,

    CONSTRAINT "RecipeIngredient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeStep" (
    "id" SERIAL NOT NULL,
    "recipeId" INTEGER NOT NULL,
    "stepNumber" INTEGER NOT NULL,
    "instruction" VARCHAR(3000) NOT NULL,

    CONSTRAINT "RecipeStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShoppingList" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShoppingList_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShoppingListItem" (
    "id" SERIAL NOT NULL,
    "shoppingListId" INTEGER NOT NULL,
    "ingredientName" VARCHAR(120) NOT NULL,
    "quantity" DECIMAL(12,4),
    "unit" "MeasurementUnit" NOT NULL,
    "isPurchased" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ShoppingListItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Category_userId_id_key" ON "Category"("userId", "id");

-- CreateIndex
CREATE INDEX "Recipe_userId_categoryId_idx" ON "Recipe"("userId", "categoryId");

-- CreateIndex
CREATE INDEX "Recipe_userId_createdAt_idx" ON "Recipe"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Recipe_userId_isFavorite_idx" ON "Recipe"("userId", "isFavorite");

-- CreateIndex
CREATE UNIQUE INDEX "Recipe_userId_id_key" ON "Recipe"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Ingredient_userId_id_key" ON "Ingredient"("userId", "id");

-- CreateIndex
CREATE INDEX "RecipeIngredient_userId_ingredientId_idx" ON "RecipeIngredient"("userId", "ingredientId");

-- CreateIndex
CREATE UNIQUE INDEX "RecipeIngredient_recipeId_sortOrder_key" ON "RecipeIngredient"("recipeId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "RecipeStep_recipeId_stepNumber_key" ON "RecipeStep"("recipeId", "stepNumber");

-- CreateIndex
CREATE INDEX "ShoppingList_userId_createdAt_idx" ON "ShoppingList"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ShoppingListItem_shoppingListId_idx" ON "ShoppingListItem"("shoppingListId");

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_userId_categoryId_fkey" FOREIGN KEY ("userId", "categoryId") REFERENCES "Category"("userId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Ingredient" ADD CONSTRAINT "Ingredient_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RecipeIngredient" ADD CONSTRAINT "RecipeIngredient_userId_recipeId_fkey" FOREIGN KEY ("userId", "recipeId") REFERENCES "Recipe"("userId", "id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RecipeIngredient" ADD CONSTRAINT "RecipeIngredient_userId_ingredientId_fkey" FOREIGN KEY ("userId", "ingredientId") REFERENCES "Ingredient"("userId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RecipeStep" ADD CONSTRAINT "RecipeStep_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingList" ADD CONSTRAINT "ShoppingList_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ShoppingListItem" ADD CONSTRAINT "ShoppingListItem_shoppingListId_fkey" FOREIGN KEY ("shoppingListId") REFERENCES "ShoppingList"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- These indexes preserve display text while comparing normalized values.
CREATE FUNCTION normalized_key(text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT lower(btrim(regexp_replace($1, '[[:space:]]+', ' ', 'g')))
$$;

CREATE UNIQUE INDEX user_email_normalized ON "User" (normalized_key(email));
CREATE UNIQUE INDEX category_name_normalized ON "Category" ("userId", normalized_key(name));
CREATE UNIQUE INDEX ingredient_name_normalized ON "Ingredient" ("userId", normalized_key(name));
CREATE UNIQUE INDEX category_one_default ON "Category" ("userId") WHERE "isDefault";

-- Prisma does not express these row-level checks.
ALTER TABLE "User" ADD CONSTRAINT user_required CHECK (
  "fullName" ~ '[^[:space:]]' AND email ~ '[^[:space:]]' AND "passwordHash" ~ '[^[:space:]]'
);
ALTER TABLE "Ingredient" ADD CONSTRAINT ingredient_required CHECK (name ~ '[^[:space:]]');
ALTER TABLE "Category" ADD CONSTRAINT category_required CHECK (name ~ '[^[:space:]]');
ALTER TABLE "ShoppingList" ADD CONSTRAINT list_required CHECK (name ~ '[^[:space:]]');
ALTER TABLE "Recipe"
  ADD CONSTRAINT recipe_required CHECK (name ~ '[^[:space:]]' AND description ~ '[^[:space:]]'),
  ADD CONSTRAINT recipe_positive CHECK ("preparationTime" > 0 AND servings > 0);
ALTER TABLE "RecipeStep"
  ADD CONSTRAINT instruction_required CHECK (instruction ~ '[^[:space:]]'),
  ADD CONSTRAINT step_positive CHECK ("stepNumber" > 0);

-- PostgreSQL treats numeric NaN as greater than all finite numbers.
CREATE FUNCTION valid_quantity("MeasurementUnit", numeric) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN $1 IN ('AsNeeded', 'ToTaste') THEN $2 IS NULL
    ELSE $2 IS NOT NULL AND $2 > 0 AND $2 <> 'NaN'::numeric END
$$;

ALTER TABLE "RecipeIngredient"
  ADD CONSTRAINT order_positive CHECK ("sortOrder" > 0),
  ADD CONSTRAINT ingredient_quantity CHECK (valid_quantity(unit, quantity));
ALTER TABLE "ShoppingListItem"
  ADD CONSTRAINT item_required CHECK ("ingredientName" ~ '[^[:space:]]'),
  ADD CONSTRAINT item_quantity CHECK (valid_quantity(unit, quantity));
