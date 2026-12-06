import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCatalog } from '../lib/ingredients.mjs';
import { toGrams, parseQuantityLine, formatQty } from '../lib/units.mjs';
import { recipeNutrition } from '../lib/nutrition.mjs';
import { deductRecipe, newInventoryItem, expiryStatus, defaultExpiry } from '../lib/inventory.mjs';
import { buildShoppingList } from '../lib/shopping.mjs';
import { emptyWeek, setSlot } from '../lib/plan.mjs';
import { scoreRecipe, buildContext, autofillWeek, learnTastes } from '../lib/recommend.mjs';
import { parseReceiptText } from '../lib/receipt.mjs';
import { validateRecipe } from '../lib/validate.mjs';
import { SEED_RECIPES } from '../lib/seed-recipes.mjs';
import { defaultPreferences } from '../lib/store.mjs';

const cat = makeCatalog();
const TODAY = '2026-12-07'; // a Monday
const inv = (id, quantity, unit, expires, location) => newInventoryItem({ ingredientId: id, quantity, unit, expires, location }, cat, TODAY);
const recipe = (id) => SEED_RECIPES.find((r) => r.id === id);

test('every seed recipe uses known ingredients and convertible units', () => {
  for (const r of SEED_RECIPES) {
    const { unknown, perServing } = recipeNutrition(r, cat);
    assert.deepEqual(unknown, [], `${r.id} has unknown ingredients`);
    assert.ok(perServing.kcal > 150 && perServing.kcal < 800, `${r.id} kcal ${perServing.kcal}`);
    assert.doesNotThrow(() => validateRecipe(r, cat), r.id);
  }
});

test('unit conversions', () => {
  assert.equal(toGrams(cat.get('chopped-tomatoes'), 2, 'tin'), 800);
  assert.equal(toGrams(cat.get('garlic'), 1, 'bulb'), 50);
  assert.equal(toGrams(cat.get('olive-oil'), 1, 'tbsp'), 15 * 0.92);
  assert.equal(toGrams(cat.get('eggs'), 6, 'piece'), 348);
  assert.equal(formatQty(0.5, 'piece'), '½');
  assert.equal(formatQty(1500, 'g'), '1.5 kg');
});

test('quantity line parsing', () => {
  assert.equal(parseQuantityLine('2 x 400g tins chopped tomatoes').qty, 800);
  const a = parseQuantityLine('1½ tbsp miso');
  assert.equal(a.qty, 1.5); assert.equal(a.unit, 'tbsp'); assert.equal(a.name, 'miso');
  const b = parseQuantityLine('Greek yoghurt 500g');
  assert.equal(b.qty, 500); assert.equal(b.unit, 'g');
  assert.equal(parseQuantityLine('4 eggs').name, 'eggs');
});

test('ingredient matching prefers specific names', () => {
  assert.equal(cat.match('red onions').ingredient.id, 'red-onion');
  assert.equal(cat.match('TESCO CHICKEN THIGH FILLETS').ingredient.id, 'chicken-thigh');
  assert.equal(cat.match('baby spinach').ingredient.id, 'spinach');
});

test('expiry defaults and status', () => {
  assert.equal(defaultExpiry(cat.get('spinach'), 'fridge', TODAY), '2026-12-11');
  assert.equal(defaultExpiry(cat.get('chicken-thigh'), 'freezer', TODAY), '2027-03-07');
  assert.equal(expiryStatus({ expires: '2026-12-06' }, TODAY), 'expired');
  assert.equal(expiryStatus({ expires: '2026-12-08' }, TODAY), 'soon');
  assert.equal(expiryStatus({ expires: '2026-12-11' }, TODAY), 'week');
});

