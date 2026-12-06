# Pantry

A personal kitchen journal for two: what's in the fridge, freezer and cupboards; what to cook this week; what to buy; and how it all adds up nutritionally. It runs on your own computer. The AI parts (meal planning with new recipes, and recognising groceries from photos) run through **Claude Code**, so there's no API key and no paid service.

## Launch

You need **Node.js 20 or newer** ([nodejs.org](https://nodejs.org)). There's nothing to install beyond that.

```bash
cd pantryagent
npm start
```

Open **http://localhost:4321**. To use it from your phone on the same Wi-Fi, run `HOST=0.0.0.0 npm start` and visit `http://<your-computer's-IP>:4321`. Note that this exposes it to everyone on your network.

Your data is saved in `data/pantry.json` (photos in `data/uploads/`). Back it up by copying that folder, or use *Your table → Download a backup*.

## A first ten minutes

1. **Today** → *Load sample kitchen* to see everything working with realistic data, or go to **Kitchen** and add your own.
2. **Kitchen** → *Add item* (use-by dates fill in automatically), *Paste receipt* (paste an Ocado/Tesco/Sainsbury's order email), or *Add from photos*.
3. **Week** → click any slot to pick a meal. Suggestions are ranked by what's expiring, what you have and what you've rated well. Or press *Fill empty slots*. Mark evenings as *Eat out*, lunches as *Office lunch*, and give Sunday's dinner 6 servings to batch cook (Pantry offers to put the leftovers into the next lunches).
4. **Shopping** → the list is grouped by aisle with pack sizes and an estimated cost against your £90 budget. Tick things off in the shop, then press *Put away* to move them into the kitchen.
5. **Cook** from Today or any recipe: a step-by-step screen with timers. *I've cooked this* takes the ingredients out of your inventory (oldest first), stores leftover portions, and asks for a star rating.
6. **Your table** → dislikes, favourite cuisines, time limits, office days, nutrition targets. Pantry also learns from your ratings.

## The Claude Code agents

Open a terminal in this folder and run `claude`, then:

| Command | What it does |
|---|---|
| `/plan-week` | The **meal-planner** agent reads your inventory, preferences, ratings and history; plans the week around what's expiring; reuses ingredients across meals; adds a batch cook for office lunches; invents new recipes where useful; checks the budget; and leaves you a note on the dashboard. Add wishes, e.g. `/plan-week out Friday, something special Saturday`. |
| `/what-to-cook dinner something spicy` | Three quick ideas for the next meal, with reasons. |
| `/scan-photos` | The **pantry-scanner** agent looks at photos you uploaded in *Kitchen → Add from photos*, identifies items with honest confidence scores and sends them back. You confirm uncertain ones in the app before anything is saved. |

Refresh the browser afterwards to see the changes. The agents only touch your data through `scripts/pantry.mjs`, which validates everything. Run `node scripts/pantry.mjs help` to see the commands. The agents will ask permission before running those commands; if that gets tedious, you can allow `node scripts/pantry.mjs` in Claude Code's permission settings.

## What works now, and what needs an integration

| Feature | Status |
|---|---|
| Inventory with use-by tracking, receipt-text import with confirmation, weekly planner (batch, leftovers, office lunches, eating out), local suggestion engine, aisle-sorted shopping list with budget, nutrition estimates against configurable targets, cooking mode with timers and inventory deduction, ratings and learned preferences, persistence | ✅ Works offline in the app |
| Photo recognition of groceries, receipts and cupboards | 🟡 Works via Claude Code (`/scan-photos`) |
| AI meal planning with brand-new recipes | 🟡 Works via Claude Code (`/plan-week`) |
| In-app AI without Claude Code (Anthropic API key, paid per use) | ⛔ Not built; would need your OK |
| Live supermarket prices / sending the basket to Ocado or Tesco | ⛔ Not built (prices are estimates; *Copy as text* works anywhere) |
| Barcode lookup, syncing two phones | ⛔ Not built |

Nutrition figures are estimates from a built-in database of about 120 ingredients (roughly ±15%). Prices are rough London supermarket figures from December 2026.

## Tests

```bash
npm test           # 23 unit + workflow tests (API and agent CLI) on a throwaway data folder
npm run test:e2e   # clicks through every core workflow in a real browser (needs Playwright)
```
