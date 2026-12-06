// Shopping list: everything the plan needs minus what is already in the kitchen,
// grouped into supermarket aisles with rough pack counts and costs.
import { CATEGORIES } from './ingredients.mjs';
import { toGrams, fromGrams, formatQty, isCountUnit } from './units.mjs';
import { stockGrams } from './inventory.mjs';
import { pendingCooks } from './plan.mjs';

export function requiredIngredients(weeks, recipes, catalog, fromDate) {
  const byRecipe = new Map(recipes.map((r) => [r.id, r]));
  const need = new Map(); // id -> { grams, recipes:Set }
  for (const { slot, date } of pendingCooks(weeks, fromDate)) {
    const r = byRecipe.get(slot.recipeId);
    if (!r) continue;
    const factor = (slot.servings || r.servings) / r.servings;
    for (const line of r.ingredients) {
      const ing = catalog.get(line.id);
      if (!ing) continue;
      const g = toGrams(ing, line.qty * factor, line.unit);
      if (g == null) continue;
      const e = need.get(ing.id) || { grams: 0, recipes: new Set(), firstDate: date };
      e.grams += g; e.recipes.add(r.title);
      if (date < e.firstDate) e.firstDate = date;
      need.set(ing.id, e);
    }
  }
  return need;
}

export function packsFor(ing, grams) {
  const p = ing.pack;
  if (!p || !p.size) return { packs: 1, cost: p?.price || 0 };
  let packs;
  if (p.unit === 'count') packs = Math.ceil((grams / (ing.pieceG || 100)) / p.size - 1e-6);
  else packs = Math.ceil(grams / (p.size * (p.unit === 'ml' ? (ing.density ?? 1) : 1)) - 1e-6);
  packs = Math.max(1, packs);
  return { packs, cost: Math.round(packs * (p.price || 0) * 100) / 100 };
}

function packLabel(ing, packs) {
  const p = ing.pack;
  if (!p) return '';
  const each = p.label ? p.label
    : p.unit === 'count' ? (p.size === 1 ? (ing.base === 'piece' ? 'each' : ing.base) : `pack of ${p.size}`)
      : formatQty(p.size, p.unit);
  return `${packs} × ${each}`;
}

export function displayNeed(ing, grams) {
  const base = ing.base;
  let q = fromGrams(ing, grams, base);
  if (q == null) return formatQty(grams, 'g');
  if (isCountUnit(base)) q = Math.ceil(q - 0.05);
  const main = formatQty(q, base);
  if (base === 'g' && ing.category === 'Fruit & Veg' && ing.pieceG >= 60 && grams >= ing.pieceG * 0.75) return `${main} (≈${Math.ceil(grams / ing.pieceG - 0.1)})`;
  return main;
}

// opts: { fromDate, extras: [{id,name,qty,unit,category}], checked: {key:true} }
export function buildShoppingList({ weeks, recipes, inventory, catalog, fromDate, extras = [], checked = {} }) {
  const need = requiredIngredients(weeks, recipes, catalog, fromDate);
  const items = []; const staples = [];
  let total = 0;
  for (const [id, e] of need) {
    const ing = catalog.get(id);
    const have = stockGrams(inventory, ing);
    const short = e.grams - have;
    const tracked = inventory.some((x) => x.ingredientId === id);
    if (ing.staple) {
      // assume staples are in the cupboard unless the user tracks them and is short
      if (tracked && short > 1) staples.push({ key: id, id, name: ing.name, note: 'running low', checked: !!checked[id] });
      else if (!tracked) staples.push({ key: id, id, name: ing.name, note: 'check you have', checked: !!checked[id] });
      continue;
    }
    if (short <= Math.max(1, e.grams * 0.03)) continue; // covered
    const { packs, cost } = packsFor(ing, short);
    total += cost;
    items.push({
      key: id, id, name: ing.name, category: ing.category,
      need: displayNeed(ing, short), needGrams: Math.round(short), haveGrams: Math.round(have),
      packs, pack: packLabel(ing, packs), cost,
      recipes: [...e.recipes], firstDate: e.firstDate, checked: !!checked[id],
    });
  }
  for (const x of extras) {
    const ing = x.id ? catalog.get(x.id) : null;
    const cost = ing ? packsFor(ing, toGrams(ing, x.qty || 1, x.unit || ing.base) || 0).cost : 0;
    total += cost;
    items.push({
      key: `extra:${x.key || x.name}`, id: ing?.id || null, name: x.name || ing?.name, category: x.category || ing?.category || 'Other',
      need: x.qty ? formatQty(x.qty, x.unit || 'piece') : '', packs: 1, pack: '', cost,
      recipes: [], extra: true, extraKey: x.key, checked: !!checked[`extra:${x.key || x.name}`],
    });
  }
  const groups = CATEGORIES.map((c) => ({
    category: c,
    items: items.filter((i) => i.category === c).sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((g) => g.items.length);
  return { groups, staples: staples.sort((a, b) => a.name.localeCompare(b.name)), total: Math.round(total * 100) / 100, count: items.length };
}
