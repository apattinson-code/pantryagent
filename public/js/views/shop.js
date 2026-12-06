// Shopping list — what the plan needs, minus what you have, by supermarket aisle.
import {
  S, esc, api, reload, attempt, weekOf, fmtDate, toast, $, addDays, weekStart,
} from '../core.js';
import { buildShoppingList, packsFor } from '/lib/shopping.mjs';
import { parseQuantityLine } from '/lib/units.mjs';

let range = 'week'; // week | fortnight

function currentList() {
  const { db, today } = S;
  // From today to the end of the week you're planning (on Sundays that's next week)
  const current = weekStart(today);
  const ws = S.week && S.week > current ? S.week : current;
  const starts = [...new Set([current, ws, ...(range === 'fortnight' ? [addDays(ws, 7)] : [])])];
  const weeks = starts.map(weekOf);
  return { list: buildShoppingList({ weeks, recipes: db.recipes, inventory: db.inventory, catalog: S.catalog, fromDate: today, extras: db.shopping.extras, checked: db.shopping.checked }), ws };
}

export function render(el) {
  const { db, today } = S;
  const { list, ws } = currentList();
  const budget = db.preferences.weeklyBudget || 90;
  const budgetFor = range === 'fortnight' ? budget * 2 : budget;
  const fromLabel = fmtDate(today, { weekday: 'long', day: 'numeric', month: 'short' });
  const pct = Math.min(1.2, list.total / budgetFor);
  const checkedCount = list.groups.flatMap((g) => g.items).filter((i) => i.checked).length;
  const until = range === 'fortnight' ? addDays(ws, 13) : addDays(ws, 6);

  el.innerHTML = `
  <header class="page-head split">
    <div><span class="kicker">Shopping</span><h1>The list</h1>
      <p class="dek">Everything your plan needs from ${fmtDate(today, { weekday: 'long', day: 'numeric', month: 'short' })} to ${fmtDate(until, { weekday: 'long', day: 'numeric', month: 'short' })}, minus what's already in the kitchen.</p></div>
    <div class="budget"><div><span class="label">Estimated</span><div class="big">£${list.total.toFixed(2)}</div><div class="small muted">of £${budgetFor} budget</div>
      <div class="meter ${pct > 1 ? 'over' : ''}" style="width:180px;margin-top:8px"><i style="width:${Math.min(100, pct * 100)}%"></i></div></div></div>
  </header>

  <div class="row no-print" style="margin-bottom:22px">
    <div class="seg"><button data-range="week" class="${range === 'week' ? 'on' : ''}">This week</button><button data-range="fortnight" class="${range === 'fortnight' ? 'on' : ''}">+ next week</button></div>
    <span class="spacer"></span>
    <button class="btn small" id="copy">Copy as text</button>
    <button class="btn small" id="print">Print</button>
    <button class="btn small primary" id="putaway" ${checkedCount ? '' : 'disabled'}>Put away ${checkedCount || ''} bought</button>
  </div>

  <form class="row no-print" id="extra" style="margin-bottom:26px">
    <input type="text" name="t" placeholder="Add anything else — e.g. 2 lemons, washing-up liquid, coffee" style="flex:1;min-width:220px">
    <button class="btn" type="submit">Add</button>
  </form>

  ${list.count ? `<div class="shop-cols">${list.groups.map((g) => `
    <div class="shop-group"><h3>${esc(g.category)} <span class="small muted" style="font-family:var(--sans)">${g.items.length}</span></h3>
      ${g.items.map((i) => `
      <label class="shop-item ${i.checked ? 'done' : ''}">
        <input type="checkbox" data-key="${esc(i.key)}" ${i.checked ? 'checked' : ''}>
        <span class="n">${esc(i.name)}</span>
        <span class="q">${esc(i.need)}</span>
        <span class="for">${i.pack ? `${esc(i.pack)} · ~£${i.cost.toFixed(2)}` : ''}${i.recipes?.length ? ` · for ${esc(i.recipes.slice(0, 2).join(', '))}${i.recipes.length > 2 ? ` +${i.recipes.length - 2}` : ''}` : ''}${i.haveGrams ? ' · topping up what you have' : ''}
          ${i.extra ? `<button type="button" class="link muted" data-rm="${esc(i.extraKey)}">remove</button>` : ''}</span>
      </label>`).join('')}
    </div>`).join('')}</div>`
    : `<p class="empty">${Object.keys(db.plans).length ? 'Nothing to buy — the kitchen covers everything planned. 🎉' : 'Plan some meals and the list writes itself.'}</p>`}

  ${list.staples.length ? `<section class="section" style="margin-top:20px"><div class="section-head"><h2 style="font-size:22px">Check you have</h2><span class="small muted">Store-cupboard staples used this week</span></div>
    <div class="chips">${list.staples.map((s) => `<span class="chip ${s.note === 'running low' ? 'neg on' : ''}">${esc(s.name)}${s.note === 'running low' ? ' · low' : ''}</span>`).join('')}</div></section>` : ''}

  <p class="small muted" style="margin-top:30px">Prices are rough London supermarket estimates for budgeting, not live prices. <span class="integration">Integration</span> Sending this list to Ocado/Tesco/Sainsbury's online would need a supermarket integration — not built; “Copy as text” works anywhere.</p>`;

  el.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => { range = b.dataset.range; render(el); }));
  el.querySelectorAll('[data-key]').forEach((c) => c.addEventListener('change', async () => {
    const checked = { ...db.shopping.checked };
    if (c.checked) checked[c.dataset.key] = true; else delete checked[c.dataset.key];
    db.shopping.checked = checked; render(el); // optimistic
    await api('PUT', '/api/shopping', { checked });
  }));
  el.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', async (e) => {
    e.preventDefault();
    await attempt(() => api('PUT', '/api/shopping', { extras: db.shopping.extras.filter((x) => (x.key || x.name) !== b.dataset.rm) }));
    await reload();
  }));
  $('#extra', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const t = e.target.t.value.trim(); if (!t) return;
    const { qty, unit, name } = parseQuantityLine(t);
    const m = S.catalog.match(name || t);
    const ing = m.confidence >= 0.8 ? m.ingredient : null;
    const extra = { key: Math.random().toString(36).slice(2, 8), name: ing ? ing.name : (name || t), id: ing?.id || null, qty: qty ?? null, unit: unit || ing?.base || null, category: ing?.category || 'Other' };
    await attempt(() => api('PUT', '/api/shopping', { extras: [...db.shopping.extras, extra] }));
    await reload();
  });
  $('#print', el).addEventListener('click', () => window.print());
  $('#copy', el).addEventListener('click', async () => {
    const text = list.groups.map((g) => `${g.category.toUpperCase()}\n${g.items.map((i) => `- ${i.name}${i.need ? ` (${i.need})` : ''}`).join('\n')}`).join('\n\n');
    try { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); } catch { toast('Copy failed — select and copy manually'); }
  });
  $('#putaway', el).addEventListener('click', async () => {
    const bought = list.groups.flatMap((g) => g.items).filter((i) => i.checked);
    const items = bought.map((i) => {
      const ing = i.id ? S.catalog.get(i.id) : null;
      if (!ing) return { name: i.name, quantity: 1, unit: 'piece', location: 'cupboard' };
      // you bought whole packs, so that's what goes in the cupboard
      const { packs } = packsFor(ing, i.needGrams || 0);
      if (ing.pack?.unit === 'count') return { ingredientId: ing.id, quantity: packs * ing.pack.size, unit: ing.base };
      if (ing.pack?.size) return { ingredientId: ing.id, quantity: packs * ing.pack.size, unit: ing.pack.unit };
      return { ingredientId: ing.id, quantity: 1, unit: ing.base };
    });
    const { added } = await attempt(() => api('POST', '/api/shopping/purchase', { items, keys: bought.map((i) => i.key) }));
    toast(`${added} item${added === 1 ? '' : 's'} put away with typical use-by dates — adjust in the kitchen if needed`);
    await reload();
  });
}
