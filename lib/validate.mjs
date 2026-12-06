// Recipe validation, shared by the server, the CLI used by Claude Code agents,
// and the in-app recipe editor.
import { gramsPerUnit, normUnit, parseQuantityLine } from './units.mjs';

export class ValidationError extends Error { constructor(msg) { super(msg); this.status = 400; } }

const MEALS = ['breakfast', 'lunch', 'dinner'];
const EFFORTS = ['easy', 'medium', 'involved'];

// Accepts {id, qty, unit, note} or a free-text line like "200 g chicken thighs, diced"
export function normaliseIngredientLine(line, catalog) {
  if (typeof line === 'string') {
    const [main, ...noteParts] = line.split(/,(.+)/);
    const { qty, unit, name } = parseQuantityLine(main);
    const m = catalog.match(name || main);
    if (!m.ingredient || m.confidence < 0.6) {
      const sugg = catalog.search(name || main, 3).map((i) => i.id).join(', ');
      throw new ValidationError(`Couldn't recognise "${line.trim()}"${sugg ? ` — did you mean: ${sugg}?` : ''}`);
    }
    return { id: m.ingredient.id, qty: qty ?? 1, unit: unit || m.ingredient.base, ...(noteParts[0] ? { note: noteParts[0].trim() } : {}) };
  }
  const id = line.id || line.ingredientId;
  const ing = catalog.get(id);
  if (!ing) {
    const sugg = catalog.search(String(id || '').replace(/-/g, ' '), 3).map((i) => i.id).join(', ');
    throw new ValidationError(`Unknown ingredient id "${id}"${sugg ? ` — closest: ${sugg}` : ''}. Add it first with: node scripts/pantry.mjs add-ingredient`);
  }
  const qty = Number(line.qty ?? line.quantity);
  if (!(qty > 0)) throw new ValidationError(`Ingredient "${id}" needs a positive qty`);
  const unit = normUnit(line.unit || ing.base);
  if (gramsPerUnit(ing, unit) == null) throw new ValidationError(`Unit "${unit}" can't be converted for "${id}" — use g, ml, tsp, tbsp or ${ing.base}`);
  return { id, qty, unit, ...(line.note ? { note: String(line.note) } : {}) };
}

export function validateRecipe(r, catalog) {
  if (!r || typeof r !== 'object') throw new ValidationError('Recipe must be an object');
  const title = String(r.title || '').trim();
  if (!title) throw new ValidationError('Recipe needs a title');
  const id = String(r.id || title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  const servings = Number(r.servings);
  if (!(servings > 0)) throw new ValidationError('servings must be a positive number');
  const ingredients = (r.ingredients || []).map((l) => normaliseIngredientLine(l, catalog));
  if (!ingredients.length) throw new ValidationError('Recipe needs at least one ingredient');
  const steps = (r.steps || []).map((s) => ({ text: String(typeof s === 'string' ? s : s.text || '').trim() })).filter((s) => s.text);
  if (!steps.length) throw new ValidationError('Recipe needs at least one step');
  const meals = (Array.isArray(r.meals) ? r.meals : [r.meals || 'dinner']).filter((m) => MEALS.includes(m));
  return {
    id, title,
    blurb: String(r.blurb || ''),
    cuisine: String(r.cuisine || 'Modern'),
    meals: meals.length ? meals : ['dinner'],
    servings,
    prepMin: Math.max(0, Number(r.prepMin) || 0),
    cookMin: Math.max(0, Number(r.cookMin) || 0),
    effort: EFFORTS.includes(r.effort) ? r.effort : 'medium',
    tags: Array.isArray(r.tags) ? r.tags.map(String) : [],
    ingredients,
    steps,
    source: r.source || 'you',
    ...(r.createdBy ? { createdBy: r.createdBy } : {}),
    ...(r.why ? { why: String(r.why) } : {}),
  };
}
