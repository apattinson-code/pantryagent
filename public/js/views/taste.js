// Your table — preferences, targets, ratings and what Pantry has learned.
import {
  S, esc, api, reload, attempt, recipeById, $, fmtDate, starsHtml, ingName, toast, downloadJson,
} from '../core.js';
import { learnTastes } from '/lib/recommend.mjs';
import { NUTRIENTS, DEFAULT_TARGETS } from '/lib/nutrition.mjs';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const CUISINES = ['British', 'Italian', 'French', 'Spanish', 'Greek', 'Turkish', 'Middle Eastern', 'North African', 'Indian', 'Thai', 'Vietnamese', 'Chinese', 'Japanese', 'Korean', 'Mexican', 'Scandinavian'];
const PRESETS = {
  'gentle-weight-loss': { label: 'Gentle weight loss', targets: { kcal: 1800, protein: 110, carbs: 180, fat: 60, fibre: 30, sugar: 50, salt: 6 } },
  maintain: { label: 'Maintain', targets: { kcal: 2100, protein: 100, carbs: 240, fat: 75, fibre: 30, sugar: 60, salt: 6 } },
  active: { label: 'Active / muscle gain', targets: { kcal: 2500, protein: 150, carbs: 280, fat: 85, fibre: 35, sugar: 70, salt: 6 } },
};

