// The Week — editable 7-day planner.
import {
  S, esc, api, reload, attempt, recipeById, weekOf, fmtDate, dayName, openSheet, icon, toast, $, slotTitle, totalMin, fmtMin,
  addDays, weekStart, dayIntake, targetsFor,
} from '../core.js';
import { MEALS, emptyWeek } from '/lib/plan.mjs';
import { rankRecipes, buildContext } from '/lib/recommend.mjs';
import { buildShoppingList } from '/lib/shopping.mjs';
import { toGrams } from '/lib/units.mjs';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function render(el, _params, query = {}) {
  const { db, today } = S;
  if (query.week) S.week = weekStart(query.week);
  const ws = S.week;
  const week = weekOf(ws);
  const end = addDays(ws, 6);
  const counts = { cook: 0, leftovers: 0, 'eat-out': 0 };
  for (const d of week.days) for (const m of MEALS) { const s = d.meals[m]; if (s && counts[s.mode] != null) counts[s.mode] += 1; }
  const shopping = buildShoppingList({ weeks: [week], recipes: db.recipes, inventory: db.inventory, catalog: S.catalog, fromDate: today });
  const intake = week.days.map(dayIntake).filter((x) => x.planned >= 2);
  const avg = intake.length ? Math.round(intake.reduce((a, b) => a + b.kcal, 0) / intake.length) : null;

  el.innerHTML = `
  <header class="page-head split">
    <div><span class="kicker">The week</span>
      <h1>${ws.slice(5, 7) === end.slice(5, 7) ? fmtDate(ws, { day: 'numeric' }) : fmtDate(ws, { day: 'numeric', month: 'long' })}–${fmtDate(end, { day: 'numeric', month: 'long' })}</h1>
      <p class="dek">${plural(counts.cook, 'cook')}, ${plural(counts.leftovers, 'leftover meal')}, ${counts['eat-out']} out. ${avg ? `About ${avg} kcal a day each.` : ''} ${shopping.count ? `${shopping.count} things to buy, ~£${Math.round(shopping.total)}.` : ''}</p></div>
    <div class="row no-print">
      <button class="icon-btn" id="prev" aria-label="Previous week">${icon('left')}</button>
      <button class="btn small ghost" id="this">This week</button>
      <button class="icon-btn" id="next" aria-label="Next week">${icon('right')}</button>
    </div>
  </header>

  <div class="row" style="margin-bottom:18px">
    <button class="btn primary" id="auto">${icon('spark')} Fill empty slots</button>
    <button class="btn" id="claude">Ask Claude to plan</button>
    <a class="btn" href="#/shop">Shopping list</a>
    <span class="spacer"></span>
    <button class="btn ghost small" id="clear">Clear week</button>
  </div>

  <div class="week" role="grid">
    <div class="hd"></div>${MEALS.map((m) => `<div class="hd label">${m}</div>`).join('')}
    ${week.days.map((d) => `
      <div class="day ${d.date === today ? 'today' : ''}"><div class="dn">${dayName(d.date, 'short')}</div><div class="dd">${fmtDate(d.date, { day: 'numeric', month: 'short' })}</div></div>
      ${MEALS.map((m) => `<div class="cell">${slotButton(d, m, today)}</div>`).join('')}`).join('')}
  </div>
  <div class="week-mobile">
    ${week.days.map((d) => `<div class="wm-day ${d.date === today ? 'today' : ''}">
      <h3>${dayName(d.date)} <span class="small muted" style="font-family:var(--sans)">${fmtDate(d.date, { day: 'numeric', month: 'short' })}${d.date === today ? ' · today' : ''}</span></h3>
      ${MEALS.map((m) => `<div class="wm-row"><span class="label">${m}</span>${slotButton(d, m, today)}</div>`).join('')}
    </div>`).join('')}
  </div>
  <p class="small muted" style="margin-top:16px">Tip: a batch cook (servings &gt; 2) can fill later lunches with leftovers. Office lunches are marked <span class="tag">office</span>; Pantry prefers recipes that pack well for those.</p>`;

  $('#prev', el).addEventListener('click', () => { S.week = addDays(ws, -7); render(el); });
  $('#next', el).addEventListener('click', () => { S.week = addDays(ws, 7); render(el); });
  $('#this', el).addEventListener('click', () => { S.week = weekStart(today); render(el); });
  $('#auto', el).addEventListener('click', () => attempt(async () => { await api('POST', `/api/plans/${ws}/autofill`); await reload(); }, 'Filled — using what needs eating first'));
  $('#clear', el).addEventListener('click', async () => {
    if (!confirm('Clear every meal this week?')) return;
    await attempt(() => api('PUT', `/api/plans/${ws}`, emptyWeek(ws))); await reload();
  });
  $('#claude', el).addEventListener('click', () => openSheet(`
    <span class="kicker">Claude meal agent</span><h2>Plan this week with Claude</h2>
    <p style="margin-top:10px">The <b>meal-planner</b> agent reads your kitchen, preferences, ratings and history, then writes new recipes and fills this plan directly. It runs inside Claude Code on your computer — no API key or extra service needed.</p>
    <ol class="small" style="line-height:1.8">
      <li>Open a terminal in the Pantry folder.</li>
      <li>Run <span class="code">claude</span></li>
      <li>Type <span class="code">/plan-week ${esc(ws)}</span> — or just ask, e.g. <i>“plan next week, we're out Friday, something special Saturday”</i>.</li>
      <li>Come back here and refresh — the plan, any new recipes and a note from the agent will be waiting.</li>
    </ol>
    <p class="small muted">Prefer to stay in the browser? “Fill empty slots” uses Pantry's built-in engine, which works offline.</p>`));
  el.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => {
    const [date, meal] = b.dataset.slot.split('|');
    slotSheet(week, date, meal);
  }));
  if (query.date && query.meal && week.days.some((d) => d.date === query.date)) {
    history.replaceState(null, '', '#/plan');
    slotSheet(week, query.date, query.meal);
  }
}