test('cooking deducts ingredients oldest-first and reports shortfalls', () => {
  const inventory = [
    inv('chicken-thigh', 300, 'g', '2026-12-08'),
    inv('chicken-thigh', 500, 'g', '2026-12-10'),
    inv('chickpeas', 2, 'tin', '2027-12-01'),
    inv('greek-yoghurt', 500, 'g', '2026-12-12'),
  ];
  const { inventory: after, used, short } = deductRecipe(inventory, recipe('harissa-chicken-traybake'), 2, cat, TODAY);
  const chicken = after.filter((x) => x.ingredientId === 'chicken-thigh');
  assert.equal(chicken.length, 1, 'older pack fully used');
  assert.equal(chicken[0].quantity, 400);
  assert.equal(after.find((x) => x.ingredientId === 'chickpeas').quantity, 1);
  assert.equal(after.find((x) => x.ingredientId === 'greek-yoghurt').quantity, 350);
  assert.ok(used.some((u) => u.id === 'chicken-thigh' && u.grams === 400));
  assert.ok(short.some((s) => s.id === 'red-pepper'));
  assert.ok(!short.some((s) => s.id === 'olive-oil'), 'staples are not reported as short');
});

test('deduction scales with servings', () => {
  // tarka dal: 250 g lentils for 4 → 500 g for 8
  const { inventory: after } = deductRecipe([inv('red-lentils', 600, 'g')], recipe('tarka-dal'), 8, cat, TODAY);
  assert.equal(after[0].quantity, 100);
});

test('shopping list subtracts inventory, groups by aisle and rounds to packs', () => {
  const week = emptyWeek(TODAY);
  setSlot(week, TODAY, 'dinner', { mode: 'cook', recipeId: 'harissa-chicken-traybake', servings: 2 });
  setSlot(week, '2026-12-08', 'dinner', { mode: 'cook', recipeId: 'chicken-spinach-curry', servings: 6 });
  setSlot(week, '2026-12-09', 'lunch', { mode: 'leftovers', recipeId: 'chicken-spinach-curry', servings: 2 });
  setSlot(week, '2026-12-10', 'dinner', { mode: 'eat-out' });
  const inventory = [inv('chicken-thigh', 500, 'g'), inv('chickpeas', 1, 'tin')];
  const list = buildShoppingList({ weeks: [week], recipes: SEED_RECIPES, inventory, catalog: cat, fromDate: TODAY });
  const items = list.groups.flatMap((g) => g.items);
  const chicken = items.find((i) => i.id === 'chicken-thigh');
  assert.equal(chicken.needGrams, 400 + 800 - 500, 'leftovers and eat-out add nothing');
  assert.equal(chicken.packs, 2);
  assert.equal(chicken.category, 'Meat & Fish');
  assert.equal(items.find((i) => i.id === 'chickpeas').need, '1 tin', '2 needed, 1 in stock');
  assert.ok(list.staples.some((s) => s.id === 'turmeric'));
  assert.ok(!items.some((i) => i.id === 'turmeric'));
  assert.ok(list.total > 0);
});

test('cooked slots are excluded from shopping', () => {
  const week = emptyWeek(TODAY);
  setSlot(week, TODAY, 'dinner', { mode: 'cook', recipeId: 'miso-salmon', servings: 2, cooked: true });
  const list = buildShoppingList({ weeks: [week], recipes: SEED_RECIPES, inventory: [], catalog: cat, fromDate: TODAY });
  assert.equal(list.count, 0);
});

test('recommendations prioritise expiring food and exclude dislikes', () => {
  const prefs = defaultPreferences();
  const inventory = [inv('spinach', 200, 'g', '2026-12-08'), inv('coriander', 30, 'g', '2026-12-08')];
  const ctx = buildContext({ inventory, catalog: cat, prefs, history: [], recipes: SEED_RECIPES, today: TODAY });
  const dal = scoreRecipe(recipe('tarka-dal'), { ...ctx, meal: 'dinner', date: TODAY });
  const salmon = scoreRecipe(recipe('miso-salmon'), { ...ctx, meal: 'dinner', date: TODAY });
  assert.ok(dal.score > salmon.score);
  assert.ok(dal.reasons.some((r) => r.includes('spinach')));
  const ctx2 = { ...ctx, prefs: { ...prefs, dislikedIngredients: ['spinach'] } };
  assert.equal(scoreRecipe(recipe('tarka-dal'), { ...ctx2, meal: 'dinner' }).excluded, true);
});

