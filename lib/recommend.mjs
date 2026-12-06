// Local recommendation engine — works offline, no AI required.
// The Claude Code meal-planner agent goes further (creative new recipes), but
// this gives sensible, explainable suggestions inside the app at any time.
import { soonestExpiry, stockGrams, isoDate, daysBetween } from './inventory.mjs';
import { toGrams } from './units.mjs';
import { recipeNutrition, MEAL_SHARE } from './nutrition.mjs';
import { eachSlot, MEALS, normaliseSlot } from './plan.mjs';

export const totalTime = (r) => (r.prepMin || 0) + (r.cookMin || 0);
const isWeekend = (date) => { const d = new Date(`${date}T12:00:00`).getDay(); return d === 0 || d === 6; };

// What the household has learned from ratings: avg per recipe, per cuisine, per ingredient
export function learnTastes(history, recipes) {
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const recipe = {}; const cuisine = {}; const ingredient = {};
  const add = (map, k, v) => { (map[k] ||= { sum: 0, n: 0 }); map[k].sum += v; map[k].n += 1; };
  for (const h of history) {
    if (!h.rating) continue;
    const r = byId.get(h.recipeId);
    const centred = h.rating - 3; // −2 … +2
    add(recipe, h.recipeId, centred);
    if (r?.cuisine) add(cuisine, r.cuisine, centred);
    for (const line of r?.ingredients || []) add(ingredient, line.id, centred);
  }
  const avg = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { avg: v.sum / v.n, n: v.n }]));
  return { recipe: avg(recipe), cuisine: avg(cuisine), ingredient: avg(ingredient) };
}

export function lastCooked(history) {
  const m = {};
  for (const h of history) if (!m[h.recipeId] || h.date > m[h.recipeId]) m[h.recipeId] = h.date;
  return m;
}

/**
 * Score one recipe for a meal slot. Returns { score, reasons[], excluded }.
 * ctx: { inventory, catalog, prefs, tastes, last, today, date, meal, planned:Set<ingredientId>, claimed:Map }
 */
