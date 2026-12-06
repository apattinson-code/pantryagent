#!/usr/bin/env node
// Pantry — local server. Zero dependencies: Node 20+ only.
//   npm start            → http://localhost:4321
//   PORT=5000 npm start  → choose a port
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadDb, update, catalogFor, newId, today, UPLOAD_DIR, DATA_DIR, withNutrition, backup, defaultPreferences,
} from './lib/store.mjs';
import { newInventoryItem, deductRecipe, addDays } from './lib/inventory.mjs';
import { emptyWeek, normaliseSlot, weekStart } from './lib/plan.mjs';
import { autofillWeek } from './lib/recommend.mjs';
import { parseReceiptText, makeCandidate } from './lib/receipt.mjs';
import { validateRecipe } from './lib/validate.mjs';
import { normaliseCustomIngredient } from './lib/ingredients.mjs';
import { demoInventory, demoHistory } from './lib/demo.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 4321;
const HOST = process.env.HOST || '127.0.0.1';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg) => { throw new HttpError(400, msg); };
const notFound = (msg = 'Not found') => { throw new HttpError(404, msg); };

async function readBody(req, limit = 40 * 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new HttpError(413, 'Upload too large');
    chunks.push(c);
  }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return bad('Invalid JSON'); }
}

function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  res.writeHead(status, {
    'Content-Type': isBuf ? 'application/octet-stream' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(isBuf ? body : JSON.stringify(body));
}

function serveFile(res, file) {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return false;
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
  return true;
}

function safeJoin(base, rel) {
  const p = path.resolve(base, `.${path.sep}${decodeURIComponent(rel)}`);
  if (!p.startsWith(path.resolve(base))) throw new HttpError(403, 'Forbidden');
  return p;
}

// ── Routes ────────────────────────────────────────────────────
const routes = [];
const on = (method, pattern, fn) => {
  const keys = [];
  const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
  routes.push({ method, re, keys, fn });
};

on('GET', '/api/state', () => ({ db: loadDb(), today: today() }));

on('GET', '/api/health', () => ({ ok: true, dataDir: DATA_DIR }));

// Inventory
on('POST', '/api/inventory', (_, body) => update((db) => {
  const cat = catalogFor(db);
  const items = (Array.isArray(body.items) ? body.items : [body]).map((f) => newInventoryItem({ ...f, id: undefined }, cat, today()));
  db.inventory.push(...items);
  return { items };
}));
on('PUT', '/api/inventory/:id', ({ id }, body) => update((db) => {
  const it = db.inventory.find((x) => x.id === id) || notFound('Item not found');
  for (const k of ['name', 'ingredientId', 'quantity', 'unit', 'location', 'purchased', 'expires', 'note']) if (k in body) it[k] = k === 'quantity' ? Number(body[k]) : body[k];
  return { item: it };
}));
on('DELETE', '/api/inventory/:id', ({ id }) => update((db) => {
  const before = db.inventory.length;
  db.inventory = db.inventory.filter((x) => x.id !== id);
  if (db.inventory.length === before) notFound('Item not found');
  return { ok: true };
}));

// Recipes
on('POST', '/api/recipes', (_, body) => update((db) => {
  const cat = catalogFor(db);
  const r = validateRecipe({ ...body, source: body.source || 'you' }, cat);
  if (db.recipes.some((x) => x.id === r.id)) {
    if (body.id) bad(`A recipe with id ${r.id} already exists`);
    let n = 2; while (db.recipes.some((x) => x.id === `${r.id}-${n}`)) n += 1;
    r.id = `${r.id}-${n}`;
  }
  const saved = withNutrition(r, cat);
  db.recipes.push(saved);
  return { recipe: saved };
}));
on('PUT', '/api/recipes/:id', ({ id }, body) => update((db) => {
  const i = db.recipes.findIndex((x) => x.id === id);
  if (i < 0) notFound('Recipe not found');
  const cat = catalogFor(db);
  const r = validateRecipe({ ...db.recipes[i], ...body, id }, cat);
  db.recipes[i] = withNutrition(r, cat);
  return { recipe: db.recipes[i] };
}));
on('DELETE', '/api/recipes/:id', ({ id }) => update((db) => {
  db.recipes = db.recipes.filter((x) => x.id !== id);
  return { ok: true };
}));

// Custom ingredients
on('POST', '/api/ingredients', (_, body) => update((db) => {
  if (!body.id || !/^[a-z0-9-]+$/.test(body.id)) bad('Ingredient id must be lowercase-with-dashes');
  const ing = normaliseCustomIngredient(body);
  db.customIngredients = db.customIngredients.filter((x) => x.id !== ing.id).concat([body]);
  return { ingredient: ing };
}));

// Plans
on('PUT', '/api/plans/:start', ({ start }, body) => update((db) => {
  if (start !== weekStart(start)) bad('Plans are keyed by the Monday of each week');
  const week = { start, days: (body.days || emptyWeek(start).days).map((d) => ({ date: d.date, meals: Object.fromEntries(['breakfast', 'lunch', 'dinner'].map((m) => [m, d.meals?.[m] ? normaliseSlot(d.meals[m]) : null])) })) };
  db.plans[start] = week;
  return { week };
}));
on('POST', '/api/plans/:start/autofill', ({ start }) => update((db) => {
  const week = db.plans[start] || emptyWeek(start);
  const filled = autofillWeek(week, {
    recipes: db.recipes, inventory: db.inventory, catalog: catalogFor(db), prefs: db.preferences, history: db.history, today: today(),
    prevWeek: db.plans[addDays(start, -7)] || null,
  });
  db.plans[start] = filled;
  return { week: filled };
}));

// Preferences
on('PUT', '/api/preferences', (_, body) => update((db) => {
  const allowed = Object.keys(defaultPreferences());
  for (const k of allowed) if (k in body) db.preferences[k] = body[k];
  return { preferences: db.preferences };
}));

// Cooking → deduct inventory, log history, mark the slot cooked, store leftovers
on('POST', '/api/cook', (_, body) => update((db) => {
  const recipe = db.recipes.find((r) => r.id === body.recipeId) || notFound('Recipe not found');
  const servings = Number(body.servings) || recipe.servings;
  const cat = catalogFor(db);
  const day = body.date || today();
  const { inventory, used, short } = deductRecipe(db.inventory, recipe, servings, cat, today());
  db.inventory = inventory;
  const entry = { id: newId('h'), recipeId: recipe.id, title: recipe.title, date: day, meal: body.meal || 'dinner', servings, rating: null, comment: '', cookedAt: new Date().toISOString() };
  db.history.push(entry);
  const leftovers = Number(body.leftoverPortions) || 0;
  let leftoverItem = null;
  if (leftovers > 0) {
    const location = body.leftoverLocation === 'freezer' ? 'freezer' : 'fridge';
    leftoverItem = newInventoryItem({
      name: `${recipe.title} (leftovers)`, quantity: leftovers, unit: 'portion', location, kind: 'leftover', recipeId: recipe.id, portions: leftovers,
      expires: addDays(today(), location === 'freezer' ? 90 : 3), source: 'cooked',
    }, cat, today());
    db.inventory.push(leftoverItem);
  }
  if (body.date && body.meal) {
    const ws = weekStart(body.date);
    const slot = db.plans[ws]?.days.find((d) => d.date === body.date)?.meals[body.meal];
    if (slot) slot.cooked = true;
  }
  return { entry, used, short, leftoverItem };
}));
// Eating leftovers from the plan → decrement the leftover portions in the fridge
on('POST', '/api/eat-leftovers', (_, body) => update((db) => {
  const lot = db.inventory.filter((x) => x.kind === 'leftover' && x.recipeId === body.recipeId).sort((a, b) => a.expires.localeCompare(b.expires))[0];
  if (lot) { lot.quantity = Math.max(0, lot.quantity - (Number(body.portions) || 2)); if (lot.quantity <= 0) db.inventory = db.inventory.filter((x) => x !== lot); }
  if (body.date && body.meal) {
    const slot = db.plans[weekStart(body.date)]?.days.find((d) => d.date === body.date)?.meals[body.meal];
    if (slot) slot.cooked = true;
  }
  return { ok: true };
}));
on('PUT', '/api/history/:id', ({ id }, body) => update((db) => {
  const h = db.history.find((x) => x.id === id) || notFound('History entry not found');
  if ('rating' in body) h.rating = body.rating == null ? null : Math.max(1, Math.min(5, Number(body.rating)));
  if ('comment' in body) h.comment = String(body.comment || '');
  return { entry: h };
}));
on('DELETE', '/api/history/:id', ({ id }) => update((db) => { db.history = db.history.filter((x) => x.id !== id); return { ok: true }; }));

// Scans: photos wait for the Claude Code scanner agent; receipt text is parsed locally
on('POST', '/api/scans', (_, body) => update((db) => {
  const images = Array.isArray(body.images) ? body.images : [];
  if (!images.length) bad('No images');
  const id = newId('scan');
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const files = images.map((dataUrl, i) => {
    const m = String(dataUrl).match(/^data:image\/(png|jpe?g|webp|heic|heif);base64,(.+)$/);
    if (!m) bad('Images must be PNG, JPEG or WebP');
    const name = `${id}-${i + 1}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, name), Buffer.from(m[2], 'base64'));
    return `uploads/${name}`;
  });
  const scan = { id, createdAt: new Date().toISOString(), kind: body.kind || 'photo', note: body.note || '', files, status: 'pending', items: [], location: body.location || null };
  db.scans.push(scan);
  return { scan };
}));
on('POST', '/api/scans/receipt', (_, body) => update((db) => {
  if (!String(body.text || '').trim()) bad('Paste some receipt or order text first');
  const items = parseReceiptText(body.text, catalogFor(db), today());
  const scan = { id: newId('scan'), createdAt: new Date().toISOString(), kind: 'receipt-text', note: 'Parsed locally from pasted text', files: [], status: 'review', items, text: body.text };
  db.scans.push(scan);
  return { scan };
}));
on('PUT', '/api/scans/:id', ({ id }, body) => update((db) => {
  const scan = db.scans.find((s) => s.id === id) || notFound('Scan not found');
  if (Array.isArray(body.items)) scan.items = body.items.map((x) => makeCandidate({ ...x, confidence: x.confidence }, catalogFor(db), today()));
  return { scan };
}));
on('POST', '/api/scans/:id/confirm', ({ id }, body) => update((db) => {
  const scan = db.scans.find((s) => s.id === id) || notFound('Scan not found');
  const cat = catalogFor(db);
  const items = (body.items || scan.items).filter((x) => x.include !== false)
    .map((x) => newInventoryItem({ ...x, id: undefined, source: scan.kind }, cat, today()));
  db.inventory.push(...items);
  scan.status = 'done';
  scan.confirmedAt = new Date().toISOString();
  scan.savedCount = items.length;
  return { added: items.length, items };
}));
on('DELETE', '/api/scans/:id', ({ id }) => update((db) => {
  const scan = db.scans.find((s) => s.id === id) || notFound('Scan not found');
  scan.status = 'dismissed';
  return { ok: true };
}));

// Shopping
on('PUT', '/api/shopping', (_, body) => update((db) => {
  if (body.checked) db.shopping.checked = body.checked;
  if (body.extras) db.shopping.extras = body.extras;
  return { shopping: db.shopping };
}));
on('POST', '/api/shopping/purchase', (_, body) => update((db) => {
  const cat = catalogFor(db);
  const items = (body.items || []).map((x) => newInventoryItem({ ...x, id: undefined, source: 'shopping' }, cat, today()));
  db.inventory.push(...items);
  const keys = new Set((body.keys || []));
  db.shopping.checked = Object.fromEntries(Object.entries(db.shopping.checked).filter(([k]) => !keys.has(k)));
  db.shopping.extras = db.shopping.extras.filter((x) => !keys.has(`extra:${x.key || x.name}`));
  return { added: items.length };
}));

// Agent notes (written by the Claude Code meal-planner agent via the CLI)
on('DELETE', '/api/agent-notes/:id', ({ id }) => update((db) => {
  db.agentNotes = db.agentNotes.filter((n) => n.id !== id);
  return { ok: true };
}));

// Demo kitchen
on('POST', '/api/demo', () => {
  backup();
  return update((db) => {
    const cat = catalogFor(db);
    db.inventory = demoInventory(today()).map((x) => newInventoryItem(x, cat, today()));
    db.history = demoHistory(today()).map((h) => ({ ...h, title: db.recipes.find((r) => r.id === h.recipeId)?.title }));
    return { ok: true };
  });
});
on('POST', '/api/reset-inventory', () => { backup(); return update((db) => { db.inventory = []; return { ok: true }; }); });

// ── Server ────────────────────────────────────────────────────
export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const p = url.pathname;
      if (p.startsWith('/api/')) {
        for (const r of routes) {
          if (r.method !== req.method) continue;
          const m = p.match(r.re);
          if (!m) continue;
          const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
          const body = ['POST', 'PUT'].includes(req.method) ? await readBody(req) : {};
          return send(res, 200, await r.fn(params, body, url));
        }
        return send(res, 404, { error: 'No such endpoint' });
      }
      if (p.startsWith('/uploads/')) { if (serveFile(res, safeJoin(UPLOAD_DIR, p.slice('/uploads/'.length)))) return; return send(res, 404, { error: 'Not found' }); }
      if (p.startsWith('/lib/')) { if (serveFile(res, safeJoin(path.join(ROOT, 'lib'), p.slice(5)))) return; }
      if (p !== '/' && serveFile(res, safeJoin(path.join(ROOT, 'public'), p.slice(1)))) return;
      serveFile(res, path.join(ROOT, 'public', 'index.html'));
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      send(res, status, { error: e.message || 'Server error' });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  loadDb(); // creates data/pantry.json on first run
  createServer().listen(PORT, HOST, () => {
    console.log(`\n  Pantry is ready → http://localhost:${PORT}\n  Data: ${path.relative(process.cwd(), DATA_DIR) || '.'}/pantry.json\n`);
  });
}
