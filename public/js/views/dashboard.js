// Today — the front page.
import {
  S, esc, api, reload, attempt, recipeById, weekOf, itemName, formatQty, fmtDate, dayName, coverHtml, totalMin, fmtMin, slotTitle,
  dayIntake, targetsFor, weekStart, addDays, toast,
} from '../core.js';
import { expiryStatus, expiryLabel, daysLeft } from '/lib/inventory.mjs';
import { buildShoppingList } from '/lib/shopping.mjs';
import { rankRecipes, buildContext } from '/lib/recommend.mjs';
import { MEALS } from '/lib/plan.mjs';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function render(el) {
  const { db, today, catalog } = S;
  const ws = weekStart(today);
  const week = weekOf(ws);
  const todayDay = week.days.find((d) => d.date === today);
  const useFirst = db.inventory
    .filter((x) => ['expired', 'today', 'soon', 'week'].includes(expiryStatus(x, today)))
    .sort((a, b) => (daysLeft(a, today) ?? 99) - (daysLeft(b, today) ?? 99));
  const ctx = buildContext({ inventory: db.inventory, catalog, prefs: db.preferences, history: db.history, recipes: db.recipes, today });
  const hour = new Date().getHours();
  const nextMeal = hour < 10 ? 'breakfast' : hour < 14 ? 'lunch' : 'dinner';
  const top = rankRecipes(db.recipes, { ...ctx, date: today, meal: nextMeal === 'breakfast' ? 'breakfast' : 'dinner' }, 3);
  const shopping = buildShoppingList({ weeks: [...new Set([ws, S.week || ws])].map(weekOf), recipes: db.recipes, inventory: db.inventory, catalog, fromDate: today, extras: db.shopping.extras, checked: db.shopping.checked });
  const planned = week.days.reduce((n, d) => n + MEALS.filter((m) => d.meals[m]).length, 0);
  const intakeDays = week.days.map(dayIntake).filter((x) => x.planned >= 2);
  const avgKcal = intakeDays.length ? Math.round(intakeDays.reduce((a, b) => a + b.kcal, 0) / intakeDays.length) : null;
  const targets = targetsFor(0);
  const reviewScans = db.scans.filter((s) => s.status === 'review');
  const pendingScans = db.scans.filter((s) => s.status === 'pending');
  const empty = db.inventory.length === 0;

  // Editorial headline
  const tonight = todayDay?.meals.dinner;
  let headline; let dek;
  if (empty) {
    headline = 'An empty larder, a clean slate.';
    dek = 'Tell Pantry what\'s in your fridge, freezer and cupboards — or try it with a sample kitchen first.';
  } else if (tonight && tonight.mode !== 'skip') {
    headline = tonight.mode === 'eat-out' ? `Tonight, someone else is cooking.` : `Tonight: ${slotTitle(tonight).split(' with ')[0].toLowerCase()}.`;
    dek = useFirst.length ? `${useFirst.length} thing${useFirst.length > 1 ? 's' : ''} in the kitchen need${useFirst.length > 1 ? '' : 's'} eating soon — ${useFirst.slice(0, 3).map((x) => itemName(x).toLowerCase()).join(', ')}.` : 'Nothing is about to go off. A rare, calm week.';
  } else if (top[0]) {
    const first = useFirst[0];
    headline = first ? `The ${itemName(first).toLowerCase().replace(/\s*\(.*\)/, '')} won't wait. Make the ${top[0].recipe.title.split(' with ')[0].toLowerCase()}.` : `Tonight could be ${top[0].recipe.title.split(' with ')[0].toLowerCase()}.`;
    dek = top[0].reasons.slice(0, 2).join(' · ');
  } else {
    headline = `${greeting()}.`;
    dek = 'Plan the week and Pantry will handle the list.';
  }

  el.innerHTML = `
  <header class="page-head fade-in">
    <span class="kicker">${esc(dayName(today))} · ${planned} of 21 meals planned this week</span>
    <h1>${esc(headline)}</h1>
    <p class="dek">${esc(dek)}</p>
  </header>

  ${empty ? `
  <section class="section panel tint">
    <div class="grid cols-3">
      <div><span class="label">Start here</span><h3 style="margin:6px 0 8px">Stock the kitchen</h3><p class="small muted">Add what you have by hand, paste a supermarket receipt, or upload photos for Claude to identify.</p><a class="btn primary small" href="#/kitchen">Open the kitchen</a></div>
      <div><span class="label">Or</span><h3 style="margin:6px 0 8px">Try a sample kitchen</h3><p class="small muted">37 realistic items with staggered expiry dates and a few rated meals, so you can see everything working.</p><button class="btn small" id="demo">Load sample kitchen</button></div>
      <div><span class="label">Then</span><h3 style="margin:6px 0 8px">Plan the week</h3><p class="small muted">Auto-fill uses what's expiring first; the Claude Code meal agent can invent new recipes around it.</p><a class="btn small" href="#/plan">Plan the week</a></div>
    </div>
  </section>` : ''}

  ${reviewScans.length ? `<div class="notice olive section"><b>${reviewScans.length} scan${reviewScans.length > 1 ? 's are' : ' is'} ready for review.</b> Claude identified items from your photos — <a href="#/kitchen">confirm them in the kitchen</a> before they're saved.</div>` : ''}
  ${pendingScans.length ? `<div class="notice section"><b>${pendingScans.length} photo scan${pendingScans.length > 1 ? 's' : ''} waiting for Claude Code.</b> In your terminal, run <span class="code">claude</span> in this folder and type <span class="code">/scan-photos</span>.</div>` : ''}

  <div class="grid dash">
    <div>
      <section class="section">
        <div class="section-head"><h2><span class="idx">01</span>Today's menu</h2><a class="link small" href="#/plan">Edit week</a></div>
        <div class="today-menu">
          ${MEALS.map((m) => {
    const s = todayDay?.meals[m];
    const r = s?.recipeId ? recipeById(s.recipeId) : null;
    return `<div class="meal">
              <span class="label">${m}</span>
              <div>${s ? `<div class="t">${r ? `<a href="#/recipe/${esc(r.id)}" style="text-decoration:none">${esc(slotTitle(s))}</a>` : esc(slotTitle(s))}</div>
                <div class="small muted">${s.mode === 'leftovers' ? 'Leftovers · ' : ''}${s.packed ? 'Office lunch · ' : ''}${r ? `${fmtMin(totalMin(r))} · ${r.nutrition?.kcal} kcal` : s.mode === 'eat-out' ? `~${s.kcal} kcal estimate` : ''}${s.cooked ? ' · <span class="tag olive">done</span>' : ''}</div>`
    : '<div class="muted italic">Nothing planned</div>'}</div>
              <div>${r && !s.cooked ? (s.mode === 'leftovers'
    ? `<button class="btn small" data-eat="${m}">Eaten</button>`
    : `<a class="btn small primary" href="#/cook/${esc(r.id)}?servings=${s.servings}&date=${today}&meal=${m}">Cook</a>`)
    : !s ? `<a class="btn small ghost" href="#/plan?date=${today}&meal=${m}">Plan</a>` : ''}</div>
            </div>`;
  }).join('')}
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2><span class="idx">02</span>Use first</h2><a class="link small" href="#/kitchen">Whole kitchen</a></div>
        ${useFirst.length ? `<ul class="list use-first">${useFirst.slice(0, 8).map((x) => `
          <li><span class="dot ${expiryStatus(x, today)}"></span>
            <div class="grow"><div class="name">${esc(itemName(x))}</div><div class="sub">${esc(x.location)} · ${formatQty(x.quantity, x.unit)}</div></div>
            <span class="small status-${expiryStatus(x, today)}">${esc(expiryLabel(x, today))}</span></li>`).join('')}</ul>
          ${useFirst.length > 8 ? `<p class="small muted" style="margin-top:8px">+ ${useFirst.length - 8} more</p>` : ''}`
    : `<p class="empty">${empty ? 'Nothing tracked yet.' : 'Nothing is close to its date. Lovely.'}</p>`}
      </section>

      <section class="section">
        <div class="section-head"><h2><span class="idx">03</span>${nextMeal === 'breakfast' ? 'For breakfast' : 'Good ideas for tonight'}</h2><a class="link small" href="#/recipes">All recipes</a></div>
        <div class="grid cols-3 keep-2">${top.map((x) => `
          <a class="recipe-card" href="#/recipe/${esc(x.recipe.id)}">${coverHtml(x.recipe, 'sm')}
            <div class="meta"><div class="facts"><span><b>${fmtMin(totalMin(x.recipe))}</b></span><span>${x.recipe.nutrition?.kcal} kcal</span></div>
            <p class="small" style="color:var(--olive-deep);margin:6px 0 0">${esc(x.reasons.slice(0, 2).join(' · '))}</p></div></a>`).join('')}
        </div>
      </section>
    </div>

    <aside>
      <section class="section panel olive">
        <span class="label">From your meal agent</span>
        ${db.agentNotes.length ? db.agentNotes.slice(0, 2).map((n) => `
          <div style="margin-top:12px">
            <h3 style="margin-bottom:6px">${esc(n.title)}</h3>
            <div class="small" style="white-space:pre-wrap;line-height:1.55">${esc(n.body)}</div>
            ${n.recipeIds?.length ? `<div class="chips" style="margin-top:10px">${n.recipeIds.map((id) => recipeById(id) ? `<a class="chip" style="color:var(--ink)" href="#/recipe/${esc(id)}">${esc(recipeById(id).title)}</a>` : '').join('')}</div>` : ''}
            <div class="row" style="margin-top:10px"><span class="small muted">${fmtDate(n.createdAt.slice(0, 10))}</span><span class="spacer"></span><button class="link small" style="color:#e9ebd6" data-dismiss="${esc(n.id)}">Dismiss</button></div>
          </div>`).join('<hr style="border:0;border-top:1px solid rgba(255,255,255,.2);margin:16px 0">')
    : `<h3 style="margin:10px 0 8px">Ask Claude to plan your week</h3>
          <p class="small">The meal-planner agent reads your kitchen, tastes and history, then writes recipes and a plan straight into Pantry.</p>
          <p class="small" style="margin:0">In a terminal in this folder:<br><span class="code" style="background:rgba(255,255,255,.14);color:#fff">claude</span> then <span class="code" style="background:rgba(255,255,255,.14);color:#fff">/plan-week</span></p>`}
      </section>

      <section class="section">
        <div class="grid cols-2" style="gap:18px">
          <div class="stat"><span class="label">In the kitchen</span><div class="num">${db.inventory.length}<small> items</small></div></div>
          <div class="stat"><span class="label">To buy</span><div class="num">${shopping.count}<small> items</small></div></div>
          <div class="stat"><span class="label">Est. shop</span><div class="num">£${Math.round(shopping.total)}<small> / £${db.preferences.weeklyBudget}</small></div></div>
          <div class="stat"><span class="label">Planned / day</span><div class="num">${avgKcal ?? '—'}<small> kcal</small></div><div class="small muted">target ${targets.kcal}</div></div>
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2 style="font-size:22px">The week ahead</h2></div>
        <ul class="list tight">${week.days.map((d) => {
    const s = d.meals.dinner;
    return `<li style="${d.date < today ? 'opacity:.45' : ''}"><span class="label" style="width:38px">${dayName(d.date, 'short')}</span>
            <span class="grow" style="font-family:var(--serif);font-size:15.5px">${s ? esc(slotTitle(s)) : '<span class="muted italic">—</span>'}</span>
            ${s?.mode === 'eat-out' ? '<span class="tag saffron">out</span>' : s?.mode === 'leftovers' ? '<span class="tag olive">leftovers</span>' : s?.servings > 2 ? '<span class="tag">batch</span>' : ''}</li>`;
  }).join('')}</ul>
      </section>
    </aside>
  </div>`;

  el.querySelector('#demo')?.addEventListener('click', () => attempt(async () => { await api('POST', '/api/demo'); await reload(); }, 'Sample kitchen loaded'));
  el.querySelectorAll('[data-dismiss]').forEach((b) => b.addEventListener('click', () => attempt(async () => { await api('DELETE', `/api/agent-notes/${b.dataset.dismiss}`); await reload(); })));
  el.querySelectorAll('[data-eat]').forEach((b) => b.addEventListener('click', async () => {
    const s = todayDay.meals[b.dataset.eat];
    await attempt(() => api('POST', '/api/eat-leftovers', { recipeId: s.recipeId, portions: s.servings, date: today, meal: b.dataset.eat }));
    toast('Marked as eaten — leftovers updated');
    await reload();
  }));
}
