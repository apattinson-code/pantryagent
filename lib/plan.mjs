// Weekly plan structure. A week starts on Monday and has 7 days × 3 meals.
// A slot: { mode, recipeId, servings, packed, note, kcal, cooked, batchOf }
//   mode     'cook'      — cook this recipe (ingredients count towards shopping)
//            'leftovers' — eat portions of a batch cooked earlier (batchOf → source slot key)
//            'eat-out'   — restaurant / takeaway / friends (kcal is an estimate)
//            'skip'      — nothing planned on purpose
//   packed   true for office lunches (packable recipes preferred)
import { isoDate, addDays } from './inventory.mjs';

export const MEALS = ['breakfast', 'lunch', 'dinner'];
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function weekStart(date = isoDate()) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = (dt.getDay() + 6) % 7; // Monday = 0
  return isoDate(new Date(y, m - 1, d - dow));
}

export function emptyWeek(start) {
  return {
    start,
    days: Array.from({ length: 7 }, (_, i) => ({
      date: addDays(start, i),
      meals: { breakfast: null, lunch: null, dinner: null },
    })),
  };
}

export const slotKey = (date, meal) => `${date}:${meal}`;

export function* eachSlot(week) {
  for (const day of week.days) {
    for (const meal of MEALS) yield { date: day.date, meal, slot: day.meals[meal], day };
  }
}

export function getSlot(week, date, meal) {
  return week.days.find((d) => d.date === date)?.meals[meal] ?? null;
}

export function setSlot(week, date, meal, slot) {
  const day = week.days.find((d) => d.date === date);
  if (!day) throw new Error(`Date ${date} is not in week ${week.start}`);
  day.meals[meal] = slot ? normaliseSlot(slot) : null;
  return week;
}

export function normaliseSlot(s) {
  const mode = ['cook', 'leftovers', 'eat-out', 'skip'].includes(s.mode) ? s.mode : 'cook';
  const out = { mode };
  if (mode === 'cook' || mode === 'leftovers') {
    out.recipeId = s.recipeId;
    out.servings = Number(s.servings) || 2;
  }
  if (s.packed) out.packed = true;
  if (s.note) out.note = String(s.note);
  if (mode === 'eat-out') out.kcal = Number(s.kcal) || 750;
  if (s.cooked) out.cooked = true;
  if (s.batchOf) out.batchOf = s.batchOf;
  if (s.source) out.source = s.source;
  return out;
}

// Slots that still need ingredients bought (cook, not yet cooked, from `fromDate`).
export function pendingCooks(weeks, fromDate = isoDate()) {
  const out = [];
  for (const week of weeks) {
    for (const { date, meal, slot } of eachSlot(week)) {
      if (!slot || slot.mode !== 'cook' || slot.cooked || !slot.recipeId) continue;
      if (date < fromDate) continue;
      out.push({ date, meal, slot });
    }
  }
  return out;
}

// How many people eat a slot (leftovers & cooked portions are shared between two by default)
export const eaters = (slot, household = 2) => Math.min(slot?.servings || household, household);
