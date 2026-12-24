# Architecture
Single Git repository: frontend/ (Angular TypeScript), backend/ (Node.js Express TypeScript), docs/, root AGENTS.md, README.md, .gitignore. Angular standalone feature-based architecture: core, shared, layout, features/{landing,auth,dashboard,recipes,categories,favorites,shopping-lists,profile}; lazy routes, Signals, Reactive Forms, guards, interceptors, HttpClient/RxJS; no NgRx. Tailwind CSS and selected Angular Material controls. Backend src/{controllers,services,repositories,routes,middlewares,validators,types,config,utils}, app.ts, server.ts; prisma/, uploads/, tests/, .env.example. Controllers handle HTTP, services business logic, repositories data access. Prisma PostgreSQL, transactions for multi-record writes. Zod, Express security headers, cors, Sharp, express-rate-limit, dotenv, bcrypt, Vitest, Supertest. Choose compatible versions at setup.

## Schema (logical names, see [Prisma models](../backend/prisma/schema.prisma))
All IDs Int primary keys. FK relationships as indicated.
- RevokedToken: jti (unique UUID), expiresAt (indexed). No raw JWT or user data.
- Users: fullName, email unique, passwordHash, sessionVersion (Int, default 0), createdAt, updatedAt.
- Categories: userId FK, name, isDefault Boolean (protected uncategorized only), createdAt.
- Recipes: userId FK, categoryId FK, name, description, imagePath nullable, preparationTime Int, servings Int, difficulty enum Easy/Medium/Hard, foodType enum Dairy/Meat/Pareve, isFavorite Boolean, createdAt, updatedAt.
- Ingredients: userId FK, name.
- RecipeIngredients: userId (shared ownership key), recipeId FK, ingredientId FK, quantity nullable Decimal, unit enum, sortOrder Int.
- RecipeSteps: recipeId FK, stepNumber Int, instruction.
- ShoppingLists: userId FK, name, createdAt, updatedAt.
- ShoppingListItems: shoppingListId FK, ingredientName, quantity nullable Decimal, unit enum, isPurchased Boolean.
MeasurementUnit values correspond to fixed units in SPEC. Normalize email and personal ingredient/category names; unique per owner for category/ingredient names, unique step number per recipe. Positive numeric amounts/time/servings; null quantity only for special units. Prevent cross-owner associations. Recipe deletion cascades steps and recipe ingredients, not catalog ingredients; category deletion reassigns recipes transactionally; shopping list deletion cascades items. Shopping items store independent snapshot names.

### PostgreSQL enforcement

- Quantities use Decimal(12,4). The [initial migration](../backend/prisma/migrations/20260701000000_initial/migration.sql) adds CHECK constraints for positive times, servings and one-based positions, nonblank required text and valid quantities. Both quantity columns share one SQL predicate. ToTaste and AsNeeded require NULL. Other units require a positive finite value.
- Expression indexes use the same SQL function to collapse whitespace, trim and lowercase email and names without changing display text. Email is unique globally. Category and ingredient names are unique per owner. These expression indexes and CHECK constraints require SQL beyond the Prisma models.
- A partial unique index on Category.userId applies only to default rows. Zero default categories are allowed. T05 creates one atomically with the user. T14 protects its name, status and existence and moves recipes before deleting a regular category. No triggers.
- Composite foreign keys share userId between recipe and category and between each recipe line, recipe and ingredient. Unique owner/id pairs are required as FK targets. Referenced users, categories and catalog ingredients cannot be deleted. Ownership checks on API requests are still required.
- Unique recipe/position pairs support ordered reads. Recipe indexes cover owner with category, creation date or favorite flag. Other indexes support ingredient references, lists by owner/date and items by list. Field lengths are defined in the Prisma models.

## REST API (prefix /api)
- POST /auth/register, /auth/login, /auth/logout; GET /auth/me; PATCH /users/me, /users/me/password.
- GET/POST /recipes; GET/PUT/DELETE /recipes/:id; PATCH /recipes/:id/favorite; GET/PUT/DELETE /recipes/:id/image. GET collection supports search/filter/sort/favorites.
- GET/POST /categories; PATCH/DELETE /categories/:id.
- GET /ingredients (autocomplete).
- GET/POST /shopping-lists; GET/PUT/DELETE /shopping-lists/:id; POST /shopping-lists/preview; POST /shopping-lists/:id/recipes; PATCH /shopping-lists/:id/items/:itemId.
- GET /dashboard.

## Personal categories (T14)

The guarded, lazy Angular route `/app/categories` uses the shared session
interceptor. All four endpoints require authentication. Writes also require
an allowed Origin and the session CSRF token. The owner always comes from the
authenticated session. The public fields of a category are `id`, `name` and
`isDefault`.