export function scoreRecipe(r, ctx) {
  const { inventory, catalog, prefs, tastes, last, today, date, meal } = ctx;
  const reasons = [];
  if (meal && !(r.meals || []).includes(meal)) return { score: -Infinity, reasons: ['wrong meal'], excluded: true };
  const dislikes = (prefs.dislikedIngredients || []);
  const bad = r.ingredients.find((l) => dislikes.includes(l.id));
  if (bad) return { score: -Infinity, reasons: [`contains ${catalog.get(bad.id)?.name || bad.id}, which you dislike`], excluded: true };
  if ((prefs.avoidRecipes || []).includes(r.id)) return { score: -Infinity, reasons: ['hidden by you'], excluded: true };

  let score = 0;
  // 1. Use what is about to go off (strongest signal)
  const expiring = [];
  for (const l of r.ingredients) {
    const ing = catalog.get(l.id);
    if (!ing || ing.staple) continue;
    const d = soonestExpiry(inventory, l.id, today);
    if (d == null || d > 5) continue;
    const claimedG = ctx.claimed?.get(l.id) || 0;
    if (claimedG > 0 && claimedG >= stockGrams(inventory, ing, { today })) continue; // already used up by an earlier pick
    const w = d <= 1 ? 4 : d <= 3 ? 2.5 : 1.2;
    score += w; expiring.push(ing.name.toLowerCase());
  }
  if (expiring.length) reasons.push(`uses ${expiring.slice(0, 3).join(', ')} before ${expiring.length > 1 ? 'they go' : 'it goes'} off`);

  // 2. Coverage: share of non-staple ingredients already in the kitchen
  const core = r.ingredients.filter((l) => !catalog.get(l.id)?.staple);
  let have = 0;
  for (const l of core) {
    const ing = catalog.get(l.id);
    if (!ing) continue;
    const need = toGrams(ing, l.qty, l.unit) || 0;
    if (stockGrams(inventory, ing, { today }) >= need * 0.8) have += 1;
  }
  const coverage = core.length ? have / core.length : 1;
  score += coverage * 3;
  if (coverage >= 0.7) reasons.push(`you already have ${have} of ${core.length} ingredients`);

  // 3. Ingredient reuse across the week (fewer half-used packets)
  if (ctx.planned?.size) {
    const shared = core.filter((l) => ctx.planned.has(l.id) && !['onion', 'garlic'].includes(l.id));
    if (shared.length) {
      score += Math.min(2, shared.length * 0.5);
      reasons.push(`shares ${shared.slice(0, 2).map((l) => catalog.get(l.id)?.name.toLowerCase()).join(' & ')} with this week's plan`);
    }
  }

  // 4. Learned taste + stated preferences
  const rr = tastes.recipe[r.id];
  if (rr) { score += rr.avg * 1.5; if (rr.avg >= 1) reasons.push('you rated it highly'); if (rr.avg <= -1) reasons.push('you weren\'t keen last time'); }
  const cz = tastes.cuisine[r.cuisine];
  if (cz) score += cz.avg * 0.6;
  if ((prefs.likedCuisines || []).includes(r.cuisine)) { score += 1; reasons.push(`${r.cuisine} — one of your favourites`); }
  let ingAff = 0;
  for (const l of r.ingredients) ingAff += tastes.ingredient[l.id]?.avg || 0;
  score += Math.max(-1.5, Math.min(1.5, ingAff * 0.1));
  if ((prefs.favouriteRecipes || []).includes(r.id)) { score += 1.5; reasons.push('a household favourite'); }

  // 5. Effort: weeknights should fit the time budget
  const mins = totalTime(r);
  const weekend = date ? isWeekend(date) : false;
  const limit = weekend ? (prefs.weekendMaxMinutes || 120)
    : meal === 'breakfast' ? (prefs.weekdayBreakfastMaxMinutes || 10) : (prefs.weeknightMaxMinutes || 40);
  if (meal === 'dinner' || meal === 'breakfast') {
    const quickBreakfast = meal === 'breakfast' && !weekend;
    if (mins > limit) score -= quickBreakfast ? Math.min(6, (mins - limit) / 3) : Math.min(4, (mins - limit) / 15);
    else if (!weekend && meal === 'dinner') reasons.push(`${mins} min — fits a weeknight`);
  }
  if (prefs.effort === 'minimal' && r.effort === 'involved') score -= 1.5;
  if (prefs.effort === 'adventurous' && r.effort !== 'easy') score += 0.5;
  if (ctx.packed && meal === 'lunch') {
    if ((r.tags || []).includes('packable')) { score += 1; reasons.push('packs well for the office'); } else score -= 2;
  }

  // 6. Variety — don't repeat what was eaten recently
  if (last[r.id]) {
    const ago = daysBetween(last[r.id], today);
    if (ago < 7) { score -= meal === 'breakfast' ? 1 : 3; reasons.push(`cooked ${ago === 0 ? 'today' : `${ago} days ago`}`); } else if (ago < 14) score -= 1;
  }
  const uses = ctx.usedThisWeek?.get?.(r.id) || (ctx.usedThisWeek?.has?.(r.id) ? 1 : 0);
  if (uses) score -= 3 + 2 * uses;

  // 7. Nutrition fit (gentle nudges toward targets)
  const n = r.nutrition || recipeNutrition(r, catalog).perServing;
  const t = prefs.targets || {};
  if (meal && t.kcal) {
    const budget = t.kcal * (MEAL_SHARE[meal] || 0.33);
    if (n.kcal > budget * 1.25) score -= Math.min(2, (n.kcal / budget - 1.25) * 4);
    if (n.protein >= (t.protein || 100) * (MEAL_SHARE[meal] || 0.33)) { score += 0.6; reasons.push(`${Math.round(n.protein)} g protein`); }
    if (n.fibre >= 8) { score += 0.4; }
  }
  return { score: Math.round(score * 100) / 100, reasons, excluded: false, coverage };
}

export function rankRecipes(recipes, ctx, n = 10) {
  return recipes.map((r) => ({ recipe: r, ...scoreRecipe(r, ctx) }))
    .filter((x) => !x.excluded)
    .sort((a, b) => b.score - a.score)
    .slice(0, n);
}

export function buildContext({ inventory, catalog, prefs, history, recipes, today = isoDate() }) {
  return {
    inventory, catalog, prefs, today,
    tastes: learnTastes(history, recipes),
    last: lastCooked(history),
    planned: new Set(), claimed: new Map(), usedThisWeek: new Map(),
  };
}

/**
 * Fill the empty slots of a week. Respects anything already set.
 * - Sunday dinner becomes a batch cook (prefs.batchDay) whose leftovers fill
 *   the following empty weekday office lunches.
 * - Weekday lunches are marked as packed office lunches when prefs.officeDays includes the day.
 */