function slotButton(day, meal, today) {
  const s = day.meals[meal];
  const past = day.date < today;
  if (!s) return `<button class="slot empty ${past ? 'past' : ''}" data-slot="${day.date}|${meal}">+ ${meal}</button>`;
  const r = s.recipeId ? recipeById(s.recipeId) : null;
  return `<button class="slot mode-${s.mode} ${s.cooked ? 'cooked' : ''} ${past ? 'past' : ''}" data-slot="${day.date}|${meal}">
    <span class="st">${esc(slotTitle(s))}</span>
    <span class="sm">
      ${s.mode === 'leftovers' ? '<span class="tag olive">leftovers</span>' : ''}
      ${s.mode === 'eat-out' ? `<span class="tag saffron">out · ~${s.kcal} kcal</span>` : ''}
      ${s.mode === 'cook' && s.servings > 2 ? `<span class="tag">batch ×${s.servings}</span>` : ''}
      ${s.packed ? '<span class="tag">office</span>' : ''}
      ${s.cooked ? '<span class="tag olive">✓</span>' : ''}
      ${s.source === 'agent' ? '<span class="tag outline">claude</span>' : ''}
      ${r && s.mode === 'cook' ? `<span class="small muted">${fmtMin(totalMin(r))}</span>` : ''}
    </span></button>`;
}

