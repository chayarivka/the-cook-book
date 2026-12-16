# Architecture
Single Git repository: frontend/ (Angular TypeScript), backend/ (Node.js Express TypeScript), docs/, root AGENTS.md, README.md, .gitignore. Angular standalone feature-based architecture: core, shared, layout, features/{landing,auth,dashboard,recipes,categories,favorites,shopping-lists,profile}; lazy routes, Signals, Reactive Forms, guards, interceptors, HttpClient/RxJS; no NgRx. Tailwind CSS and selected Angular Material controls. Backend src/{controllers,services,repositories,routes,middlewares,validators,types,config,utils}, app.ts, server.ts; prisma/, uploads/, tests/, .env.example. Controllers handle HTTP, services business logic, repositories data access. Prisma PostgreSQL, transactions for multi-record writes. Zod, Helmet, cors, Multer, express-rate-limit, dotenv, bcrypt, Vitest, Supertest. Choose compatible versions at setup.

## Schema (logical names; Prisma implementation pending)
All IDs Int primary keys. FK relationships as indicated.
- Users: fullName, email unique, passwordHash, createdAt, updatedAt.
- Categories: userId FK, name, isDefault Boolean (protected uncategorized only), createdAt.
- Recipes: userId FK, categoryId FK, name, description, imagePath nullable, preparationTime Int, servings Int, difficulty enum Easy/Medium/Hard, foodType enum Dairy/Meat/Pareve, isFavorite Boolean, createdAt, updatedAt.
- Ingredients: userId FK, name.
- RecipeIngredients: recipeId FK, ingredientId FK, quantity nullable Decimal, unit enum, sortOrder Int.
- RecipeSteps: recipeId FK, stepNumber Int, instruction.
- ShoppingLists: userId FK, name, createdAt, updatedAt.
- ShoppingListItems: shoppingListId FK, ingredientName, quantity nullable Decimal, unit enum, isPurchased Boolean.
MeasurementUnit values correspond to fixed units in SPEC. Normalize email and personal ingredient/category names; unique per owner for category/ingredient names, unique step number per recipe. Positive numeric amounts/time/servings; null quantity only for special units. Prevent cross-owner associations. Recipe deletion cascades steps and recipe ingredients, not catalog ingredients; category deletion reassigns recipes transactionally; shopping list deletion cascades items. Shopping items store independent snapshot names. Exact precision, limits, indexes and DB constraints to confirm before migration.

## REST API (prefix /api)
- POST /auth/register, /auth/login, /auth/logout; GET /auth/me; PATCH /users/me, /users/me/password.
- GET/POST /recipes; GET/PUT/DELETE /recipes/:id; PATCH /recipes/:id/favorite; PUT/DELETE /recipes/:id/image. GET collection supports search/filter/sort/favorites.
- GET/POST /categories; PATCH/DELETE /categories/:id.
- GET /ingredients (autocomplete).
- GET/POST /shopping-lists; GET/PUT/DELETE /shopping-lists/:id; POST /shopping-lists/preview; POST /shopping-lists/:id/recipes; PATCH /shopping-lists/:id/items/:itemId.
- GET /dashboard.
Private image retrieval route and precise DTOs/error contracts to settle before implementation.

## Security and reuse
JWT in HttpOnly cookie, bcrypt hashes, short expiry, CSRF protection, login rate limit, HTTPS and Secure cookies in production, restricted CORS. Confirm expiry, logout/revocation, SameSite and CSRF strategy before auth implementation. Server-side ownership on all private reads/writes, including images and nested IDs. Parameterized ORM access, validation, centralized errors, no secret logging. AuthMiddleware, ErrorMiddleware, reusable ownership checks and validators. Shared serving calculation rules and shopping aggregation logic; avoid duplicate implementations where feasible across client/server; confirm shared-code strategy before T24. RecipePdfService client-side. ImageStorageService stores unique validated uploads locally, DB stores identifier/path, uploads excluded from Git; private authorized access, cleanup on replacement/deletion, configurable directory. Cloud persistent volume or external storage later; no provider selected. Environment configuration for API origin, DB, JWT and storage; .env.example contains placeholders only. Test two-user isolation, CSRF, invalid inputs, transactions, uploads and business rules. Cloud deployment not authorized yet.