| Request | Success |
| --- | --- |
| GET /api/categories | 200 array, default first, then database name order and ID |
| POST /api/categories | 201 created category |
| PATCH /api/categories/:id | 200 renamed category |
| DELETE /api/categories/:id | 204 after reassignment and deletion commit |

POST and PATCH accept only a string `name`. Reject control characters and
unpaired surrogates before trimming and collapsing whitespace. Count 1–80
Unicode code points after cleaning and preserve case for display. PostgreSQL
enforces per-owner uniqueness through `category_name_normalized`. Map Prisma
P2002 to a duplicate only when the PostgreSQL adapter identifies that index.
IDs must be positive decimal Int32 values without leading zeroes.

Invalid input returns 400. Foreign and missing IDs both return 404.
The 409 errors distinguish `Category already exists`, `Protected category`
and `Category changed`. Check the default flag and constrain the final mutation
by owner, ID and non-default status. The four regular starter categories are
editable. A missing default aborts deletion with 503.

In a serializable transaction, resolve the owned source and the owner's
default, move only that owner's recipes in the source, then delete exactly
one category. Retry the whole transaction only on P2034 (confirmed conflict
or deadlock rollback), at most three attempts total. Report exhausted retries
or a concurrent foreign key conflict as 409. Never replay ambiguous writes.
The UI refreshes via GET after success and offers a manual refresh after
uncertain delivery. It discards responses from a previous session.

## Security and reuse
JWT in HttpOnly cookie, bcrypt hashes, short expiry, CSRF protection, login rate limit, HTTPS and Secure cookies in production, restricted CORS. See the authentication policy below. Server-side ownership on all private reads/writes, including images and nested IDs. Parameterized ORM access, validation, centralized errors, no secret logging. AuthMiddleware, ErrorMiddleware, reusable ownership checks and validators. Shared serving calculation rules and shopping aggregation logic; avoid duplicate implementations where feasible across client/server; confirm shared-code strategy before T24. RecipePdfService client-side. ImageStorageService stores unique validated uploads locally, DB stores identifier/path, uploads excluded from Git; private authorized access, cleanup on replacement/deletion, configurable directory. Cloud persistent volume or external storage later; no provider selected. Environment configuration for API origin, DB, JWT and storage; .env.example contains placeholders only. Test two-user isolation, CSRF, invalid inputs, transactions, uploads and business rules. Cloud deployment not authorized yet.

### Temporary Effect override