// ── Slot editor ─────────────────────────────────────────────
function slotSheet(week, date, meal) {
  const { db, today, catalog } = S;
  const current = week.days.find((d) => d.date === date).meals[meal];
  const state = {
    mode: current?.mode || 'cook', recipeId: current?.recipeId || null, servings: current?.servings || 2,
    packed: current?.packed ?? (meal === 'lunch' && (db.preferences.officeDays || []).includes(week.days.findIndex((d) => d.date === date))),
    note: current?.note || '', kcal: current?.kcal || db.preferences.eatOutKcal || 750, all: false, q: '', spreadLeftovers: true,
  };
  // what's planned elsewhere this week, for ingredient reuse scoring
  const ctx = buildContext({ inventory: db.inventory, catalog, prefs: db.preferences, history: db.history, recipes: db.recipes, today });
  for (const d of week.days) for (const m of MEALS) {
    const s = d.meals[m];
    if (s?.recipeId && !(d.date === date && m === meal)) {
      ctx.usedThisWeek.set(s.recipeId, (ctx.usedThisWeek.get(s.recipeId) || 0) + 1);
      for (const l of recipeById(s.recipeId)?.ingredients || []) {
        ctx.planned.add(l.id);
        const ing = catalog.get(l.id); if (ing) ctx.claimed.set(l.id, (ctx.claimed.get(l.id) || 0) + (toGrams(ing, l.qty, l.unit) || 0));
      }
    }
  }
  // batch cooks this week & last whose leftovers could be eaten here
  const batches = [];
  for (const w of [db.plans[addDays(week.start, -7)], week].filter(Boolean)) {
    for (const d of w.days) for (const m of MEALS) { const s = d.meals[m]; if (s?.mode === 'cook' && s.servings > 2 && `${d.date}:${m}` < `${date}:${meal}`) batches.push({ ...s, key: `${d.date}:${m}`, date: d.date }); }
  }
  for (const x of db.inventory.filter((i) => i.kind === 'leftover')) if (!batches.some((b) => b.recipeId === x.recipeId)) batches.push({ recipeId: x.recipeId, key: null, fromFridge: x });

  const { el, close } = openSheet(`<div id="slot"></div>`, { wide: true });
  const root = $('#slot', el);

  const draw = () => {
    const ranked = rankRecipes(db.recipes, { ...ctx, date, meal: state.all ? undefined : meal, packed: state.packed }, 60)
      .filter((x) => !state.q || x.recipe.title.toLowerCase().includes(state.q.toLowerCase()) || x.recipe.cuisine.toLowerCase().includes(state.q.toLowerCase()));
    const r = state.recipeId ? recipeById(state.recipeId) : null;
    const extra = r && state.mode === 'cook' ? Math.max(0, state.servings - 2) : 0;
    root.innerHTML = `
      <span class="kicker">${dayName(date)} ${fmtDate(date, { day: 'numeric', month: 'long' })} · ${meal}</span>
      <h2>${r && state.mode !== 'eat-out' && state.mode !== 'skip' ? esc(r.title) : state.mode === 'eat-out' ? 'Eating out' : state.mode === 'skip' ? 'Nothing planned' : 'What\'s for ' + meal + '?'}</h2>
      <div class="row" style="margin:16px 0 18px">
        <div class="seg" role="tablist">${[['cook', 'Cook'], ['leftovers', 'Leftovers'], ['eat-out', 'Eat out'], ['skip', 'Skip']].map(([k, l]) => `<button class="${state.mode === k ? 'on' : ''}" data-mode="${k}">${l}</button>`).join('')}</div>
        ${meal === 'lunch' ? `<label class="row small"><input type="checkbox" id="packed" ${state.packed ? 'checked' : ''}> Office lunch (pack it)</label>` : ''}
      </div>

      ${state.mode === 'cook' ? `
        <div class="grid" style="grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:24px" id="cookgrid">
          <div>
            <div class="row" style="margin-bottom:10px"><input type="search" id="rq" placeholder="Search recipes" value="${esc(state.q)}" style="flex:1"><label class="small row"><input type="checkbox" id="all" ${state.all ? 'checked' : ''}> any meal</label></div>
            <div class="label" style="margin-bottom:8px">Best for this slot</div>
            <div class="sugg">${ranked.map((x) => `
              <button class="${x.recipe.id === state.recipeId ? 'on' : ''}" data-pick="${esc(x.recipe.id)}">
                <span class="t">${esc(x.recipe.title)}</span><span class="k">${fmtMin(totalMin(x.recipe))} · ${x.recipe.nutrition?.kcal} kcal</span>
                ${x.reasons.length ? `<span class="why">${esc(x.reasons.slice(0, 3).join(' · '))}</span>` : ''}
              </button>`).join('') || '<p class="muted">No matches.</p>'}</div>
          </div>
          <div>
            <span class="label">Servings</span>
            <div class="row" style="margin:6px 0 4px"><button class="icon-btn" data-serv="-1">${icon('minus')}</button><span class="num" style="font-size:30px;min-width:40px;text-align:center">${state.servings}</span><button class="icon-btn" data-serv="1">${icon('plus')}</button></div>
            <p class="small muted">${extra ? `Batch cook: ${extra} portion${extra > 1 ? 's' : ''} left over.` : 'Dinner for two.'}</p>
            ${extra >= 2 ? `<label class="row small" style="margin-top:6px"><input type="checkbox" id="spread" ${state.spreadLeftovers ? 'checked' : ''}> Put leftovers into the next empty lunches</label>` : ''}
            ${r ? `<hr class="rule"><div class="small"><b>${r.nutrition?.kcal} kcal</b> · ${r.nutrition?.protein} g protein · ${r.nutrition?.fibre} g fibre <span class="muted">per serving</span></div>
              <p class="small muted" style="margin-top:6px">${esc(r.blurb || '')}</p><a class="link small" href="#/recipe/${esc(r.id)}" data-close-link>Open recipe</a>` : ''}
          </div>
        </div>` : ''}

      ${state.mode === 'leftovers' ? `
        <div class="label" style="margin-bottom:8px">From a batch cook</div>
        <div class="sugg">${batches.map((b) => `<button class="${b.recipeId === state.recipeId ? 'on' : ''}" data-pick="${esc(b.recipeId)}" data-batch="${esc(b.key || '')}">
            <span class="t">${esc(recipeById(b.recipeId)?.title || b.recipeId)}</span><span class="k">${b.fromFridge ? `${b.fromFridge.quantity} portions in the ${b.fromFridge.location}` : `cooked ${dayName(b.date, 'short')} ×${b.servings}`}</span></button>`).join('')
      || '<p class="muted small">No batch cooks planned yet. Plan a dinner with 4–6 servings first, or pick any recipe below.</p>'}</div>
        <details style="margin-top:12px"><summary class="small">Any recipe</summary><div class="sugg" style="margin-top:8px">${db.recipes.map((x) => `<button class="${x.id === state.recipeId ? 'on' : ''}" data-pick="${esc(x.id)}"><span class="t">${esc(x.title)}</span></button>`).join('')}</div></details>` : ''}

      ${state.mode === 'eat-out' ? `
        <div class="grid cols-2">
          <label class="field"><span class="label">Where / what</span><input type="text" id="note" value="${esc(state.note)}" placeholder="Dishoom, friends' for dinner, office canteen…"></label>
          <label class="field"><span class="label">Calorie estimate (each)</span><input type="number" id="kcal" value="${esc(state.kcal)}"></label>
        </div><p class="small muted" style="margin-top:8px">Eating out is counted in nutrition as an estimate only, and adds nothing to the shopping list.</p>` : ''}
      ${state.mode === 'skip' ? `<label class="field"><span class="label">Note (optional)</span><input type="text" id="note" value="${esc(state.note)}" placeholder="Late lunch, fasting, travelling…"></label>` : ''}
      ${state.mode === 'cook' || state.mode === 'leftovers' ? `<label class="field" style="margin-top:14px"><span class="label">Note</span><input type="text" id="note" value="${esc(state.note)}" placeholder="optional"></label>` : ''}

      <div class="row" style="margin-top:22px">
        <button class="btn primary" id="save" ${['cook', 'leftovers'].includes(state.mode) && !state.recipeId ? 'disabled' : ''}>Save</button>
        ${current ? '<button class="btn ghost" id="remove">Clear slot</button>' : ''}
        ${r && state.mode === 'cook' && date >= addDays(today, -1) && date <= addDays(today, 1) ? `<a class="btn" href="#/cook/${esc(r.id)}?servings=${state.servings}&date=${date}&meal=${meal}" data-close-link>Cook now</a>` : ''}
      </div>`;

    root.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { state.mode = b.dataset.mode; if (state.mode === 'leftovers' && batches[0] && !state.recipeId) state.recipeId = batches[0].recipeId; draw(); }));
    root.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
      state.recipeId = b.dataset.pick; state.batchOf = b.dataset.batch || null;
      const rr = recipeById(state.recipeId);
      if (state.mode === 'cook' && (rr.tags || []).includes('batch') && state.servings === 2 && meal === 'dinner') state.servings = Math.max(4, Math.min(rr.servings, 6));
      draw();
    }));
    root.querySelectorAll('[data-serv]').forEach((b) => b.addEventListener('click', () => { state.servings = Math.max(1, state.servings + Number(b.dataset.serv)); draw(); }));
    root.querySelectorAll('[data-close-link]').forEach((a) => a.addEventListener('click', () => close()));
    $('#packed', root)?.addEventListener('change', (e) => { state.packed = e.target.checked; draw(); });
    $('#all', root)?.addEventListener('change', (e) => { state.all = e.target.checked; draw(); });
    $('#spread', root)?.addEventListener('change', (e) => { state.spreadLeftovers = e.target.checked; });
    const rq = $('#rq', root);
    rq?.addEventListener('input', () => { state.q = rq.value; const p = rq.selectionStart; draw(); const n = $('#rq', root); n.focus(); n.setSelectionRange(p, p); });
    $('#note', root)?.addEventListener('input', (e) => { state.note = e.target.value; });
    $('#kcal', root)?.addEventListener('input', (e) => { state.kcal = Number(e.target.value); });
    $('#remove', root)?.addEventListener('click', () => save(null));
    $('#save', root)?.addEventListener('click', () => save({
      mode: state.mode, recipeId: state.recipeId, servings: state.mode === 'leftovers' ? Math.min(state.servings, 2) : state.servings,
      packed: meal === 'lunch' && state.packed, note: state.note, kcal: state.kcal, batchOf: state.mode === 'leftovers' ? state.batchOf : undefined,
    }));
  };

  const save = async (slot) => {
    const w = structuredClone(weekOf(week.start));
    const day = w.days.find((d) => d.date === date);
    day.meals[meal] = slot;
    // spread leftovers from a batch cook into the following empty lunches
    if (slot?.mode === 'cook' && slot.servings > 2 && state.spreadLeftovers) {
      let portions = slot.servings - 2; let placed = 0;
      for (const d of w.days) {
        if (portions < 2) break;
        if (d.date <= date || d.meals.lunch) continue;
        d.meals.lunch = { mode: 'leftovers', recipeId: slot.recipeId, servings: 2, packed: (db.preferences.officeDays || []).includes(w.days.indexOf(d)), batchOf: `${date}:${meal}` };
        portions -= 2; placed += 1;
      }
      if (placed) toast(`${placed} lunch${placed > 1 ? 'es' : ''} filled with leftovers${portions >= 2 ? ` · ${portions} portions spare (freeze them, or plan next week)` : ''}`);
    }
    await attempt(() => api('PUT', `/api/plans/${week.start}`, w));
    close(); await reload();
  };
  draw();
}

export { targetsFor };
