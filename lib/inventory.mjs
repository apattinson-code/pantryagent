// Inventory helpers: dates, expiry status, stock totals and cooking deductions.
import { toGrams, fromGrams, normUnit, roundQty } from './units.mjs';

export const LOCATIONS = ['fridge', 'freezer', 'cupboard'];
const DAY = 86400000;

export const isoDate = (d = new Date()) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
export const addDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return isoDate(new Date(y, m - 1, d + n));
};
export const daysBetween = (a, b) => {
  const pa = a.split('-').map(Number); const pb = b.split('-').map(Number);
  return Math.round((new Date(pb[0], pb[1] - 1, pb[2]) - new Date(pa[0], pa[1] - 1, pa[2])) / DAY);
};

export function defaultExpiry(ing, location, purchased) {
  const loc = location || ing?.location || 'cupboard';
  let days = ing?.shelfDays ?? 14;
  if (loc === 'freezer' && ing?.location !== 'freezer') days = Math.max(days, 90);
  return addDays(purchased || isoDate(), days);
}

export function daysLeft(item, today = isoDate()) {
  if (!item.expires) return null;
  return daysBetween(today, item.expires);
}

// 'expired' | 'today' | 'soon' (≤2d) | 'week' (≤5d) | 'ok' | 'none'
export function expiryStatus(item, today = isoDate()) {
  const d = daysLeft(item, today);
  if (d == null) return 'none';
  if (d < 0) return 'expired';
  if (d === 0) return 'today';
  if (d <= 2) return 'soon';
  if (d <= 5) return 'week';
  return 'ok';
}

export function expiryLabel(item, today = isoDate()) {
  const d = daysLeft(item, today);
  if (d == null) return 'no date';
  if (d < -1) return `expired ${-d} days ago`;
  if (d === -1) return 'expired yesterday';
  if (d === 0) return 'use today';
  if (d === 1) return 'use by tomorrow';
  return `${d} days left`;
}

export function newInventoryItem(fields, catalog, today = isoDate()) {
  const ing = fields.ingredientId ? catalog.get(fields.ingredientId) : null;
  const location = fields.location || ing?.location || 'cupboard';
  const purchased = fields.purchased || today;
  return {
    id: fields.id || `inv_${Math.random().toString(36).slice(2, 10)}`,
    ingredientId: ing ? ing.id : (fields.ingredientId || null),
    name: fields.name || ing?.name || 'Unknown item',
    quantity: Number(fields.quantity ?? 1),
    unit: normUnit(fields.unit || ing?.base || 'piece'),
    location,
    purchased,
    expires: fields.expires || (ing ? defaultExpiry(ing, location, purchased) : addDays(purchased, 7)),
    note: fields.note || '',
    source: fields.source || 'manual',
    ...(fields.kind ? { kind: fields.kind, recipeId: fields.recipeId, portions: fields.portions } : {}),
  };
}

// Total grams on hand of an ingredient (skips expired stock unless asked)
export function stockGrams(inventory, ing, { includeExpired = false, today = isoDate() } = {}) {
  let g = 0;
  for (const it of inventory) {
    if (it.ingredientId !== ing.id) continue;
    if (!includeExpired && expiryStatus(it, today) === 'expired') continue;
    const x = toGrams(ing, it.quantity, it.unit);
    if (x != null) g += x;
  }
  return g;
}

export function soonestExpiry(inventory, ingredientId, today = isoDate()) {
  let best = null;
  for (const it of inventory) {
    if (it.ingredientId !== ingredientId || !it.expires) continue;
    const d = daysLeft(it, today);
    if (d < 0) continue;
    if (best == null || d < best) best = d;
  }
  return best;
}

// Deduct a cooked recipe (scaled to `servings`) from inventory, oldest-expiry first.
// Returns { inventory, used: [{id,name,grams}], short: [{id,name,grams}] }
export function deductRecipe(inventory, recipe, servings, catalog, today = isoDate()) {
  const factor = (Number(servings) || recipe.servings) / recipe.servings;
  const inv = inventory.map((x) => ({ ...x }));
  const used = []; const short = [];
  for (const line of recipe.ingredients) {
    const ing = catalog.get(line.id);
    if (!ing) continue;
    let need = toGrams(ing, line.qty * factor, line.unit);
    if (need == null || need <= 0) continue;
    const lots = inv.filter((x) => x.ingredientId === ing.id)
      .sort((a, b) => (a.expires || '9999').localeCompare(b.expires || '9999'));
    let took = 0;
    for (const lot of lots) {
      if (need <= 0.01) break;
      const have = toGrams(ing, lot.quantity, lot.unit);
      if (have == null || have <= 0) continue;
      const t = Math.min(have, need);
      need -= t; took += t;
      lot.quantity = roundQty(fromGrams(ing, have - t, lot.unit), lot.unit);
    }
    if (took > 0) used.push({ id: ing.id, name: ing.name, grams: Math.round(took) });
    if (need > 1 && !ing.staple) short.push({ id: ing.id, name: ing.name, grams: Math.round(need) });
  }
  // drop exhausted lots (tiny remainders count as used up)
  const remaining = inv.filter((x) => {
    const ing = catalog.get(x.ingredientId);
    if (!ing) return x.quantity > 0;
    const g = toGrams(ing, x.quantity, x.unit);
    return g == null ? x.quantity > 0 : g > (ing.staple ? 0.5 : 2);
  });
  return { inventory: remaining, used, short };
}
