#!/usr/bin/env node
// Pantry CLI — the bridge between Claude Code agents and the app's data.
// Every write goes through the same validation as the web app.
//
//   node scripts/pantry.mjs help
import fs from 'node:fs';
import path from 'node:path';
import {
  loadDb, update, catalogFor, newId, today, UPLOAD_DIR, withNutrition,
} from '../lib/store.mjs';
import { daysLeft, expiryStatus, addDays } from '../lib/inventory.mjs';
import { weekStart, emptyWeek, normaliseSlot, MEALS, DAY_NAMES, setSlot } from '../lib/plan.mjs';
import { learnTastes, lastCooked, rankRecipes, buildContext, totalTime } from '../lib/recommend.mjs';
import { validateRecipe } from '../lib/validate.mjs';
import { makeCandidate } from '../lib/receipt.mjs';
import { buildShoppingList } from '../lib/shopping.mjs';
import { formatQty } from '../lib/units.mjs';
import { normaliseCustomIngredient, CATEGORIES } from '../lib/ingredients.mjs';

const [cmd, ...rest] = process.argv.slice(2);
const flags = {}; const args = [];
for (let i = 0; i < rest.length; i++) {
  const a = rest[i];
  if (a.startsWith('--')) {
    const [k, v] = a.slice(2).split('=');
    flags[k] = v ?? (rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true);
  } else args.push(a);
}
const out = (x) => console.log(typeof x === 'string' ? x : JSON.stringify(x, null, 2));
const die = (msg) => { console.error(`✗ ${msg}`); process.exit(1); };
function readJsonArg(a) {
  if (!a) die('Expected a JSON file path, "-" for stdin, or inline JSON');
  const text = a === '-' ? fs.readFileSync(0, 'utf8') : a.trim().startsWith('{') || a.trim().startsWith('[') ? a : fs.readFileSync(a, 'utf8');
  try { return JSON.parse(text); } catch (e) { return die(`Invalid JSON: ${e.message}`); }
}
const recipeTitle = (db, id) => db.recipes.find((r) => r.id === id)?.title || id;

function describeSlot(db, s) {
  if (!s) return null;
  if (s.mode === 'eat-out') return `eating out${s.note ? ` (${s.note})` : ''}`;
  if (s.mode === 'skip') return `skip${s.note ? ` (${s.note})` : ''}`;
  const t = recipeTitle(db, s.recipeId);
  return `${s.mode === 'leftovers' ? 'leftovers: ' : ''}${t} [${s.recipeId}] ×${s.servings}${s.packed ? ' (office)' : ''}${s.cooked ? ' ✓cooked' : ''}`;
}

function weekSummary(db, start) {
  const w = db.plans[start];
  if (!w) return { start, empty: true };
  return {
    start,
    days: w.days.map((d, i) => ({ day: DAY_NAMES[i], date: d.date, ...Object.fromEntries(MEALS.map((m) => [m, describeSlot(db, d.meals[m])])) })),
  };
}