export function autofillWeek(week, { recipes, inventory, catalog, prefs, history, today = isoDate(), prevWeek = null }) {
  const w = structuredClone(week);
  const ctx = buildContext({ inventory, catalog, prefs, history, recipes, today });
  const household = prefs.household?.length || 2;
  const officeDays = prefs.officeDays ?? [0, 1, 2, 3];
  const batchDay = prefs.batchDay ?? 6; // Sunday (0 = Monday)

  const note = (r, servings) => {
    ctx.usedThisWeek.set(r.id, (ctx.usedThisWeek.get(r.id) || 0) + 1);
    const f = servings / r.servings;
    for (const l of r.ingredients) {
      ctx.planned.add(l.id);
      const ing = catalog.get(l.id);
      if (ing) ctx.claimed.set(l.id, (ctx.claimed.get(l.id) || 0) + (toGrams(ing, l.qty * f, l.unit) || 0));
    }
  };
  for (const { slot } of eachSlot(w)) {
    if (slot?.recipeId && slot.mode === 'cook') { const r = recipes.find((x) => x.id === slot.recipeId); if (r) note(r, slot.servings); }
  }

  // Leftovers carried over from last week's batch cook (e.g. Sunday's ragù → Monday's lunch)
  const leftoverQueue = [];
  const assigned = (key) => [...eachSlot(w)].filter((x) => x.slot?.batchOf === key).reduce((n, x) => n + (x.slot.servings || household), 0);
  if (prevWeek) {
    for (const { date, meal, slot } of eachSlot(prevWeek)) {
      if (slot?.mode !== 'cook' || !slot.recipeId || (slot.servings || 0) <= household) continue;
      const key = `${date}:${meal}`;
      const usedPrev = [...eachSlot(prevWeek)].filter((x) => x.slot?.batchOf === key).reduce((n, x) => n + (x.slot.servings || household), 0);
      const left = slot.servings - household - usedPrev - assigned(key);
      if (left >= household && daysBetween(date, w.start) <= 3) {
        leftoverQueue.push({ recipeId: slot.recipeId, portions: left, from: key });
        ctx.usedThisWeek.set(slot.recipeId, (ctx.usedThisWeek.get(slot.recipeId) || 0) + 1);
      }
    }
  }

  // Batch cook first, so its leftovers can be planned around
  const batchDayObj = w.days[batchDay];
  if (batchDayObj && !batchDayObj.meals.dinner && batchDayObj.date >= today && prefs.batchCooking !== false) {
    const candidates = recipes.filter((r) => (r.tags || []).includes('batch'));
    const pick = rankRecipes(candidates, { ...ctx, date: batchDayObj.date, meal: 'dinner' }, 1)[0];
    if (pick) {
      const servings = Math.max(pick.recipe.servings, household * 3);
      batchDayObj.meals.dinner = normaliseSlot({ mode: 'cook', recipeId: pick.recipe.id, servings, source: 'auto', note: 'Batch cook — leftovers planned' });
      note(pick.recipe, servings);
      leftoverQueue.push({ recipeId: pick.recipe.id, portions: servings - household, from: `${batchDayObj.date}:dinner` });
    }
  }

  for (let i = 0; i < 7; i++) {
    const day = w.days[i];
    if (day.date < today) continue;
    for (const meal of MEALS) {
      if (day.meals[meal]) continue;
      const packed = meal === 'lunch' && officeDays.includes(i);
      // leftovers from a batch cook go to the next office lunches (only after the cook day)
      const lq = leftoverQueue.find((q) => q.portions >= household && q.from < `${day.date}:`);
      if (meal === 'lunch' && lq && (packed || i >= 5)) {
        day.meals.lunch = normaliseSlot({ mode: 'leftovers', recipeId: lq.recipeId, servings: household, packed, batchOf: lq.from, source: 'auto' });
        lq.portions -= household;
        continue;
      }
      const pick = rankRecipes(recipes, { ...ctx, date: day.date, meal, packed }, 1)[0];
      if (!pick) continue;
      // packable lunches: cook a double batch so it covers two days
      const makeDouble = packed && (pick.recipe.tags || []).includes('batch') && i < 6;
      const servings = makeDouble ? household * 2 : household;
      day.meals[meal] = normaliseSlot({ mode: 'cook', recipeId: pick.recipe.id, servings, packed, source: 'auto' });
      note(pick.recipe, servings);
      if (makeDouble) leftoverQueue.push({ recipeId: pick.recipe.id, portions: household, from: `${day.date}:${meal}` });
    }
  }
  return w;
}
