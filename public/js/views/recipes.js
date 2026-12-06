// Recipes — library, detail page and editor.
import {
  S, esc, api, reload, attempt, recipeById, coverHtml, totalMin, fmtMin, avgRating, starsHtml, openSheet, $, toast, fmtDate,
  formatQty, ingName, weekOf, weekStart, addDays, dayName, targetsFor,
} from '../core.js';
import { rankRecipes, buildContext } from '/lib/recommend.mjs';
import { NUTRIENTS, MEAL_SHARE } from '/lib/nutrition.mjs';
import { stockGrams } from '/lib/inventory.mjs';
import { toGrams } from '/lib/units.mjs';
import { normaliseIngredientLine } from '/lib/validate.mjs';
import { MEALS } from '/lib/plan.mjs';

const F = { q: '', meal: '', cuisine: '', tag: '', sort: 'best' };

export function renderList(el, _p, query = {}) {
  const { db, today, catalog } = S;
  if (query.ingredient) F.q = ingName(query.ingredient);
  const ctx = buildContext({ inventory: db.inventory, catalog, prefs: db.preferences, history: db.history, recipes: db.recipes, today });
  const scored = new Map(rankRecipes(db.recipes, ctx, 999).map((x) => [x.recipe.id, x]));
  const cuisines = [...new Set(db.recipes.map((r) => r.cuisine))].sort();
  const q = F.q.toLowerCase();
  let list = db.recipes.filter((r) => (!F.meal || r.meals.includes(F.meal)) && (!F.cuisine || r.cuisine === F.cuisine)
    && (!F.tag || (F.tag === 'quick' ? totalMin(r) <= 30 : F.tag === 'claude' ? r.source === 'agent' : F.tag === 'favourite' ? (db.preferences.favouriteRecipes || []).includes(r.id) : (r.tags || []).includes(F.tag)))
    && (!q || r.title.toLowerCase().includes(q) || r.cuisine.toLowerCase().includes(q) || r.ingredients.some((l) => ingName(l.id).toLowerCase().includes(q))));
  list = F.sort === 'az' ? list.sort((a, b) => a.title.localeCompare(b.title))
    : F.sort === 'kcal' ? list.sort((a, b) => (a.nutrition?.kcal || 0) - (b.nutrition?.kcal || 0))
      : F.sort === 'protein' ? list.sort((a, b) => (b.nutrition?.protein || 0) - (a.nutrition?.protein || 0))
        : list.sort((a, b) => (scored.get(b.id)?.score ?? -99) - (scored.get(a.id)?.score ?? -99));

  el.innerHTML = `
  <header class="page-head split">
    <div><span class="kicker">The library</span><h1>Recipes</h1>
      <p class="dek">${db.recipes.length} dishes. Sorted by what makes most sense to cook right now — using what you have, what you love, and what's about to turn.</p></div>
    <div class="row"><button class="btn primary" id="new">New recipe</button></div>
  </header>
  <div class="row" style="margin-bottom:12px">
    <input type="search" id="q" placeholder="Search dishes or ingredients" value="${esc(F.q)}" style="flex:1;min-width:200px">
    <select id="meal" style="width:auto"><option value="">Any meal</option>${MEALS.map((m) => `<option ${F.meal === m ? 'selected' : ''}>${m}</option>`).join('')}</select>
    <select id="cuisine" style="width:auto"><option value="">All cuisines</option>${cuisines.map((c) => `<option ${F.cuisine === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <select id="sort" style="width:auto">${[['best', 'Best for now'], ['az', 'A–Z'], ['kcal', 'Lightest'], ['protein', 'Most protein']].map(([k, l]) => `<option value="${k}" ${F.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
  </div>
  <div class="chips" style="margin-bottom:26px">${[['', 'All'], ['quick', '≤ 30 min'], ['batch', 'Batch'], ['packable', 'Office lunch'], ['freezer', 'Freezes'], ['vegetarian', 'Vegetarian'], ['one-pan', 'One pan'], ['favourite', 'Favourites'], ['claude', 'From Claude']]
    .map(([k, l]) => `<button class="chip ${F.tag === k ? 'on' : ''}" data-tag="${k}">${l}</button>`).join('')}</div>
  ${list.length ? `<div class="grid cols-4">${list.map((r) => {
    const s = scored.get(r.id); const avg = avgRating(r.id);
    return `<a class="recipe-card" href="#/recipe/${esc(r.id)}">${coverHtml(r)}
      <div class="meta"><span class="label">${esc(r.meals.join(' · '))}</span><h3>${esc(r.title)}</h3>
        <div class="facts"><span><b>${fmtMin(totalMin(r))}</b></span><span>${r.nutrition?.kcal} kcal</span><span>${r.nutrition?.protein} g protein</span>${avg ? `<span>★ ${avg.toFixed(1)}</span>` : ''}</div>
        ${s?.reasons?.length && F.sort === 'best' ? `<p class="small" style="color:var(--olive-deep);margin:6px 0 0">${esc(s.reasons[0])}</p>` : ''}
        ${!s ? '<p class="small muted" style="margin:6px 0 0">Hidden: contains something you dislike</p>' : ''}
      </div></a>`;
  }).join('')}</div>` : '<p class="empty">No recipes match.</p>'}`;

  const qi = $('#q', el);
  qi.addEventListener('input', () => { F.q = qi.value; const p = qi.selectionStart; renderList(el); const n = $('#q', el); n.focus(); n.setSelectionRange(p, p); });
  for (const k of ['meal', 'cuisine', 'sort']) $(`#${k}`, el).addEventListener('change', (e) => { F[k] = e.target.value; renderList(el); });
  el.querySelectorAll('[data-tag]').forEach((b) => b.addEventListener('click', () => { F.tag = b.dataset.tag; renderList(el); }));
  $('#new', el).addEventListener('click', () => editorSheet());
}

export function renderDetail(el, [id], query = {}) {
  const { db, today, catalog } = S;
  const r = recipeById(id);
  if (!r) { el.innerHTML = '<div class="page-head"><h2>Recipe not found</h2><a class="link" href="#/recipes">Back to recipes</a></div>'; return; }
  let servings = Number(query.servings) || r.servings;
  const prefs = db.preferences;
  const fav = (prefs.favouriteRecipes || []).includes(r.id);
  const hidden = (prefs.avoidRecipes || []).includes(r.id);
  const cooks = db.history.filter((h) => h.recipeId === r.id).sort((a, b) => b.date.localeCompare(a.date));
  const avg = avgRating(r.id);
  const t = targetsFor(0);

  const draw = () => {
    const f = servings / r.servings;
    el.innerHTML = `
    <section class="recipe-hero">
      <div>
        <span class="kicker">${esc(r.cuisine)} · ${esc(r.effort)} · ${esc(r.meals.join(' / '))}</span>
        <h1 style="margin-top:14px;font-size:clamp(34px,5.4vw,60px)">${esc(r.title)}</h1>
        ${r.blurb ? `<p class="dek" style="margin-top:14px">${esc(r.blurb)}</p>` : ''}
        ${r.why ? `<p class="small" style="margin-top:12px;color:var(--olive-deep)"><b>Why Claude suggested it:</b> ${esc(r.why)}</p>` : ''}
        <div class="macro-grid" style="margin-top:22px">
          <div><span class="label">Prep</span><div class="num">${r.prepMin}<small class="small muted"> min</small></div></div>
          <div><span class="label">Cook</span><div class="num">${r.cookMin}<small class="small muted"> min</small></div></div>
          <div><span class="label">Serves</span><div class="num">${r.servings}</div></div>
          <div><span class="label">Per serving</span><div class="num">${r.nutrition?.kcal}<small class="small muted"> kcal</small></div></div>
        </div>
        <div class="row" style="margin-top:20px">
          <a class="btn primary" href="#/cook/${esc(r.id)}?servings=${servings}">Start cooking</a>
          <button class="btn" id="plan">Add to week</button>
          <button class="btn ghost small" id="fav">${fav ? '♥ Favourite' : '♡ Favourite'}</button>
          <button class="btn ghost small" id="edit">Edit</button>
          <button class="btn ghost small" id="hide">${hidden ? 'Unhide' : 'Hide from suggestions'}</button>
        </div>
        <div class="row small muted" style="margin-top:12px">${avg ? `${starsHtml(avg, { readonly: true, small: true })} ${avg.toFixed(1)} from ${cooks.filter((c) => c.rating).length} rating${cooks.filter((c) => c.rating).length > 1 ? 's' : ''} · ` : ''}${cooks.length ? `cooked ${cooks.length}× · last ${fmtDate(cooks[0].date)}` : 'Not cooked yet'}${(r.tags || []).map((x) => ` <span class="tag">${esc(x)}</span>`).join('')}</div>
      </div>
      ${coverHtml(r)}
    </section>

    <div class="recipe-body">
      <div>
        <div class="row between"><h2 style="font-size:26px">Ingredients</h2>
          <div class="row"><button class="icon-btn" data-s="-1" aria-label="Fewer">−</button><span class="num" style="font-size:20px">${servings}</span><button class="icon-btn" data-s="1" aria-label="More">+</button><span class="small muted">servings</span></div></div>
        <ul class="list ingredients" style="margin-top:14px">${r.ingredients.map((l) => {
      const ing = catalog.get(l.id);
      const need = ing ? toGrams(ing, l.qty * f, l.unit) : null;
      const have = ing ? stockGrams(db.inventory, ing) : 0;
      const status = !ing ? '' : ing.staple ? '<span class="have muted">staple</span>' : have >= (need || 0) * 0.95 ? '<span class="have" style="color:var(--olive)">✓ have</span>' : have > 0 ? '<span class="have status-week">some</span>' : '<span class="have status-soon">need</span>';
      return `<li><span class="q">${esc(formatQty(l.qty * f, l.unit))}</span><span>${esc(ing?.name || l.id)}${l.note ? ` <span class="note">— ${esc(l.note)}</span>` : ''}</span>${status}</li>`;
    }).join('')}</ul>

        <h3 style="margin-top:34px">Nutrition <span class="small muted" style="font-family:var(--sans)">per serving, estimated</span></h3>
        <div style="margin-top:10px">${NUTRIENTS.map((n) => {
      const v = r.nutrition?.[n.key] ?? 0;
      const meal = r.meals.includes('dinner') ? 'dinner' : r.meals[0];
      const target = (t[n.key] || 0) * (MEAL_SHARE[meal] || 0.33);
      const pct = target ? v / target : 0;
      const limit = ['sugar', 'salt', 'fat'].includes(n.key);
      return `<div class="nut-row"><span>${n.label}</span><div class="meter ${limit && pct > 1.1 ? 'over' : !limit && n.key !== 'kcal' && pct < 0.6 ? 'under' : ''}"><i style="width:${Math.min(100, pct * 100)}%"></i></div><span class="v">${v} ${n.unit} <span class="muted small">/ ${Math.round(target)}</span></span></div>`;
    }).join('')}</div>
        <p class="small muted">Bars compare one serving with a typical ${r.meals.includes('dinner') ? 'dinner' : r.meals[0]} share of your daily targets.${r.nutritionUnknown?.length ? ` Not counted: ${esc(r.nutritionUnknown.join(', '))}.` : ''}</p>
      </div>
      <div>
        <h2 style="font-size:26px">Method</h2>
        <ol class="steps" style="margin-top:8px">${r.steps.map((s) => `<li><span>${esc(s.text)}</span></li>`).join('')}</ol>
        ${cooks.length ? `<h3 style="margin-top:34px">Your notes</h3><ul class="list" style="margin-top:10px">${cooks.map((c) => `
          <li><span class="label" style="width:90px">${fmtDate(c.date)}</span><span class="grow small">${esc(c.comment || '')}</span>${starsHtml(c.rating, { name: c.id, small: true })}</li>`).join('')}</ul>` : ''}
        ${r.source !== 'seed' ? `<p style="margin-top:28px"><button class="link muted small" id="del">Delete this recipe</button></p>` : ''}
      </div>
    </div>`;

    el.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => { servings = Math.max(1, servings + Number(b.dataset.s)); draw(); }));
    $('#fav', el).addEventListener('click', () => togglePref('favouriteRecipes', r.id));
    $('#hide', el).addEventListener('click', () => togglePref('avoidRecipes', r.id));
    $('#edit', el).addEventListener('click', () => editorSheet(r));
    $('#plan', el).addEventListener('click', () => addToWeekSheet(r, servings));
    $('#del', el)?.addEventListener('click', async () => {
      if (!confirm(`Delete “${r.title}”?`)) return;
      await attempt(() => api('DELETE', `/api/recipes/${r.id}`), 'Deleted'); location.hash = '#/recipes'; await reload();
    });
    el.querySelectorAll('[data-stars]').forEach((s) => s.querySelectorAll('[data-star]').forEach((b) => b.addEventListener('click', async () => {
      await attempt(() => api('PUT', `/api/history/${s.dataset.stars}`, { rating: Number(b.dataset.star) }), 'Rating saved — Pantry will learn from it');
      await reload();
    })));
  };
  draw();
}

async function togglePref(key, id) {
  const list = new Set(S.db.preferences[key] || []);
  if (list.has(id)) list.delete(id); else list.add(id);
  await attempt(() => api('PUT', '/api/preferences', { [key]: [...list] }));
  await reload();
}

function addToWeekSheet(r, servings) {
  const { today } = S;
  const starts = [weekStart(today), addDays(weekStart(today), 7)];
  const meal = r.meals.includes('dinner') ? 'dinner' : r.meals[0];
  const { el, close } = openSheet(`
    <span class="kicker">Add to the week</span><h2>${esc(r.title)}</h2>
    <div class="grid cols-3 keep-2" style="margin-top:16px">
      <label class="field"><span class="label">Day</span><select id="d">${starts.flatMap((ws) => weekOf(ws).days).filter((d) => d.date >= today).map((d) => `<option value="${d.date}">${dayName(d.date)} ${fmtDate(d.date, { day: 'numeric', month: 'short' })}</option>`).join('')}</select></label>
      <label class="field"><span class="label">Meal</span><select id="m">${MEALS.map((m) => `<option ${m === meal ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
      <label class="field"><span class="label">Servings</span><input type="number" id="s" min="1" value="${servings}"></label>
    </div>
    <p class="small muted" id="warn" style="margin-top:10px"></p>
    <div class="row" style="margin-top:16px"><button class="btn primary" id="go">Add</button></div>`);
  const check = () => {
    const d = $('#d', el).value; const m = $('#m', el).value;
    const s = weekOf(weekStart(d)).days.find((x) => x.date === d)?.meals[m];
    $('#warn', el).textContent = s ? `This replaces “${s.recipeId ? recipeById(s.recipeId)?.title : s.mode}”.` : '';
  };
  $('#d', el).addEventListener('change', check); $('#m', el).addEventListener('change', check); check();
  $('#go', el).addEventListener('click', async () => {
    const d = $('#d', el).value; const ws = weekStart(d);
    const w = structuredClone(weekOf(ws));
    w.days.find((x) => x.date === d).meals[$('#m', el).value] = { mode: 'cook', recipeId: r.id, servings: Number($('#s', el).value) || 2 };
    await attempt(() => api('PUT', `/api/plans/${ws}`, w), 'Added to the week');
    close(); await reload();
  });
}

// ── Editor ──────────────────────────────────────────────────
export function editorSheet(existing) {
  const r = existing || { title: '', blurb: '', cuisine: '', meals: ['dinner'], servings: 2, prepMin: 10, cookMin: 20, effort: 'easy', tags: [], ingredients: [], steps: [] };
  const lines = r.ingredients.map((l) => `${formatQty(l.qty, l.unit)} ${ingName(l.id).toLowerCase()}${l.note ? `, ${l.note}` : ''}`).join('\n');
  const { el, close } = openSheet(`
    <span class="kicker">${existing ? 'Edit recipe' : 'New recipe'}</span><h2>${existing ? esc(r.title) : 'Write it down'}</h2>
    <form id="f" class="stack" style="margin-top:16px">
      <label class="field"><span class="label">Title</span><input type="text" name="title" value="${esc(r.title)}" required autofocus></label>
      <label class="field"><span class="label">One-line description</span><input type="text" name="blurb" value="${esc(r.blurb || '')}" placeholder="What makes it good"></label>
      <div class="grid cols-4">
        <label class="field"><span class="label">Cuisine</span><input type="text" name="cuisine" value="${esc(r.cuisine)}" placeholder="Italian"></label>
        <label class="field"><span class="label">Serves</span><input type="number" name="servings" min="1" value="${r.servings}"></label>
        <label class="field"><span class="label">Prep min</span><input type="number" name="prepMin" min="0" value="${r.prepMin}"></label>
        <label class="field"><span class="label">Cook min</span><input type="number" name="cookMin" min="0" value="${r.cookMin}"></label>
      </div>
      <div class="row"><span class="label">Meals</span>${MEALS.map((m) => `<label class="chip"><input type="checkbox" name="meal" value="${m}" ${r.meals.includes(m) ? 'checked' : ''}> ${m}</label>`).join('')}
        <span class="label" style="margin-left:12px">Effort</span><select name="effort" style="width:auto">${['easy', 'medium', 'involved'].map((x) => `<option ${x === r.effort ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div class="row"><span class="label">Tags</span>${['batch', 'packable', 'freezer', 'vegetarian', 'one-pan', 'weekend'].map((t) => `<label class="chip"><input type="checkbox" name="tag" value="${t}" ${(r.tags || []).includes(t) ? 'checked' : ''}> ${t}</label>`).join('')}</div>
      <div class="grid cols-2">
        <label class="field"><span class="label">Ingredients — one per line</span><textarea name="ing" style="min-height:220px" placeholder="400 g chicken thighs, diced\n1 tin chickpeas\n2 tbsp harissa\n1 lemon">${esc(lines)}</textarea></label>
        <div><span class="label">Pantry reads it as</span><ul class="list tight small" id="parsed" style="margin-top:6px"></ul></div>
      </div>
      <label class="field"><span class="label">Method — one step per line</span><textarea name="steps" style="min-height:180px">${esc(r.steps.map((s) => s.text).join('\n'))}</textarea></label>
      <p class="small muted" id="err" style="color:var(--tomato)"></p>
      <div class="row"><button class="btn primary" type="submit">${existing ? 'Save changes' : 'Save recipe'}</button></div>
    </form>`, { wide: true });
  const f = $('#f', el);
  const parse = () => {
    const out = []; let ok = true;
    for (const line of f.ing.value.split('\n').map((s) => s.trim()).filter(Boolean)) {
      try { const l = normaliseIngredientLine(line, S.catalog); out.push(`<li><span class="grow">${esc(formatQty(l.qty, l.unit))} <b>${esc(ingName(l.id))}</b>${l.note ? ` <span class="muted">${esc(l.note)}</span>` : ''}</span><span style="color:var(--olive)">✓</span></li>`); } catch (e) { ok = false; out.push(`<li class="status-soon">${esc(e.message)}</li>`); }
    }
    $('#parsed', el).innerHTML = out.join('') || '<li class="muted">—</li>';
    return ok;
  };
  f.ing.addEventListener('input', parse); parse();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!parse()) { $('#err', el).textContent = 'Fix the highlighted ingredient lines (use names from the catalogue, e.g. "chicken thigh", "chopped tomatoes").'; return; }
    const body = {
      title: f.title.value, blurb: f.blurb.value, cuisine: f.cuisine.value || 'Modern', servings: Number(f.servings.value), prepMin: Number(f.prepMin.value), cookMin: Number(f.cookMin.value),
      meals: [...f.querySelectorAll('[name=meal]:checked')].map((x) => x.value), effort: f.effort.value, tags: [...f.querySelectorAll('[name=tag]:checked')].map((x) => x.value),
      ingredients: f.ing.value.split('\n').map((s) => s.trim()).filter(Boolean), steps: f.steps.value.split('\n').map((s) => s.trim()).filter(Boolean),
    };
    try {
      const { recipe } = existing ? await api('PUT', `/api/recipes/${existing.id}`, { ...body, source: existing.source }) : await api('POST', '/api/recipes', body);
      close(); toast('Recipe saved'); location.hash = `#/recipe/${recipe.id}`; await reload();
    } catch (err) { $('#err', el).textContent = err.message; }
  });
}