const commands = {
  help() {
    out(`Pantry CLI (for Claude Code agents and humans)

READ
  context [--week YYYY-MM-DD]     Everything an agent needs: inventory by expiry, preferences,
                                  learned tastes, recipes, history, this & next week's plan
  recipe <id>                     Full recipe JSON
  ingredients [search]            Ingredient ids (use these in recipes)
  suggest <meal> [date]           Local engine's top picks for a slot, with reasons
  shopping [--week YYYY-MM-DD]    Shopping list for the week
  scans                           Photo scans waiting for identification

WRITE
  add-recipe <file|-|json>        Add a recipe (validated; nutrition computed). Use --replace to overwrite
  add-ingredient <json>           Add a custom ingredient to the catalogue
  plan-set <date> <meal> <what> [servings] [--packed] [--note "..."]
                                  what = recipe id | eat-out | skip | leftovers:<recipe-id>
  plan-apply <file|-|json>        {"slots":[{date,meal,mode,recipeId,servings,packed,note}]}
  plan-clear <date> <meal>        Empty a slot
  note --title "..." <body>       Leave a note on the dashboard (optionally --recipes id1,id2)
  scan-result <scanId> <file|->   Save identified items for a photo scan → user reviews in the app
`);
  },

  context() {
    const db = loadDb();
    const t = today();
    const cat = catalogFor(db);
    const tastes = learnTastes(db.history, db.recipes);
    const last = lastCooked(db.history);
    const inv = db.inventory.map((x) => ({
      id: x.id, ingredientId: x.ingredientId, name: x.name || cat.get(x.ingredientId)?.name,
      qty: formatQty(x.quantity, x.unit), location: x.location, expires: x.expires, daysLeft: daysLeft(x, t), status: expiryStatus(x, t),
      ...(x.kind === 'leftover' ? { leftoverOf: x.recipeId } : {}),
    })).sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999));
    const ws = flags.week || weekStart(t);
    out({
      today: t,
      weekday: new Date(`${t}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long' }),
      preferences: db.preferences,
      learned: {
        lovedRecipes: Object.entries(tastes.recipe).filter(([, v]) => v.avg >= 1).map(([k]) => recipeTitle(db, k)),
        dislikedRecipes: Object.entries(tastes.recipe).filter(([, v]) => v.avg <= -1).map(([k]) => recipeTitle(db, k)),
        cuisineScores: Object.fromEntries(Object.entries(tastes.cuisine).map(([k, v]) => [k, Number(v.avg.toFixed(2))])),
      },
      useFirst: inv.filter((x) => ['expired', 'today', 'soon', 'week'].includes(x.status)),
      inventory: inv,
      recipes: db.recipes.map((r) => ({
        id: r.id, title: r.title, cuisine: r.cuisine, meals: r.meals, servings: r.servings, minutes: totalTime(r), effort: r.effort, tags: r.tags,
        kcal: r.nutrition?.kcal, protein: r.nutrition?.protein, fibre: r.nutrition?.fibre,
        ingredients: r.ingredients.map((l) => l.id),
        avgRating: tastes.recipe[r.id] ? Number((tastes.recipe[r.id].avg + 3).toFixed(1)) : null, lastCooked: last[r.id] || null, source: r.source,
      })),
      history: db.history.slice(-30).map((h) => ({ date: h.date, meal: h.meal, recipe: recipeTitle(db, h.recipeId), recipeId: h.recipeId, rating: h.rating, comment: h.comment })),
      thisWeek: weekSummary(db, ws),
      nextWeek: weekSummary(db, addDays(ws, 7)),
      pendingScans: db.scans.filter((s) => s.status === 'pending').length,
    });
  },

  recipe([id]) {
    const db = loadDb();
    const r = db.recipes.find((x) => x.id === id) || die(`No recipe "${id}"`);
    out(r);
  },

  ingredients([q]) {
    const cat = catalogFor(loadDb());
    const list = q ? cat.search(q, 15) : cat.all;
    out(list.map((i) => `${i.id.padEnd(20)} ${i.name.padEnd(32)} base:${i.base.padEnd(6)} ${i.category}${i.staple ? ' (staple)' : ''}`).join('\n'));
  },

  suggest([meal = 'dinner', date]) {
    const db = loadDb();
    const ctx = buildContext({ inventory: db.inventory, catalog: catalogFor(db), prefs: db.preferences, history: db.history, recipes: db.recipes, today: today() });
    const ranked = rankRecipes(db.recipes, { ...ctx, meal, date: date || today(), packed: !!flags.packed }, Number(flags.n) || 8);
    out(ranked.map((x) => `${x.score.toFixed(1).padStart(5)}  ${x.recipe.id.padEnd(26)} ${x.reasons.join('; ')}`).join('\n'));
  },

  shopping() {
    const db = loadDb();
    const ws = flags.week || weekStart(today());
    const weeks = [db.plans[ws], db.plans[addDays(ws, 7)]].filter(Boolean);
    const list = buildShoppingList({ weeks, recipes: db.recipes, inventory: db.inventory, catalog: catalogFor(db), fromDate: today(), extras: db.shopping.extras });
    const lines = [];
    for (const g of list.groups) {
      lines.push(`\n${g.category.toUpperCase()}`);
      for (const i of g.items) lines.push(`  □ ${i.name} — ${i.need}${i.pack ? `  (${i.pack}, ~£${i.cost.toFixed(2)})` : ''}`);
    }
    if (list.staples.length) lines.push(`\nCHECK YOU HAVE\n  ${list.staples.map((s) => s.name).join(', ')}`);
    lines.push(`\nEstimated total: £${list.total.toFixed(2)} (budget £${db.preferences.weeklyBudget})`);
    out(lines.join('\n'));
  },

  scans() {
    const db = loadDb();
    const pending = db.scans.filter((s) => s.status === 'pending');
    if (!pending.length) return out('No photo scans waiting. (Upload photos in the app: Kitchen → Add from photos.)');
    out(pending.map((s) => ({
      id: s.id, kind: s.kind, note: s.note, location: s.location, createdAt: s.createdAt,
      files: s.files.map((f) => path.join(UPLOAD_DIR, path.basename(f))),
    })));
  },

  'add-recipe'([src]) {
    const input = readJsonArg(src);
    const list = Array.isArray(input) ? input : [input];
    const saved = update((db) => list.map((raw) => {
      const cat = catalogFor(db);
      const r = withNutrition(validateRecipe({ source: 'agent', createdBy: 'meal-planner', ...raw }, cat), cat);
      const i = db.recipes.findIndex((x) => x.id === r.id);
      if (i >= 0 && !flags.replace) die(`Recipe id "${r.id}" exists — choose another id or pass --replace`);
      if (i >= 0) db.recipes[i] = r; else db.recipes.push(r);
      return r;
    }));
    for (const r of saved) out(`✓ ${r.id}: ${r.title} — ${r.nutrition.kcal} kcal, ${r.nutrition.protein} g protein, ${r.nutrition.fibre} g fibre per serving`);
  },

  'add-ingredient'([src]) {
    const input = readJsonArg(src);
    if (!/^[a-z0-9-]+$/.test(input.id || '')) die('id must be lowercase-with-dashes');
    if (!CATEGORIES.includes(input.category)) die(`category must be one of: ${CATEGORIES.join(' | ')}`);
    update((db) => { db.customIngredients = db.customIngredients.filter((x) => x.id !== input.id).concat([input]); });
    const ing = normaliseCustomIngredient(input);
    out(`✓ ${ing.id} (${ing.name}) added — ${ing.per100.kcal} kcal/100g`);
  },

  'plan-set'([date, meal, what, servings]) {
    if (!date || !MEALS.includes(meal) || !what) die('Usage: plan-set <YYYY-MM-DD> <breakfast|lunch|dinner> <recipe-id|eat-out|skip|leftovers:recipe-id> [servings]');
    update((db) => {
      let slot;
      if (what === 'eat-out' || what === 'skip') slot = { mode: what };
      else {
        const [mode, rid] = what.startsWith('leftovers:') ? ['leftovers', what.slice(10)] : ['cook', what];
        if (!db.recipes.some((r) => r.id === rid)) die(`No recipe "${rid}" — add it first with add-recipe`);
        slot = { mode, recipeId: rid, servings: Number(servings) || 2 };
      }
      if (flags.packed) slot.packed = true;
      if (flags.note) slot.note = flags.note;
      slot.source = 'agent';
      const ws = weekStart(date);
      db.plans[ws] ||= emptyWeek(ws);
      setSlot(db.plans[ws], date, meal, slot);
    });
    out(`✓ ${date} ${meal} → ${what}`);
  },

  'plan-clear'([date, meal]) {
    update((db) => { const ws = weekStart(date); if (db.plans[ws]) setSlot(db.plans[ws], date, meal, null); });
    out(`✓ cleared ${date} ${meal}`);
  },

  'plan-apply'([src]) {
    const input = readJsonArg(src);
    const slots = input.slots || input;
    const n = update((db) => {
      for (const s of slots) {
        if (!MEALS.includes(s.meal)) die(`Bad meal "${s.meal}"`);
        if ((s.mode || 'cook') !== 'eat-out' && s.mode !== 'skip' && !db.recipes.some((r) => r.id === s.recipeId)) die(`No recipe "${s.recipeId}" (${s.date} ${s.meal})`);
        const ws = weekStart(s.date);
        db.plans[ws] ||= emptyWeek(ws);
        setSlot(db.plans[ws], s.date, s.meal, normaliseSlot({ ...s, source: 'agent' }));
      }
      return slots.length;
    });
    out(`✓ ${n} slots planned`);
  },

  note([...body]) {
    const text = body.join(' ') || (flags.file ? fs.readFileSync(flags.file, 'utf8') : '');
    if (!text) die('Usage: note --title "Title" "Body text" [--recipes id1,id2]');
    update((db) => {
      db.agentNotes.unshift({
        id: newId('note'), createdAt: new Date().toISOString(), title: flags.title || 'From your meal agent', body: text,
        recipeIds: flags.recipes ? String(flags.recipes).split(',') : [],
      });
      db.agentNotes = db.agentNotes.slice(0, 10);
    });
    out('✓ note posted to the dashboard');
  },

  'scan-result'([scanId, src]) {
    const input = readJsonArg(src);
    const items = input.items || input;
    update((db) => {
      const scan = db.scans.find((s) => s.id === scanId) || die(`No scan "${scanId}"`);
      const cat = catalogFor(db);
      scan.items = items.map((d) => makeCandidate({ ...d, location: d.location || scan.location || undefined }, cat, today()));
      scan.status = 'review';
      scan.identifiedBy = 'pantry-scanner (Claude Code)';
      if (input.summary) scan.summary = input.summary;
      const review = scan.items.filter((x) => x.needsReview).length;
      out(`✓ ${scan.items.length} items saved for review (${review} need confirming). Open the app → Kitchen → Review.`);
    });
  },
};

if (!cmd || !commands[cmd]) { commands.help(); if (cmd) process.exit(1); } else {
  try { commands[cmd](args); } catch (e) { die(e.message); }
}