export function render(el, params = []) {
  const { db } = S;
  const p = db.preferences;
  const tastes = learnTastes(db.history, db.recipes);
  const save = (patch, msg = 'Saved') => attempt(async () => { await api('PUT', '/api/preferences', patch); await reload(); }, msg);
  const cuisines = [...new Set([...CUISINES, ...db.recipes.map((r) => r.cuisine), ...(p.likedCuisines || [])])].sort();
  const loved = Object.entries(tastes.recipe).filter(([, v]) => v.avg >= 1).sort((a, b) => b[1].avg - a[1].avg);
  const meh = Object.entries(tastes.recipe).filter(([, v]) => v.avg <= -1);
  const ingLove = Object.entries(tastes.ingredient).filter(([, v]) => v.n >= 2 && v.avg >= 1).sort((a, b) => b[1].avg - a[1].avg).slice(0, 8);
  const ingMeh = Object.entries(tastes.ingredient).filter(([, v]) => v.n >= 1 && v.avg <= -1).slice(0, 8);
  const history = [...db.history].sort((a, b) => (b.cookedAt || b.date).localeCompare(a.cookedAt || a.date));

  el.innerHTML = `
  <header class="page-head"><span class="kicker">Preferences</span><h1>Your table</h1>
    <p class="dek">How you like to eat. Everything here is saved on this computer and read by both Pantry's suggestions and the Claude meal agent.</p></header>

  <div class="grid cols-2">
  <section class="section">
    <div class="section-head"><h2><span class="idx">01</span>Household &amp; targets</h2></div>
    <div class="row" style="margin-bottom:14px">${Object.entries(PRESETS).map(([k, v]) => `<button class="chip ${p.goal === k ? 'on' : ''}" data-preset="${k}">${v.label}</button>`).join('')}</div>
    <div class="grid cols-2" style="gap:12px">${(p.household || []).map((m, i) => `<label class="field"><span class="label">Person ${i + 1}</span><input type="text" data-name="${i}" value="${esc(m.name)}"></label>`).join('')}</div>
    <p class="small muted" style="margin:14px 0 6px">Daily targets per person (shared). Fine-tune per person below.</p>
    <div class="grid cols-4" style="gap:10px">${NUTRIENTS.map((n) => `<label class="field"><span class="label">${n.label}${['sugar', 'salt', 'fat'].includes(n.key) ? ' max' : ''}</span><input type="number" data-target="${n.key}" value="${p.targets[n.key]}"></label>`).join('')}</div>
    <details style="margin-top:12px"><summary class="small">Different targets for each person</summary>
      ${(p.household || []).map((m, i) => `<div style="margin-top:12px"><span class="label">${esc(m.name)}</span><div class="grid cols-4" style="gap:8px;margin-top:6px">${NUTRIENTS.slice(0, 4).map((n) => `<label class="field"><span class="small muted">${n.label}</span><input type="number" data-mtarget="${i}:${n.key}" value="${m.targets?.[n.key] ?? ''}" placeholder="${p.targets[n.key]}"></label>`).join('')}</div></div>`).join('')}
    </details>
  </section>

  <section class="section">
    <div class="section-head"><h2><span class="idx">02</span>Time, effort &amp; money</h2></div>
    <div class="grid cols-3 keep-2" style="gap:12px">
      <label class="field"><span class="label">Weeknight max (min)</span><input type="number" data-num="weeknightMaxMinutes" value="${p.weeknightMaxMinutes}"></label>
      <label class="field"><span class="label">Weekend max (min)</span><input type="number" data-num="weekendMaxMinutes" value="${p.weekendMaxMinutes}"></label>
      <label class="field"><span class="label">Weekday breakfast (min)</span><input type="number" data-num="weekdayBreakfastMaxMinutes" value="${p.weekdayBreakfastMaxMinutes}"></label>
      <label class="field"><span class="label">Weekly budget (£)</span><input type="number" data-num="weeklyBudget" value="${p.weeklyBudget}"></label>
      <label class="field"><span class="label">Eating out (kcal est.)</span><input type="number" data-num="eatOutKcal" value="${p.eatOutKcal}"></label>
    </div>
    <div style="margin-top:16px"><span class="label">Cooking style</span>
      <div class="seg" style="margin-top:6px">${[['minimal', 'Keep it simple'], ['balanced', 'Balanced'], ['adventurous', 'Adventurous']].map(([k, l]) => `<button class="${p.effort === k ? 'on' : ''}" data-effort="${k}">${l}</button>`).join('')}</div></div>
    <div style="margin-top:16px" class="row"><label class="row"><input type="checkbox" id="batch" ${p.batchCooking ? 'checked' : ''}> Batch cook on</label>
      <select id="batchDay" style="width:auto">${DAYS.map((d, i) => `<option value="${i}" ${p.batchDay === i ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
    <div style="margin-top:16px"><span class="label">Office days (packed lunches)</span>
      <div class="chips" style="margin-top:6px">${DAYS.map((d, i) => `<button class="chip ${(p.officeDays || []).includes(i) ? 'on' : ''}" data-office="${i}">${d}</button>`).join('')}</div></div>
  </section>
  </div>

  <div class="grid cols-2">
  <section class="section">
    <div class="section-head"><h2><span class="idx">03</span>Cuisines you love</h2></div>
    <div class="chips">${cuisines.map((c) => `<button class="chip ${(p.likedCuisines || []).includes(c) ? 'on' : ''}" data-cuisine="${esc(c)}">${esc(c)}</button>`).join('')}</div>
  </section>
  <section class="section">
    <div class="section-head"><h2><span class="idx">04</span>Ingredients you'd rather not</h2></div>
    <div class="chips" style="margin-bottom:10px">${(p.dislikedIngredients || []).map((id) => `<button class="chip neg on" data-undislike="${esc(id)}">${esc(ingName(id))} <span class="x">✕</span></button>`).join('') || '<span class="small muted">None yet — recipes containing these are never suggested.</span>'}</div>
    <input type="text" id="dis" placeholder="Add an ingredient — e.g. coriander, aubergine" autocomplete="off"><div class="chips" id="dis-s" style="margin-top:8px"></div>
  </section>
  </div>

  <section class="section">
    <div class="section-head"><h2><span class="idx">05</span>Notes for the meal agent</h2><span class="small muted">Free text — Claude reads this every time it plans</span></div>
    <textarea id="notes" style="min-height:100px">${esc(p.notes || '')}</textarea>
    <div class="row" style="margin-top:8px"><button class="btn small" id="savenotes">Save notes</button></div>
  </section>

  <section class="section">
    <div class="section-head"><h2><span class="idx">06</span>What Pantry has learned</h2><span class="small muted">from ${db.history.filter((h) => h.rating).length} ratings</span></div>
    <div class="grid cols-3">
      <div><span class="label">Dishes you love</span><ul class="list tight" style="margin-top:8px">${loved.map(([id, v]) => `<li><a class="grow" href="#/recipe/${esc(id)}" style="text-decoration:none;font-family:var(--serif)">${esc(recipeById(id)?.title || id)}</a>${starsHtml(v.avg + 3, { readonly: true, small: true })}</li>`).join('') || '<li class="muted small">Rate meals after cooking and they\'ll appear here.</li>'}</ul>
        ${meh.length ? `<span class="label" style="display:block;margin-top:14px">Less keen</span><ul class="list tight" style="margin-top:8px">${meh.map(([id]) => `<li class="small">${esc(recipeById(id)?.title || id)}</li>`).join('')}</ul>` : ''}</div>
      <div><span class="label">Cuisine affinity</span><div style="margin-top:8px">${Object.entries(tastes.cuisine).sort((a, b) => b[1].avg - a[1].avg).map(([c, v]) => `
        <div class="nut-row" style="grid-template-columns:110px 1fr 40px"><span class="small">${esc(c)}</span><div class="meter ${v.avg < 0 ? 'over' : ''}"><i style="width:${Math.abs(v.avg) * 50}%"></i></div><span class="small v">${v.avg > 0 ? '+' : ''}${v.avg.toFixed(1)}</span></div>`).join('') || '<p class="muted small">Not enough ratings yet.</p>'}</div></div>
      <div><span class="label">Ingredients that keep scoring well</span><div class="chips" style="margin-top:8px">${ingLove.map(([id]) => `<span class="chip">${esc(ingName(id))}</span>`).join('') || '<span class="small muted">Needs a few more ratings.</span>'}</div>
        ${ingMeh.length ? `<span class="label" style="display:block;margin-top:14px">…and ones in meals you didn't enjoy</span><div class="chips" style="margin-top:8px">${ingMeh.map(([id]) => `<span class="chip">${esc(ingName(id))}</span>`).join('')}</div>` : ''}</div>
    </div>
  </section>

  <section class="section">
    <div class="section-head"><h2><span class="idx">07</span>Meal history</h2><span class="small muted">${db.history.length} meals cooked</span></div>
    ${history.length ? `<ul class="list">${history.slice(0, 40).map((h) => `<li>
      <span class="label" style="width:96px">${fmtDate(h.date)}</span>
      <div class="grow"><a href="#/recipe/${esc(h.recipeId)}" style="text-decoration:none;font-family:var(--serif);font-size:17px">${esc(recipeById(h.recipeId)?.title || h.title || h.recipeId)}</a>
        <div class="sub">${esc(h.meal)} · ${h.servings} servings${h.comment ? ` · “${esc(h.comment)}”` : ''}</div></div>
      ${starsHtml(h.rating, { name: h.id, small: true })}
      <button class="icon-btn" data-delh="${esc(h.id)}" aria-label="Delete">✕</button></li>`).join('')}</ul>` : '<p class="empty">Cook something and it will be logged here.</p>'}
  </section>

  <section class="section" id="integrations">
    <div class="section-head"><h2><span class="idx">08</span>What works, and what needs an integration</h2></div>
    <div class="grid cols-2">
      <div><span class="integration works">Works offline, in this app</span>
        <ul class="small" style="line-height:1.9;margin-top:10px;padding-left:18px">
          <li>Kitchen inventory with use-by tracking (fridge, freezer, cupboard)</li>
          <li>Reading pasted receipt / online-order text, with confirmation of uncertain items</li>
          <li>Weekly planner: meals for two, batch cooking, leftovers, office lunches, eating out</li>
          <li>Built-in suggestion engine (expiry-first, reuse, ratings, effort, nutrition)</li>
          <li>Shopping list by supermarket aisle, pack sizes, budget estimate, put-away to inventory</li>
          <li>Nutrition estimates from a 120-ingredient database; configurable targets</li>
          <li>Cooking mode with timers; deducts ingredients &amp; stores leftovers</li>
          <li>Ratings, dislikes, cuisines, effort — all persisted in <span class="code">data/pantry.json</span></li>
        </ul></div>
      <div><span class="integration">Needs Claude Code (your existing subscription — no API key)</span>
        <ul class="small" style="line-height:1.9;margin-top:10px;padding-left:18px">
          <li><b>Photo identification</b> of groceries, receipts and cupboards — upload here, then run <span class="code">/scan-photos</span></li>
          <li><b>Creative meal planning</b> with brand-new recipes — run <span class="code">/plan-week</span> or talk to the <span class="code">meal-planner</span> agent</li>
        </ul>
        <span class="integration" style="margin-top:14px">Not built — would need an external service</span>
        <ul class="small" style="line-height:1.9;margin-top:10px;padding-left:18px">
          <li>In-app AI without Claude Code (Anthropic API key, paid per use)</li>
          <li>Live supermarket prices / sending the basket to Ocado, Tesco or Sainsbury's</li>
          <li>Barcode lookup (e.g. Open Food Facts) and sync between two phones</li>
        </ul></div>
    </div>
  </section>

  <section class="section">
    <div class="section-head"><h2><span class="idx">09</span>Your data</h2></div>
    <div class="row"><button class="btn small" id="export">Download a backup (JSON)</button><button class="btn small" id="demo">Load sample kitchen</button><button class="btn small danger" id="wipe">Empty the kitchen</button></div>
    <p class="small muted" style="margin-top:8px">Loading the sample or emptying the kitchen first saves a backup to <span class="code">data/backups/</span>.</p>
  </section>`;

  // wiring
  el.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => save({ goal: b.dataset.preset, targets: { ...DEFAULT_TARGETS, ...PRESETS[b.dataset.preset].targets } }, `Targets set for ${PRESETS[b.dataset.preset].label.toLowerCase()}`)));
  el.querySelectorAll('[data-name]').forEach((i) => i.addEventListener('change', () => { const h = structuredClone(p.household); h[i.dataset.name].name = i.value || `Person ${Number(i.dataset.name) + 1}`; save({ household: h }); }));
  el.querySelectorAll('[data-target]').forEach((i) => i.addEventListener('change', () => save({ targets: { ...p.targets, [i.dataset.target]: Number(i.value) } })));
  el.querySelectorAll('[data-mtarget]').forEach((i) => i.addEventListener('change', () => {
    const [idx, key] = i.dataset.mtarget.split(':'); const h = structuredClone(p.household);
    h[idx].targets = { ...(h[idx].targets || {}) };
    if (i.value === '') delete h[idx].targets[key]; else h[idx].targets[key] = Number(i.value);
    if (!Object.keys(h[idx].targets).length) h[idx].targets = null;
    save({ household: h });
  }));
  el.querySelectorAll('[data-num]').forEach((i) => i.addEventListener('change', () => save({ [i.dataset.num]: Number(i.value) })));
  el.querySelectorAll('[data-effort]').forEach((b) => b.addEventListener('click', () => save({ effort: b.dataset.effort })));
  $('#batch', el).addEventListener('change', (e) => save({ batchCooking: e.target.checked }));
  $('#batchDay', el).addEventListener('change', (e) => save({ batchDay: Number(e.target.value) }));
  el.querySelectorAll('[data-office]').forEach((b) => b.addEventListener('click', () => {
    const s = new Set(p.officeDays || []); const d = Number(b.dataset.office); if (s.has(d)) s.delete(d); else s.add(d);
    save({ officeDays: [...s].sort() });
  }));
  el.querySelectorAll('[data-cuisine]').forEach((b) => b.addEventListener('click', () => {
    const s = new Set(p.likedCuisines || []); const c = b.dataset.cuisine; if (s.has(c)) s.delete(c); else s.add(c);
    save({ likedCuisines: [...s] });
  }));
  el.querySelectorAll('[data-undislike]').forEach((b) => b.addEventListener('click', () => save({ dislikedIngredients: p.dislikedIngredients.filter((x) => x !== b.dataset.undislike) })));
  const dis = $('#dis', el);
  dis.addEventListener('input', () => {
    $('#dis-s', el).innerHTML = S.catalog.search(dis.value, 6).map((i) => `<button class="chip" data-dis="${esc(i.id)}">${esc(i.name)}</button>`).join('');
    el.querySelectorAll('[data-dis]').forEach((b) => b.addEventListener('click', () => save({ dislikedIngredients: [...new Set([...(p.dislikedIngredients || []), b.dataset.dis])] }, 'Noted — Pantry won\'t suggest it')));
  });
  $('#savenotes', el).addEventListener('click', () => save({ notes: $('#notes', el).value }));
  el.querySelectorAll('[data-stars]').forEach((s) => s.querySelectorAll('[data-star]').forEach((b) => b.addEventListener('click', () => attempt(async () => {
    await api('PUT', `/api/history/${s.dataset.stars}`, { rating: Number(b.dataset.star) }); await reload();
  }, 'Rating saved'))));
  el.querySelectorAll('[data-delh]').forEach((b) => b.addEventListener('click', () => attempt(async () => { await api('DELETE', `/api/history/${b.dataset.delh}`); await reload(); })));
  $('#export', el).addEventListener('click', () => downloadJson(`pantry-backup-${S.today}.json`, db));
  $('#demo', el).addEventListener('click', async () => { if (!confirm('Replace your inventory and history with the sample kitchen? (A backup is saved first.)')) return; await attempt(() => api('POST', '/api/demo'), 'Sample kitchen loaded'); await reload(); });
  $('#wipe', el).addEventListener('click', async () => { if (!confirm('Remove every item from the kitchen? (A backup is saved first.)')) return; await attempt(() => api('POST', '/api/reset-inventory'), 'Kitchen emptied'); await reload(); });
  if (params[0] === 'integrations') setTimeout(() => $('#integrations', el)?.scrollIntoView({ behavior: 'smooth' }), 50);
  void toast;
}
