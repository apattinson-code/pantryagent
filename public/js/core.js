// Shared state, API client and small UI helpers.
import { makeCatalog } from '/lib/ingredients.mjs';
import { emptyWeek, weekStart } from '/lib/plan.mjs';
import { formatQty } from '/lib/units.mjs';
import { addDays } from '/lib/inventory.mjs';

export const S = { db: null, today: null, catalog: null, week: null };

export async function api(method, url, body) {
  const res = await fetch(url, {
    method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export async function refresh() {
  const { db, today } = await api('GET', '/api/state');
  S.db = db; S.today = today; S.catalog = makeCatalog(db.customIngredients || []);
  // On a Sunday you're usually planning the week ahead
  if (!S.week) S.week = new Date(`${today}T12:00:00`).getDay() === 0 ? addDays(weekStart(today), 7) : weekStart(today);
  return S;
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const recipeById = (id) => S.db.recipes.find((r) => r.id === id);
export const weekOf = (start) => S.db.plans[start] || emptyWeek(start);
export const ingName = (id) => S.catalog.get(id)?.name || id;
export const itemName = (it) => it.name || ingName(it.ingredientId);
export { formatQty, addDays, weekStart };

export function fmtDate(iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', opts);
}
export const dayName = (iso, style = 'long') => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { weekday: style });

let toastTimer;
export function toast(msg) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 3200);
}

export async function attempt(fn, ok) {
  try { const r = await fn(); if (ok) toast(ok); return r; } catch (e) { toast(e.message); throw e; }
}

export function openSheet(html, { wide = false, onClose } = {}) {
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  scrim.innerHTML = `<div class="sheet ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
    <button class="icon-btn close" data-close aria-label="Close">${icon('x')}</button>${html}</div>`;
  const close = () => { scrim.remove(); document.removeEventListener('keydown', onKey); onClose?.(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  scrim.addEventListener('mousedown', (e) => { if (e.target === scrim) close(); });
  scrim.querySelector('[data-close]').addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  document.body.appendChild(scrim);
  const sheet = scrim.querySelector('.sheet');
  setTimeout(() => sheet.querySelector('input[autofocus], [autofocus]')?.focus(), 30);
  return { el: sheet, close };
}

const ICONS = {
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  fridge: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M6 10h12M9 6v2M9 13v3"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="1.5"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 016 0v2"/>',
  book: '<path d="M5 4h10a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M5 17a3 3 0 013-3h10"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.5-7 10-7 10z"/>',
  timer: '<circle cx="12" cy="13" r="7"/><path d="M12 9v4l2 2M10 3h4"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>',
};
export const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

const CUISINE_COLOURS = {
  Italian: '#8b3d2c', Japanese: '#3f4b3b', Indian: '#a8741f', 'Middle Eastern': '#93553a', Thai: '#5b6c35', Korean: '#86373a',
  Spanish: '#a0522d', Mexican: '#6a4a2f', British: '#4d5a44', Turkish: '#9d4a32', 'North African': '#b0643a', Swiss: '#56707a',
  Scandinavian: '#4f6a76', Chinese: '#7a2f2a', French: '#5b5470', Greek: '#3f6274', Vietnamese: '#4e6b45', Modern: '#56642c',
};
export function cuisineColour(c) {
  if (CUISINE_COLOURS[c]) return CUISINE_COLOURS[c];
  let h = 0; for (const ch of String(c)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 30% 34%)`;
}
export function coverHtml(r, cls = '') {
  if (!r) return '';
  const glyph = r.title.replace(/^(the|a|an)\s+/i, '').charAt(0);
  return `<div class="cover ${cls}" style="--c:${cuisineColour(r.cuisine)}">
    <span class="glyph">${esc(glyph)}</span>
    <span class="cz">${esc(r.cuisine)}${r.source === 'agent' ? ' · from Claude' : r.source === 'you' ? ' · yours' : ''}</span>
    <span class="ct">${esc(r.title)}</span></div>`;
}

export const totalMin = (r) => (r.prepMin || 0) + (r.cookMin || 0);
export function fmtMin(m) { if (m < 60) return `${m} min`; const h = Math.floor(m / 60); const r = m % 60; return r ? `${h} hr ${r}` : `${h} hr`; }

export function avgRating(recipeId) {
  const rs = S.db.history.filter((h) => h.recipeId === recipeId && h.rating).map((h) => h.rating);
  return rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null;
}
export function starsHtml(value, { name = '', small = false, readonly = false } = {}) {
  const v = Math.round(value || 0);
  if (readonly) return `<span class="stars ${small ? 'sm' : ''}" aria-label="${v} of 5">${[1, 2, 3, 4, 5].map((i) => `<button tabindex="-1" class="${i <= v ? 'on' : ''}" style="cursor:default">★</button>`).join('')}</span>`;
  return `<span class="stars ${small ? 'sm' : ''}" data-stars="${esc(name)}">${[1, 2, 3, 4, 5].map((i) => `<button type="button" data-star="${i}" class="${i <= v ? 'on' : ''}" aria-label="${i} star${i > 1 ? 's' : ''}">★</button>`).join('')}</span>`;
}

export function slotTitle(slot) {
  if (!slot) return '';
  if (slot.mode === 'eat-out') return slot.note ? `Out: ${slot.note}` : 'Eating out';
  if (slot.mode === 'skip') return slot.note || 'Nothing planned';
  return recipeById(slot.recipeId)?.title || 'Missing recipe';
}

export function issueNo(today) {
  // Issue number = ISO-ish week of the year — a small editorial touch
  const d = new Date(`${today}T12:00:00`);
  const start = new Date(d.getFullYear(), 0, 1);
  return Math.ceil(((d - start) / 86400000 + start.getDay() + 1) / 7);
}

export function downloadJson(name, data) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Re-fetch state from the server and re-render the current page.
export async function reload() { await refresh(); await window.pantryRender(); }

// Per-person intake for one day of a plan: one serving of each planned meal.
import { zero, addInto, roundNutrition } from '/lib/nutrition.mjs';
export function dayIntake(day) {
  const n = zero(); let estimated = false; let planned = 0;
  for (const meal of ['breakfast', 'lunch', 'dinner']) {
    const s = day.meals[meal];
    if (!s || s.mode === 'skip') continue;
    planned += 1;
    if (s.mode === 'eat-out') { n.kcal += s.kcal || S.db.preferences.eatOutKcal || 750; estimated = true; continue; }
    const r = recipeById(s.recipeId);
    if (r?.nutrition) addInto(n, r.nutrition);
  }
  return { ...roundNutrition(n), estimated, planned };
}
export const targetsFor = (memberIdx = 0) => ({ ...S.db.preferences.targets, ...(S.db.preferences.household?.[memberIdx]?.targets || {}) });