The backend overrides only the Effect dependency of `@prisma/config@7.10.1`,
replacing its exact 3.20.0 pin with 3.22.1 for
[CVE-2026-121707](https://github.com/advisories/GHSA-7589-6fvf-x4pw).
This differs from Prisma's tested dependency set. Verify native Prisma
generation, validation, migration deployment and status on a disposable
Windows database before adoption.

Review this override on every Prisma update because the selector is version-specific.
Remove it when a compatible stable Prisma release resolves a patched Effect
version independently. Confirm with a clean install, the resolved dependency
tree, both full and production-only audits, native Prisma checks and the
complete regression suite.

## Authentication

Express issues a two-hour HS256 JWT using jose and a dedicated Base64 key
(at least 32 random bytes). Require typ JWT, issuer the-cook-book-api, audience
the-cook-book-web, a positive integer user ID in sub, UUIDv4 jti and valid iat
and exp exactly 7200 seconds apart. No refresh token. The JWT lives only in
a host-only HttpOnly SameSite=Lax cookie at /, named cookbook_session locally
and __Host-cookbook_session with Secure in production. Use HTTPS in production.
Auth responses use no-store. Never log credentials, cookies, tokens or hashes.

The API checks exact origins before credentialed CORS. Writes require Origin,
including non-browser calls. Login and registration accept JSON. The Angular
development proxy uses the browser's origin. Other allowed origins must send
credentials and explicitly read the exposed X-CSRF-Token header. Lax supports
same-site deployment. A truly cross-site deployment needs a cookie policy review.

Use authenticate before protected handlers and requireCsrf after authenticate
on authenticated writes. Login and me return an HMAC-SHA256 of the active jti
in X-CSRF-Token, signed with a separate key and compared in constant time.
The server checks the revocation table and loads current public user fields
on every authenticated request. Logout persists the jti before clearing the
cookie. A database failure denies access with 503. Successful logouts initiate
best-effort expired-row cleanup at most once per hour per process.

Registration counts all attempts that pass Origin checks, including successes,
before JSON parsing or bcrypt. It allows 20 attempts per IP per 15 minutes,
then returns 429 with Retry-After. Its process-local counter is independent
of login and uses the same IP normalization and proxy policy.

Login allows 20 failures per IP and five per IP plus normalized email in
15 minutes. In-flight requests count until success. Keys use an ephemeral
HMAC for the identifier. Unknown accounts still incur bcrypt work.
Express proxy trust is off, so forwarded IP headers are ignored. Clients
behind the development proxy may share a quota. Before production configure
only trusted proxy addresses with sanitized forwarding headers and replace
process-local counters with shared storage for multiple instances.

### Profile and session versions

Each new JWT carries the nonnegative integer sessionVersion read alongside
the password hash at login. Authentication requires a matching User version
on every protected request. After migration, existing users start at zero
and tokens without a version require login again. Individual logout still
uses RevokedToken.

Both profile PATCH routes require Origin, authentication and CSRF. The server
takes the owner from the session. Updating /users/me changes only fullName
and returns id, fullName and email without invalidating sessions.
For /users/me/password, verify currentPassword with bcrypt and validate
newPassword using the registration policy. Limit failures to five per user
per 15 minutes in the current process. One conditional update matches the
user ID, version and previous hash, replaces the hash and increments the
version. Only one concurrent change can win. All previous sessions then
fail authentication, without writing individual revocations. Clear the cookie
after the update and return 204. If the response is lost, require fresh
verification and do not announce success or retry the mutation automatically.

## Personal ingredient catalog (T15)

Authenticated GET /api/ingredients accepts only an optional single string
`q`. Missing or blank search text returns 200 with an empty array. Invalid
parameters return 400 with `{"error":"Invalid ingredient query"}`. The shared
origin, no-store and authentication rules apply. Search never writes. Return
up to ten owned `{id, name}` suggestions, ranking exact matches before prefixes
and other literal substrings, then sorting by normalized key and ID.

Use the category display-name validator with a 120-code-point maximum for
ingredients. Only search allows a blank value. Reject controls and unpaired
surrogates before whitespace cleanup. PostgreSQL `normalized_key` and the
`ingredient_name_normalized` expression index determine identity per owner.

**T16 must call resolveIngredients(tx, session, names) inside the same
READ COMMITTED transaction as the recipe and its lines.** Use the authenticated
session and ordered names, never owner IDs or ingredient IDs from the form.
Validate the whole batch before insertion. Insert distinct keys in key order,
taking the earliest submitted spelling per new key and preserving existing
names on conflict. A separate SELECT needs a fresh statement snapshot to see
a concurrent insert that committed while the first statement waited. Stronger
isolation does not guarantee this visibility. Return one stored ID and name
per input position, including repeated lines. Propagate failures to roll back
the entire transaction. Never replay uncertain writes. Keep catalog records
when recipes are deleted.

The T18 form can offer suggestions while allowing new free text. Discard
superseded responses and clear suggestions on session changes. Only a
successful recipe transaction persists new ingredients.

## Personal recipe API (T16)

All routes require the authenticated session. Mutations also require an allowed
Origin and the session CSRF token. POST and PUT accept application/json up to
2 MiB. Send compact UTF-8. A maximum-length recipe fits using literal Unicode,
but escaping every supplementary character as a surrogate pair or adding
excessive whitespace can exceed the byte limit (413).

| Method and path | Success |
| --- | --- |
| GET /api/recipes | 200 array of owned summaries, newest created first then descending ID |
| GET /api/recipes/:id | 200 detail |
| POST /api/recipes | 201 detail and Location |
| PUT /api/recipes/:id | 200 detail after full replacement of editable content |
| PATCH /api/recipes/:id/favorite | 200 confirmed `{ id, isFavorite }` |
| DELETE /api/recipes/:id | 204, missing or foreign IDs give 404 |

The unpaginated collection returns compact summaries. Without parameters it
returns all owned recipes in descending creation and ID order. See T21 for
optional filters and ordering. Response size grows with the number of matches.
Path IDs are positive decimal Int32 values without leading zeros.

POST and PUT share one strict body. Require name (1–150 Unicode code points),
description (1–1000), positive Int32 categoryId, preparationTime in minutes and
servings, difficulty (Easy, Medium, Hard), foodType (Dairy, Meat, Pareve),
ingredients and steps (1–100 entries each). Recipe names may repeat. Allow the
owner's default category. Descriptions and instructions preserve internal
line breaks as LF. Steps contain only instruction (1–3000 code points).

Ingredient lines require name (T15), unit (MeasurementUnit) and quantity.
ToTaste and AsNeeded require explicit null. All other units including Pinch
require positive decimal strings, 0.0001 through 99999999.9999, with an
integer part, no extra leading zeros and at most four fractional digits.
Reject signs, exponents and excess precision before the database can round.
Repeated ingredients remain separate lines. Array order determines one-based
sortOrder and stepNumber. Clients cannot submit IDs for lines or catalog
ingredients, positions, owner, timestamps, image paths or favorite state.

Summaries return id, name, description, category (id and name), preparationTime,
servings, difficulty, foodType, isFavorite, createdAt and updatedAt. Details add ordered
ingredients (ingredientId, canonical name, quantity, unit, sortOrder) and steps
(stepNumber, instruction). Quantities use plain decimal strings without
trailing fractional zeros, or null. Standalone GETs use REPEATABLE READ
because Prisma loads related rows in separate queries.

Invalid bodies return 400. Schema errors include up to 20 issues with
allowlisted paths and zero-based array indexes. Codes are invalid_<field>,
invalid_input or unexpected_fields. Unsupported media types return 415.
Missing or foreign resources return 404. Confirmed write conflicts and the
specific category foreign-key race return 409. No automatic mutation retries.

Create and update use one READ COMMITTED transaction. Check category ownership,
write the owned parent, resolve T15 names, replace children in bulk and read
the saved detail before commit. PUT always updates the parent first to serialize
child replacement and preserves imagePath, isFavorite and createdAt. Last
serialized write wins. A stale submission can overwrite a more recent edit.
Failures roll back parent, children and newly created catalog entries together.

DELETE scopes the parent by owner and ID. PostgreSQL cascades to its lines
and steps, preserving catalog ingredients and shopping snapshots. The same
delete statement returns the former private image key for post-commit cleanup.

## Private recipe images (T17)

Recipe summaries and details expose only `hasImage` for the image association.
It indicates a database reference, without a filesystem probe. A future client
can use a local default asset when false. A normal recipe PUT preserves the
association. Never accept imagePath from a client or expose uploads as static
assets. Use the authenticated recipe ID routes below.

| Method on /api/recipes/:id/image | Contract |
| --- | --- |
| PUT | Send a single raw JPEG, PNG or WebP with its matching Content-Type. Upload and replacement return 204. |
| GET | Return private inline image/webp, no-store and nosniff. Use same-origin access or an authenticated CORS fetch. Absent image, absent recipe and foreign recipe return 404. |
| DELETE | Clear the association. Return 204 even when already empty for an owned recipe. |

Existing Origin and session CSRF rules apply to writes. Authentication, CSRF,
owner lookup and two-slot process admission precede buffering. Use identity
encoding and at most 5 MiB. Invalid content returns 400, unsupported media
415, exceeded limits 413 and storage or processing unavailability 503.
Recheck the association once if the file disappears during retrieval. A
persistently missing referenced image requires investigation. A stream
already opened for an authorized reader may finish after replacement.

Sharp 0.35.6 (Apache-2.0) and native libvips (LGPL, see the platform package
notices for all codecs) require platform-specific optional dependencies.
Install on the target OS with Node 24 and retain applicable notices. Accept
only still images up to 25 million pixels and 10,000 pixels per side. Decode,
auto-orient, fit inside 2048 × 2048 without enlargement, strip metadata and
encode quality-85 WebP, maximum 5 MiB. Revisit codecs and native advisories
before upgrades. The two-slot limit is per process. Provide request timeouts,
capacity monitoring and appropriate memory and disk limits in deployment.

### Storage and consistency

IMAGE_STORAGE_DIR defaults to uploads/recipes relative to backend. In production
set an absolute external path on a private persistent volume. Use a dedicated
application-owned directory (0700 on POSIX, private ACLs on Windows), trusted
ancestors and a filesystem supporting same-directory hard links. Do not share
the root with another application or database. Keep in-repository files under
the ignored backend/uploads directory. Never use frontend or static output.
Back up the database and volume together. No cloud provider is configured.

Only UUID v4 .webp identifiers are associated with recipes. Write a private
exclusive .part file, flush and close, publish via a no-overwrite hard link
and remove the staging entry. Directory sync is skipped on Windows. The
database and filesystem have separate commit boundaries. Process outside
the transaction, then lock the owned recipe FOR UPDATE at READ COMMITTED,
capture the actual previous identifier and update only the association.
A confirmed failure before commit cleans the unassigned candidate. After an
uncertain commit retain both candidates, check a new assignment when possible
and never replay the mutation. Refresh recipe state after an uncertain response.
After successful replacement, removal or recipe deletion, cleanup failure
produces a warning without reversing success. A crash may leave orphan files.

### Offline recovery

From backend with the matching environment, build using npm run build.
Verify that DATABASE_URL and IMAGE_STORAGE_DIR are the correct pair before
proceeding. Back up both. Stop all API instances, jobs and other writers,
drain pending requests and transactions, and prevent automatic restart.
Independently verify that no writers remain and keep them stopped throughout.

1. Run `npm run images:reconcile -- --dry-run` (also the default).
2. Review missing references and eligibility counts. Investigate unexpected
   results before applying. Restore missing active files from backup.
3. Only with exclusive offline access run
   `npm run images:reconcile -- --apply --offline-maintenance`.
4. Repeat dry-run, resolve any failures, then restart. Recheck recent orphans
   after 24 hours in a later maintenance window.

The tool reads a complete counted REPEATABLE READ inventory in batches of
500 before filesystem cleanup. Inventory errors abort cleanup. It skips
unknown names, links, directories, referenced entries and files younger than
24 hours. Missing references and removal failures yield a nonzero exit.
The maintenance flag is an operator acknowledgement. Neither the flag nor
file age proves quiescence. The script cannot detect all writers, wrong
database/volume pairings or writes after the inventory snapshot. Running it
online risks deleting an image between publication and database assignment.

## Private recipe editor (T18)

The guarded lazy routes `/app/recipes/new` and `/app/recipes/:id/edit` share a
typed Angular form. Read categories with CategoriesService and details with
RecipesService. Angular handles controls and field feedback. T16 remains
authoritative for validation and ownership. Send only editable fields, decimal
strings or explicit null for ToTaste and AsNeeded, and ordered rows without
IDs or positions. Display names share the T14 cleanup rules. T15 suggestions
are optional, literal, debounced for 300 ms and scoped to the active input.

Keep drafts, image files and previews in memory. Guard route and parameter
changes and consult the same confirmation before voluntary logout. Browser
exit warnings are best effort. Authentication loss clears private state
without asking. The interceptor provides credentials and CSRF protection.
Use authenticated Blob GETs for image previews and release object URLs.
Preliminary byte and canvas checks limit local preview work. T17 checks the
actual file. Use raw binary PUT or DELETE only on explicit save.

A recipe save and an image change commit separately. Record the confirmed
recipe ID before any image request. Keep the editor open on partial success,
allow image-only recovery, and replace the creation URL with the catalog URL
after resolution. Skip unchanged metadata. Never automatically replay writes.
After uncertain delivery, inspect current state for known IDs. A lost creation
response has no reliable lookup key because names can repeat. Block another
submission in that editor. Leaving the page loses this in-memory protection.
Concurrent edits remain last-write-wins.

## Personal recipe catalog (T19)

The guarded lazy route `/app/recipes` requests the signed-in owner's summaries
through RecipesService. Preserve server order and track cards by ID. Cards link
to details and the editor without per-card category or detail requests.
Editing stays in place on save.
Cancel and return use the existing draft guard.

After creation and resolution of any image change, pass the confirmed ID
as transient navigation info. Highlight only a matching server result.
Navigation failure keeps the confirmed identity in the editor. A list
failure or missing result allows a read retry without replaying any write.

The editor and cards share authenticated stored-photo loading. A catalog
observer admits cards within 300 CSS pixels vertically and releases their
Blob URLs outside that range. Limit image GETs to four at once. Without
IntersectionObserver all photo cards are eligible under the same limit.
There are no thumbnails or persistent client caches. Session changes and
destruction cancel work and release references.

## Recipe details (T20)

Catalog titles open the guarded lazy route `/app/recipes/:id`. Direct edit
links and the editor's draft guard remain available. Each visit reads the
owned detail from the server, including its ordered lines and instructions.
The page uses the shared stored-photo loader only when `hasImage` is true.
Route and session changes cancel pending work and dismiss confirmation.

The category and recipe flows share an RTL confirmation dialog. A recipe
DELETE requires explicit consent for the current recipe and session. Only
204 clears the page as a confirmed deletion and returns to a fresh catalog
with transient success feedback. Missing and foreign recipes share one
unavailable state. An uncertain result requires a GET before another
confirmation. The client never deletes the associated photo separately.

## Catalog search and filters (T21)

Only GET /api/recipes accepts these optional scalar recipe list parameters.
Reject unknown, repeated or invalid values with 400.

- `q` is trimmed, 1–150 Unicode code points, without controls or unpaired
  surrogates. Match literal case-insensitive substrings in the recipe name,
  description or any linked ingredient name. Escape backslash, percent and
  underscore for PostgreSQL ILIKE. The relation predicate returns each
  matching recipe once.
- `categoryId` and `maxPreparationTime` are positive decimal Int32 values
  without leading zeros. Minutes are inclusive. `foodType` is Dairy, Meat
  or Pareve. Intersect all filters with the authenticated owner's scope.
- `favoritesOnly` accepts only the literal `true` when present. Intersect the
  favorite flag with ownership and all other filters before sorting.
- `sort` defaults to `recent`. Use `time` for shortest first or `alphabetical`
  for Hebrew ascending order. Both break ties by recent order. The service
  applies a stable Hebrew Intl.Collator sort to the matching summaries after
  the read transaction, independently of the database locale. Revisit this
  in-memory step if pagination is introduced.

The personal catalog starts with a plain GET on each entry. Load category options once
after a nonempty result, with independent retry. Debounce typed searches for
300 ms. Other controls and reset apply immediately. Superseded requests and
photo resources are released. A filtered empty result offers reset instead
of the first-recipe prompt. Query values stay out of browser navigation state.

## Favorites (T22)

PATCH /api/recipes/:id/favorite requires an authenticated session, allowed
Origin and CSRF token. Accept only a JSON object with one boolean field
`isFavorite`. Set the requested value in an owner-scoped update. Missing
and foreign recipes return the same 404. Recipe editing preserves this flag.

The protected /app/favorites route configures RecipeCatalog to include
`favoritesOnly=true` on every list request, including reset and retry.
Distinguish an empty favorites list from a search with no matches.

Cards and details share FavoriteButton. Apply confirmed changes only to the
same recipe and session. Removing a favorite from Favorites releases the
card's photo and moves focus to the heading. RecipesService tracks pending
writes by session and recipe so duplicate writes are blocked and subsequent
list and detail reads wait for relevant writes. After an uncertain result,
the button checks the saved detail with GET before allowing another change.
Never replay PATCH automatically.

### Consolidated local Windows review after T22

After T22, pause for practical approval. Keep per-ticket automated and browser
verification throughout. Follow the
README with native Node 24, npm ci in each project, PostgreSQL 17, separate
local database credentials and secrets, committed migrations and a private
hard-link-capable image directory. Verify Prisma generation and migration
status and native Sharp on Windows. Run Express on port 3000 and Angular on
localhost:4200 with the development proxy. Review T14 categories and dialog,
create a recipe with a real photo, reload its edit URL, exercise suggestions,
special units and step reordering, then edit, preserve, replace and remove
the photo. Check mobile and desktop RTL layout, keyboard use and recovery.
Check catalog visibility after creation, private photos, account isolation
and the approved T20–T22 flows. Obtain owner approval before continuing.

## Personal dashboard (T23)

The guarded, lazy-loaded /app page reads GET /api/dashboard once per entry
after pending favorite writes in the current session settle. The API uses
the authenticated user ID for every query in one PostgreSQL REPEATABLE READ
transaction. It groups recipes by favorite status for `recipeCount` and
`favoriteCount`, counts saved lists for `shoppingListCount`, and reuses the
category list and recipe summary queries for `categories` and `recentRecipes`.
The database returns at most six recipes, newest creation first with descending
ID as the tie-breaker. The shared serializer exposes hasImage without storage
paths. The shopping-list total is informational.

RecipeCard uses the same scoped CatalogPhotos provider and private photo
lifecycle as the catalog. Confirmed favorite transitions update the visible
card and total locally. A missing recipe triggers a new snapshot to reconcile
both totals and fill the vacant slot. Navigation or session loss cancels the
read and releases cards. Error recovery retries the read without replaying writes.

## Temporary serving calculator (T24)

RecipeDetails initializes a local reactive control on every successful recipe
load. The shared positive Int32 check applies to the serving count. Invalid
input leaves the last valid quantities visible. Reset restores the saved
servings. Favorite changes preserve the selection. Scaling never updates
the recipe, editor, storage or API.

For each numeric line (including Pinch), scaleQuantity reads the original
decimal string and returns a reduced BigInt ratio multiplied by selected
servings divided by original servings. Keep that ratio for further calculations.
ToTaste and AsNeeded retain null quantities. Only formatQuantity produces
display text. It uses exact decimals through four places, then mixed or proper
fractions for reduced denominators up to 16. Remaining values round half up
to four places with ≈, or show <0.0001 below that threshold. Quantities use
left-to-right isolation within the Hebrew notebook.

## Shopping list preview (T25)

POST /api/shopping-lists/preview accepts an authenticated, Origin-checked
and CSRF-protected JSON request (8 KiB maximum). Send only
`{"recipes":[{"recipeId":12,"servings":6}]}`. Select 1–50 distinct recipes
with positive Int32 IDs and serving counts. Reject duplicate IDs, extra
fields, query parameters and malformed selections with 400.

Read the owned recipes and their ordered ingredients together in one
REPEATABLE READ snapshot. Missing and foreign IDs both fail the whole
request with 404. No shopping lists, ingredients or recipes are written.
Return 200 with `{"items":[{"ingredientId":7,"name":"Flour","unit":"Gram","quantity":"375.5"}]}`.
Preserve first appearance in selection order and then ingredient sortOrder.
Group by canonical ingredient ID and unit only. ToTaste and AsNeeded each
remain separate with null quantities. Pinch is numeric. Never convert units.

The API and T24 import the pure TypeScript arithmetic in
`backend/src/shared/quantity.ts`. The frontend compiler root covers the
repository so both builds can use this source without an extra package.
The frontend retains its own display policy. The preview sums reduced
BigInt ratios before rounding half up once to four places. Return plain
decimal strings without trailing fractional zeros. Reject the entire preview
with 422 if an exact total exceeds 99999999.9999 or rounds to zero.

## Saved shopping lists (T26)

All paths below are relative to /api/shopping-lists. Authenticate every
request and check Origin and CSRF for writes. Use strict JSON bodies,
including for DELETE, and omit query parameters. List names and ingredient
names use the existing whitespace cleanup and 1–120 code point limit.
List names can repeat. A snapshot item contains name, unit, quantity
(decimal string or null following the recipe measurement rules) and optional
boolean isPurchased (default false). Never submit database IDs as item fields.

| Request | Body and result |
| --- | --- |
| GET / | Owned summaries (id, name, createdAt, updatedAt), newest updatedAt then highest ID first |
| GET /:id | Summary plus items in ascending item ID order, including item IDs and purchase flags |
| POST / | Required name, optional T25 recipes and/or items. Empty lists allowed. Returns 201 with detail |
| PUT /:id | Required updatedAt and name. Omit items to preserve all lines. Supplying items replaces all lines with new IDs, including clearing with [] |
| DELETE /:id | updatedAt only. Returns 204 and cascades to this list's items |
| POST /:id/recipes | updatedAt and T25 recipes (1–50 unique selections) |
| POST /:id/items | updatedAt and one item with name, unit and quantity, initially unpurchased |
| PATCH /:id/items/:itemId | updatedAt and at least one of quantity or isPurchased. Quantity must match the stored unit |
| DELETE /:id/items/:itemId | updatedAt only. Removes one owned item |

POST / and PUT accept up to 5,000 submitted manual lines and 4 MiB JSON.
Other writes accept 8 KiB. Successful edits and additions return 200 with
the entire updated detail. Use its updatedAt verbatim (UTC ISO timestamp
with milliseconds) on the next mutation. Invalid input returns 400.
Unknown or foreign resources return 404, including items outside the named
list. A version conflict returns 409. Reload before deciding on another
change. Never blindly replay an addition.

Each write runs inside one REPEATABLE READ transaction. For existing lists,
a conditional UPDATE on parent ID, owner and supplied version locks the
parent before any child change. Set updatedAt to the later of the current
time and the previous version plus one millisecond. A stale version or
serialization conflict aborts the transaction. Invalid items, unavailable
recipes and quantity failures roll back the whole write, including the version.

Snapshots store names and measurements without recipe or ingredient links.
Recipe edits and deletion cannot change them. Combine existing lines first,
then recipe totals in T25 order, then manual entries. Use PostgreSQL
normalized_key on names and match only equal units. Preserve first spelling
and existing IDs on additions. A merged line becomes unpurchased, including
a repeated special unit. Ordinary quantity edits preserve the flag unless
explicitly changed. Aggregate exact T25 ratios with stored decimals before
one final rounding and the same 422 range checks. Later mutations start
from the stored Decimal(12,4) snapshot. No fractional remainder is persisted.

## Shopping list UI (T27)

The header and dashboard link to the protected /app/shopping-lists index.
It loads summaries and confirms list deletion. The lazy /new and /:id
routes under that index share ListEditor. RecipeSelector uses recipe
summaries and the positive integer validator for both preview and append.
Manual entry and the recipe editor share ingredient suggestions, measurement
fields, decimal validation and special-unit handling.

A new list starts with T25 preview or an empty manual draft. Keep drafts in
memory for the active session only. Exclusion is reversible. Create sends
the name and included edited lines without recipe selections or IDs so the
server cannot re-add excluded ingredients. Reopen the returned ID on success.
Saved edits use individual T26 operations. Rename sends no items. Append
sends recipe selections for server-side aggregation. A confirmed response
replaces the snapshot, its version and purchased progress together.

ShoppingListsService uses the existing authenticated HTTP interceptor.
Serialize changes by disabling editing during a request. Bind callbacks
to the current session and route, cancel subscriptions on exit and clear
private state on expiry. UnsavedChanges and beforeunload guard pending edits.
A reload after leaving discards unsaved data.

On 422 retain the form for correction. A numeric addition that would leave
the saved quantity unchanged also returns 422. On 409 or uncertain delivery,
read the current list and preserve pending input until explicit review.
If creation was uncertain, show saved lists for inspection in a separate
tab. Names can repeat and the API has no creation idempotency key, so the
client cannot reliably infer a match. For uncertain list deletion refresh
the index. Never automatically replay a write.

## T28 · Recipe export

RecipeDetails snapshots the selected serving count and T24 display lines. RecipeFacts shares the localized metadata. RecipePdfService draws text with local fonts and the browser's bidi engine, using dynamically imported jsPDF for A4 output. The renderer uses the existing private image element. Failed images are omitted with a notice. No recipe data goes to an export server. The route subscription, session, recipe and serving selection must remain current through encoding and download. Export releases its canvas and temporary download URL. The existing photo lifecycle owns the source URL. Downloaded files remain on the user's device after logout.

The direct PDF contains raster pages. For selectable text or generation failures, use the separate print action. Print styles suppress navigation and controls while preserving selected quantities. See [T28 feasibility](PDF-FEASIBILITY.md#t28--canvas-export).

## T30 · System and security verification

Base `ea10c89`, Linux, Node 24.22.3, PostgreSQL 17.12. Each full suite ran once.
Backend unit tests passed 120/120, PostgreSQL integration tests 193/193 and
Angular tests 227/227 (540 total). Both typechecks and builds passed. The
existing pg concurrent-query deprecation and optional jsPDF CommonJS build
warnings remain.

A fresh loopback-only cluster held separate cookbook_test (integration) and
cookbook (browser) databases. Both destinations and the cluster directory
were checked before applying the three committed migrations. Prisma's engine
checksum download returned HTTP 403, so psql applied the SQL in order with
error-stop and one transaction per migration. No checksum bypass was used.
This verifies the SQL, not Prisma deployment or migration history. The app
used disposable secrets and a private external image directory (0700).

Chromium 156 used the production frontend with the local proxy and real
Express API. Registration, login, profile rename, password change, rejection
of a second old session and fresh login passed. The recipe fixture and WebP
upload used the API. A temporary browser script initially expected a redirect
after edit. Checking the actual inline success state instead confirmed the
edit. Ingredient search, favorite persistence, serving adjustment and PDF
download passed. At 360px, preview, save, purchase, quantity edit and reload
passed. Deleting the recipe preserved the saved snapshot. A second account
received 404 for the private recipe, image and list.

The auth integration tests now check credentialed origin and CSRF header
exposure on session restoration in development and production modes, and
absence of permission headers on denied preflight. Existing tests cover
production cookie flags, strict origin and secret validation, revocation,
CSRF, ownership, malformed inputs and private uploads. Git checks confirmed
ignored local environment files and uploads, with empty signing secrets in
the tracked example. Express sets no-store, nosniff, DENY framing, no-referrer and a restrictive
API-only CSP before Origin checks. Production adds one-year HSTS without
subdomain coverage. Image responses retain their private caching policy.
No live TLS or proxy deployment was tested. Verify HTTPS termination,
forwarded headers and the separate frontend document policy before release.

After the final header and registration changes, 68 focused backend tests
and three Angular auth-form tests passed. Both typechecks and builds passed.
The production-mode Express probe confirmed the headers and disabled proxy
trust. A forwarded address did not bypass the registration quota.

### Outstanding decisions and pre-deployment requirements

- **Resolve [#35](https://github.com/chayarivka/the-cook-book/issues/35) before deployment.**
  The frontend audit reported zero findings. Backend audit reported two high
  entries for one advisory, GHSA-f763-mv98-7rv9, affecting mysql2 3.24.4
  through Prisma 7.10.1. The project uses PostgreSQL only. Keep remediation
  separate and recheck compatibility and audits. The scoped Effect 3.22.1
  override was confirmed unchanged.
- Registration returns 201 for a new address and 409 for an existing one.
  This discloses account membership even if the UI message changes. The
  independent registration quota reduces volume but cannot prevent individual
  lookups. Changing the 201/409 behavior requires separate owner approval.
- Native Windows remains unverified. Follow the consolidated Windows review
  above, including Prisma generation, validation, migration deployment/status
  on a disposable database, Sharp, private ACLs and hard links. Linux tests
  do not establish Windows filesystem behavior or owner visual approval.
