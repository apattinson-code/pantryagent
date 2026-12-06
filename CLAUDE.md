# Pantry — project instructions for Claude Code

Pantry is a **local-first** kitchen inventory, weekly meal planner, shopping list and cooking assistant for a couple in London. The goals: delicious, healthy food (gentle weight loss, high protein and fibre), less food waste, and less time spent planning and shopping.

## Ground rules

- **No paid APIs or external services** without asking the user first. The AI features run through Claude Code agents in this repo, not through API calls from the app.
- **Zero runtime dependencies.** Node ≥ 20 standard library only; plain ES modules in the browser; no build step. Don't add npm packages without asking.
- **Personal data stays local** in `data/pantry.json` and `data/uploads/` (both gitignored). Never commit them. Never read or print the whole file into chat: use the CLI.
- Clearly label anything that needs an integration. The app has a "What works, and what needs an integration" section on the *Your table* page; keep it accurate.
- British English and UK conventions throughout: grams/ml, °C with fan temperatures, £, supermarket aisles.

## Run it

```bash
npm start            # http://localhost:4321  (PORT=… to change)
npm test             # unit + API/CLI workflow tests (node:test, isolated temp data dir)
npm run test:e2e     # browser walkthrough with Playwright, if installed
```

`PANTRY_DATA_DIR` points the app, CLI and tests at another data folder; `PANTRY_TODAY=YYYY-MM-DD` pins "today" (used by tests).

## Layout

```
server.mjs              HTTP server: static files, /lib for the browser, JSON API under /api
lib/                    Shared logic, imported by the server, the CLI, the tests AND the browser
  ingredients.mjs       Ingredient catalogue: aisle, storage, shelf life, nutrition/100 g, pack size & price, aliases; fuzzy matching
  units.mjs             Unit conversion (everything goes through grams), quantity-line parsing, formatting
  inventory.mjs         Dates, expiry status, new items, FIFO deduction when cooking
  plan.mjs              Week structure (Mon–Sun × breakfast/lunch/dinner) and slot modes
  shopping.mjs          Plan minus inventory, so aisles, packs, cost
  nutrition.mjs         Recipe nutrition per serving, targets
  recommend.mjs         Local suggestion engine + week auto-fill (expiry, reuse, ratings, effort, nutrition, variety)
  receipt.mjs           Receipt text / photo detections become inventory candidates with confidence and review flags
  validate.mjs          Recipe validation (shared by API, CLI, editor)
  store.mjs             JSON persistence (atomic writes), default preferences, backups. Node-only.
  seed-recipes.mjs      Starter library (26 recipes)
  demo.mjs              Sample kitchen
scripts/pantry.mjs      CLI used by Claude Code agents (and humans): `node scripts/pantry.mjs help`
public/                 index.html, styles.css, fonts/, js/core.js + js/views/*.js (one file per page)
.claude/agents/         meal-planner.md, pantry-scanner.md
.claude/commands/       /plan-week, /scan-photos, /what-to-cook
tests/                  *.test.mjs (node:test), e2e/run.mjs (Playwright)
```

## Data model (`data/pantry.json`)

`preferences` (diet, budget, time limits, batch day, office days, effort, targets, household, dislikes, liked cuisines, favourites, notes) · `inventory[]` (`ingredientId`, quantity, unit, location, purchased, expires; leftovers have `kind: "leftover"`) · `recipes[]` (seed, user and agent recipes; `nutrition` is computed on save) · `customIngredients[]` · `plans{weekStartMonday: {days[]: {date, meals: {breakfast|lunch|dinner: slot|null}}}}` · `history[]` (cooked meals with rating/comment) · `scans[]` (photo/receipt intake: `pending` → `review` → `done`) · `shopping` (checked keys, extras) · `agentNotes[]`.

Slot modes: `cook` (adds to shopping), `leftovers` (from a batch; `batchOf` points at the source slot), `eat-out` (kcal estimate only), `skip`. `packed: true` marks an office lunch.

## Working on agent tasks

- **Always go through the CLI** (`scripts/pantry.mjs`) to read and write data. It validates everything the same way the app does.
- Meal planning → the `meal-planner` agent (`/plan-week`, `/what-to-cook`).
- Photo identification → the `pantry-scanner` agent (`/scan-photos`). Photos are in `data/uploads/`; the scanner looks at them with the Read tool and posts calibrated-confidence results. The user confirms uncertain items in the app before anything is saved.
- Recipes need catalogue ingredient ids (`node scripts/pantry.mjs ingredients <word>`). Add missing ingredients with `add-ingredient`, using honest nutrition values.

## Code conventions

- Keep `lib/` free of Node-only imports (except `store.mjs`), because the browser imports it directly from `/lib/…`.
- Views render with template strings: always pass user and agent text through `esc()`.
- Design language: warm paper (`--paper`), olive accents, Fraunces for display and Inter for UI, hairline rules, no shadows on cards, no stock imagery (recipe "covers" are typographic). Avoid generic SaaS patterns: no gradients-on-everything, card soup or emoji UI.
- Add a test to `tests/` for any change to `lib/` behaviour; run `npm test` before committing.
