# THE COOK BOOK — Specification
Personal private digital cookbook. Hebrew RTL responsive full-stack website. No AI inside the product. Goal: working secure local full-stack application with database, ready for later cloud deployment.

## Functional requirements
- Public landing page with logo, food imagery, benefits and login/register links. New accounts start with no recipes; no public catalog.
- Register full name, unique email, password; login/logout; profile shows name/email, permits name and password changes. Ordinary users only, no admin.
- Private dashboard: counts of recipes, favorites and saved shopping lists, categories, recent recipes and shortcuts.
- Personal categories: initial categories on registration, create/rename/delete. Exactly one category per recipe. Protected “ללא קטגוריה” cannot be renamed/deleted; deleting other categories moves recipes there.
- Recipe CRUD: name, short description, optional uploaded image (default when absent), category, preparation minutes, servings, difficulty, dairy/meat/pareve, ingredients and ordered preparation steps. Confirm deletion. Ingredients use personal autocomplete catalog with creation of new names. Steps can be added, removed, edited and reordered.
- Fixed units: gram, kilogram, milliliter, liter, cup, tablespoon, teaspoon, unit, package, pinch, to taste, as needed. Positive decimal quantities; special nonnumeric units have no quantity.
- Catalog cards; search name, description and ingredients; filter category, food type, preparation time; sort recent, preparation time, alphabetical. Favorites toggle and dedicated view.
- Serving calculator: temporary proportional scaling of numeric quantities, original recipe unchanged. Special units unchanged.
- Shopping lists: select one or multiple recipes with selected servings; merge identical ingredients only with identical units, no conversions. Exclude items at home, edit quantities, add manual items, save multiple named lists, mark purchased, edit/delete lists, add recipes to existing lists. Saved lists are independent snapshots; recipe changes/deletions do not alter them.
- Recipe PDF direct download with selected servings, adjusted quantities, name, image, description, time, difficulty, food type and ordered instructions. jsPDF conditional on Hebrew/RTL, image and pagination test; browser print fallback requires review.

## Quality and scope
Loading, empty, error and success states; accessible controls, confirmations, responsive layouts. Every private operation checks ownership server-side. Validate input on both sides. No weekly menu, pantry inventory, public sharing, payment or AI features. PDF can be shared manually. Demo account/data for teacher later. Cloud deployment itself deferred to next class. Completion requires working end-to-end flows, tests, setup instructions and cloud-ready configuration.
