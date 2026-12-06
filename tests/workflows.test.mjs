// End-to-end workflows through the HTTP API and the agent CLI, on a throwaway data dir.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pantry-test-'));
process.env.PANTRY_DATA_DIR = DIR;
process.env.PANTRY_TODAY = '2026-12-07';
const { createServer } = await import('../server.mjs');

let server; let base;
const api = async (method, url, body) => {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${data.error}`);
  return data;
};
const cli = (...args) => execFileSync('node', [path.join(ROOT, 'scripts/pantry.mjs'), ...args], { env: process.env, encoding: 'utf8' });

before(async () => {
  server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(DIR, { recursive: true, force: true }); });

test('first run creates the database with seed recipes and preferences', async () => {
  const { db, today } = await api('GET', '/api/state');
  assert.equal(today, '2026-12-07');
  assert.ok(db.recipes.length >= 20);
  assert.ok(db.recipes.every((r) => r.nutrition?.kcal > 0));
  assert.equal(db.preferences.weeklyBudget, 90);
  assert.ok(fs.existsSync(path.join(DIR, 'pantry.json')));
});

test('inventory: add, edit, delete', async () => {
  const { items: [it] } = await api('POST', '/api/inventory', { ingredientId: 'spinach', quantity: 250, unit: 'g' });
  assert.equal(it.location, 'fridge');
  assert.equal(it.expires, '2026-12-11');
  await api('PUT', `/api/inventory/${it.id}`, { quantity: 100 });
  let { db } = await api('GET', '/api/state');
  assert.equal(db.inventory.find((x) => x.id === it.id).quantity, 100);
  await api('DELETE', `/api/inventory/${it.id}`);
  ({ db } = await api('GET', '/api/state'));
  assert.equal(db.inventory.length, 0);
});

test('receipt text → review → confirm adds only confirmed items', async () => {
  const { scan } = await api('POST', '/api/scans/receipt', { text: 'CHICKEN THIGH FILLETS 500G 3.75\nBABY SPINACH 250G 1.35\nRED PEPPERS 3PK 1.60\nMYSTERY SNACK 1.00\nTOTAL 7.70' });
  assert.equal(scan.status, 'review');
  assert.equal(scan.items.length, 4);
  const toSave = scan.items.filter((x) => x.include);
  assert.equal(toSave.length, 3, 'unknown line is excluded by default');
  const { added } = await api('POST', `/api/scans/${scan.id}/confirm`, { items: toSave });
  assert.equal(added, 3);
  const { db } = await api('GET', '/api/state');
  assert.equal(db.inventory.find((x) => x.ingredientId === 'red-pepper').quantity, 3);
  assert.equal(db.scans.find((s) => s.id === scan.id).status, 'done');
});

test('photo upload → Claude Code scanner (CLI) → review in app', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
  const { scan } = await api('POST', '/api/scans', { images: [png], kind: 'groceries', location: 'fridge' });
  assert.equal(scan.status, 'pending');
  const listed = JSON.parse(cli('scans'));
  assert.equal(listed[0].id, scan.id);
  assert.ok(fs.existsSync(listed[0].files[0]), 'image saved locally');
  const detections = path.join(DIR, 'det.json');
  fs.writeFileSync(detections, JSON.stringify({ summary: 'test', items: [
    { name: 'Greek yoghurt', ingredientId: 'greek-yoghurt', quantity: 500, unit: 'g', confidence: 0.95 },
    { name: 'Crème fraîche?', ingredientId: 'greek-yoghurt', quantity: 200, unit: 'g', confidence: 0.55, reason: 'label hidden' },
  ] }));
  assert.match(cli('scan-result', scan.id, detections), /1 need confirming/);
  const { db } = await api('GET', '/api/state');
  const s = db.scans.find((x) => x.id === scan.id);
  assert.equal(s.status, 'review');
  assert.equal(s.items.filter((x) => x.needsReview).length, 1);
});

test('plan → shopping → cook deducts inventory, logs history, stores leftovers', async () => {
  await api('POST', '/api/demo');
  const { week } = await api('POST', '/api/plans/2026-12-07/autofill');
  assert.ok(week.days.every((d) => Object.values(d.meals).every(Boolean)));
  const before = (await api('GET', '/api/state')).db;
  const chickenBefore = before.inventory.filter((x) => x.ingredientId === 'chicken-thigh').reduce((a, x) => a + x.quantity, 0);
  const res = await api('POST', '/api/cook', { recipeId: 'chicken-spinach-curry', servings: 6, date: '2026-12-07', meal: 'dinner', leftoverPortions: 4, leftoverLocation: 'freezer' });
  assert.ok(res.used.some((u) => u.id === 'chicken-thigh'));
  assert.equal(res.leftoverItem.quantity, 4);
  assert.equal(res.leftoverItem.location, 'freezer');
  await api('PUT', `/api/history/${res.entry.id}`, { rating: 5, comment: 'great' });
  const { db } = await api('GET', '/api/state');
  const chickenAfter = db.inventory.filter((x) => x.ingredientId === 'chicken-thigh').reduce((a, x) => a + x.quantity, 0);
  assert.ok(chickenAfter < chickenBefore);
  assert.equal(db.history.find((h) => h.id === res.entry.id).rating, 5);
  assert.ok(db.inventory.some((x) => x.kind === 'leftover' && x.recipeId === 'chicken-spinach-curry'));
});

test('shopping: put away bought items', async () => {
  const { added } = await api('POST', '/api/shopping/purchase', { items: [{ ingredientId: 'salmon', quantity: 2, unit: 'piece' }], keys: ['salmon'] });
  assert.equal(added, 1);
  const { db } = await api('GET', '/api/state');
  const salmon = db.inventory.find((x) => x.ingredientId === 'salmon');
  assert.equal(salmon.source, 'shopping');
  assert.equal(salmon.expires, '2026-12-09');
});

test('preferences persist between sessions', async () => {
  await api('PUT', '/api/preferences', { dislikedIngredients: ['aubergine'], likedCuisines: ['Japanese'], effort: 'minimal' });
  const raw = JSON.parse(fs.readFileSync(path.join(DIR, 'pantry.json'), 'utf8'));
  assert.deepEqual(raw.preferences.dislikedIngredients, ['aubergine']);
  assert.equal(raw.preferences.effort, 'minimal');
  const ctx = JSON.parse(cli('context'));
  assert.deepEqual(ctx.preferences.likedCuisines, ['Japanese']);
  assert.ok(cli('suggest', 'dinner').split('\n').every((l) => !l.includes('gochujang-aubergine')));
});

test('meal-planner agent CLI: add recipe, plan it, leave a note', async () => {
  const file = path.join(DIR, 'r.json');
  fs.writeFileSync(file, JSON.stringify({
    id: 'test-white-bean-toast', title: 'White beans on toast with chilli oil', cuisine: 'Italian', meals: ['lunch', 'dinner'], servings: 2, prepMin: 5, cookMin: 10,
    why: 'Uses the sourdough before it goes stale',
    ingredients: [{ id: 'cannellini-beans', qty: 1, unit: 'tin' }, { id: 'sourdough', qty: 2, unit: 'slice' }, { id: 'olive-oil', qty: 1, unit: 'tbsp' }, { id: 'chilli-flakes', qty: 0.5, unit: 'tsp' }],
    steps: ['Warm the beans for 5 min.', 'Pile onto toast.'],
  }));
  assert.match(cli('add-recipe', file), /✓ test-white-bean-toast: .* kcal/);
  assert.throws(() => cli('add-recipe', file), /exists/);
  cli('plan-set', '2026-12-14', 'lunch', 'test-white-bean-toast', '2', '--packed');
  cli('note', '--title', 'Hello', 'Planned some beans.');
  const { db } = await api('GET', '/api/state');
  const r = db.recipes.find((x) => x.id === 'test-white-bean-toast');
  assert.equal(r.source, 'agent');
  assert.ok(r.nutrition.kcal > 200);
  const slot = db.plans['2026-12-14'].days[0].meals.lunch;
  assert.deepEqual([slot.recipeId, slot.packed, slot.source], ['test-white-bean-toast', true, 'agent']);
  assert.equal(db.agentNotes[0].title, 'Hello');
});

test('the browser can load every shared module it imports', async () => {
  for (const f of ['/', '/js/app.js', '/lib/recommend.mjs', '/lib/shopping.mjs', '/styles.css', '/fonts/fraunces-latin-opsz-normal.woff2']) {
    const res = await fetch(base + f);
    assert.equal(res.status, 200, f);
  }
  const traversal = await fetch(`${base}/lib/..%2F..%2Fetc%2Fpasswd`);
  assert.notEqual(traversal.status, 200);
});