test('ratings are learned per recipe and cuisine', () => {
  const t = learnTastes([{ recipeId: 'miso-salmon', rating: 5 }, { recipeId: 'lamb-kofte', rating: 1 }], SEED_RECIPES);
  assert.equal(t.recipe['miso-salmon'].avg, 2);
  assert.equal(t.cuisine['Middle Eastern'].avg, -2);
  const prefs = defaultPreferences();
  const base = buildContext({ inventory: [], catalog: cat, prefs, history: [], recipes: SEED_RECIPES, today: TODAY });
  const learned = buildContext({ inventory: [], catalog: cat, prefs, history: [{ recipeId: 'lamb-kofte', rating: 1, date: '2026-10-01' }], recipes: SEED_RECIPES, today: TODAY });
  assert.ok(scoreRecipe(recipe('lamb-kofte'), learned).score < scoreRecipe(recipe('lamb-kofte'), base).score);
});

test('autofill fills empty slots, keeps existing ones, batch-cooks and plans leftovers', () => {
  const prefs = defaultPreferences();
  const week = emptyWeek(TODAY);
  setSlot(week, '2026-12-11', 'dinner', { mode: 'eat-out', note: 'Friday drinks' });
  const prev = emptyWeek('2026-11-30');
  setSlot(prev, '2026-12-06', 'dinner', { mode: 'cook', recipeId: 'beef-lentil-ragu', servings: 6 });
  const out = autofillWeek(week, { recipes: SEED_RECIPES, inventory: [], catalog: cat, prefs, history: [], today: TODAY, prevWeek: prev });
  assert.equal(out.days[4].meals.dinner.mode, 'eat-out');
  assert.ok(out.days.flatMap((d) => Object.values(d.meals)).every(Boolean), 'all 21 slots filled');
  assert.equal(out.days[0].meals.lunch.mode, 'leftovers');
  assert.equal(out.days[0].meals.lunch.recipeId, 'beef-lentil-ragu');
  assert.equal(out.days[0].meals.lunch.packed, true);
  assert.ok(out.days[6].meals.dinner.servings >= 6, 'Sunday batch cook');
  const dinners = out.days.map((d) => d.meals.dinner.recipeId).filter(Boolean);
  assert.equal(new Set(dinners).size, dinners.length, 'no repeated dinners');
  assert.ok(!dinners.includes('beef-lentil-ragu'), 'not re-cooking what is being eaten as leftovers');
});

test('receipt parsing flags uncertain lines and skips noise', () => {
  const items = parseReceiptText("SAINSBURY'S\nCHOPPED TOMATOES 400G 0.55\n2 x GREEK YOGURT 500G 3.50\nBANANAS LOOSE 0.89\nMYSTERY SNACK 1.00\nBAG CHARGE 0.10\nTOTAL 6.04\nVISA 6.04", cat, TODAY);
  assert.equal(items.length, 4);
  const tom = items.find((i) => i.ingredientId === 'chopped-tomatoes');
  assert.equal(tom.quantity, 1); assert.equal(tom.unit, 'tin'); assert.equal(tom.needsReview, false);
  assert.equal(items.find((i) => i.ingredientId === 'greek-yoghurt').quantity, 1000);
  assert.equal(items.find((i) => i.ingredientId === 'banana').needsReview, true, 'quantity assumed');
  const unknown = items.find((i) => !i.ingredientId);
  assert.equal(unknown.needsReview, true); assert.equal(unknown.include, false);
});

test('recipe validation explains bad ingredients and parses free text', () => {
  assert.throws(() => validateRecipe({ title: 'x', servings: 2, ingredients: [{ id: 'unicorn', qty: 1, unit: 'g' }], steps: ['a'] }, cat), /Unknown ingredient id "unicorn"/);
  const r = validateRecipe({ title: 'Quick eggs', servings: 2, ingredients: ['4 eggs', '2 slices sourdough', '1 tbsp butter'], steps: ['Cook'] }, cat);
  assert.deepEqual(r.ingredients.map((i) => i.id), ['eggs', 'sourdough', 'butter']);
  assert.equal(r.id, 'quick-eggs');
});
