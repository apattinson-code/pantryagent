// Nutrition estimates computed from the ingredient catalogue (per 100 g).
import { toGrams } from './units.mjs';

export const NUTRIENTS = [
  { key: 'kcal', label: 'Calories', unit: 'kcal' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'carbs', label: 'Carbs', unit: 'g' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'fibre', label: 'Fibre', unit: 'g' },
  { key: 'sugar', label: 'Sugars', unit: 'g' },
  { key: 'salt', label: 'Salt', unit: 'g' },
];
// Nutrients where the target is a ceiling rather than a goal to reach.
export const LIMIT_NUTRIENTS = ['sugar', 'salt', 'fat'];

export const zero = () => Object.fromEntries(NUTRIENTS.map((n) => [n.key, 0]));

export function addInto(acc, n, factor = 1) {
  for (const { key } of NUTRIENTS) acc[key] += (n?.[key] || 0) * factor;
  return acc;
}

export function roundNutrition(n) {
  const out = {};
  for (const { key } of NUTRIENTS) out[key] = key === 'kcal' ? Math.round(n[key]) : Math.round(n[key] * 10) / 10;
  return out;
}

// Returns { perServing, total, unknown[] } — unknown lists ingredients we could not weigh.
export function recipeNutrition(recipe, catalog) {
  const total = zero();
  const unknown = [];
  for (const it of recipe.ingredients || []) {
    const ing = catalog.get(it.id);
    if (!ing) { unknown.push(it.id); continue; }
    const g = toGrams(ing, it.qty, it.unit);
    if (g == null) { unknown.push(it.id); continue; }
    addInto(total, ing.per100, g / 100);
  }
  const s = Math.max(1, Number(recipe.servings) || 1);
  const perServing = addInto(zero(), total, 1 / s);
  return { perServing: roundNutrition(perServing), total: roundNutrition(total), unknown };
}

// Default per-person targets for gentle weight loss (configurable in the app).
export const DEFAULT_TARGETS = { kcal: 1800, protein: 110, carbs: 180, fat: 60, fibre: 30, sugar: 50, salt: 6 };

// Share of the day's targets we expect each meal to roughly fill
export const MEAL_SHARE = { breakfast: 0.25, lunch: 0.33, dinner: 0.42 };

export function progress(value, target, key) {
  if (!target) return { pct: 0, status: 'none' };
  const pct = value / target;
  if (LIMIT_NUTRIENTS.includes(key)) return { pct, status: pct > 1.1 ? 'over' : 'ok' };
  if (key === 'kcal') return { pct, status: pct > 1.1 ? 'over' : pct < 0.75 ? 'under' : 'ok' };
  return { pct, status: pct >= 0.9 ? 'ok' : 'under' };
}
