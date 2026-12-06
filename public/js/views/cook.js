// Cooking mode — distraction-free steps, timers, and "I cooked this" → inventory deduction.
import {
  S, esc, api, reload, attempt, recipeById, openSheet, $, toast, formatQty, ingName, starsHtml, icon, fmtMin,
} from '../core.js';
import { stockGrams } from '/lib/inventory.mjs';
import { toGrams } from '/lib/units.mjs';

const timers = []; // { id, label, end, total, done }
let tick = null;

// Find "3 min", "18–20 min", "1 hr 15 min", "30 seconds" in a step
export function findDurations(text) {
  const out = [];
  const re = /(?:(\d+)\s*(?:hr|hour)s?\s*(?:(\d+)\s*min)?)|(?:(\d+)(?:\s*[–-]\s*(\d+))?\s*(?:min|minute)s?)|(?:(\d+)\s*sec(?:ond)?s?)/gi;
  let m;
  while ((m = re.exec(text))) {
    let secs;
    if (m[1]) secs = Number(m[1]) * 3600 + Number(m[2] || 0) * 60;
    else if (m[3]) secs = Number(m[4] || m[3]) * 60;
    else secs = Number(m[5]);
    if (secs > 0) out.push({ label: m[0], secs });
  }
  return out;
}

function fmt(secs) {
  const s = Math.max(0, Math.round(secs));
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.35, 0.7].forEach((t) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.2, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.3);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.3);
    });
  } catch { /* no audio */ }
}

function drawTimers() {
  let box = document.querySelector('.timers');
  if (!timers.length) { box?.remove(); clearInterval(tick); tick = null; return; }
  if (!box) { box = document.createElement('div'); box.className = 'timers'; document.body.appendChild(box); }
  const now = Date.now();
  box.innerHTML = timers.map((t) => {
    const left = (t.end - now) / 1000;
    if (left <= 0 && !t.done) { t.done = true; beep(); if (navigator.vibrate) navigator.vibrate([300, 150, 300]); }
    return `<div class="timer ${t.done ? 'done' : ''}">${icon('timer').replace('<svg', '<svg width="18" height="18" style="stroke:currentColor;fill:none;stroke-width:1.5"')}<span>${esc(t.label)}</span><b>${t.done ? 'Done!' : fmt(left)}</b><button data-stop="${t.id}" aria-label="Stop timer">✕</button></div>`;
  }).join('');
  box.querySelectorAll('[data-stop]').forEach((b) => b.addEventListener('click', () => { timers.splice(timers.findIndex((t) => t.id === b.dataset.stop), 1); drawTimers(); }));
}
function startTimer(label, secs) {
  timers.push({ id: Math.random().toString(36).slice(2), label, end: Date.now() + secs * 1000, total: secs, done: false });
  if (!tick) tick = setInterval(drawTimers, 500);
  drawTimers();
}

export function render(el, [id], query = {}) {
  const r = recipeById(id);
  if (!r) { el.innerHTML = '<div class="page-head"><h2>Recipe not found</h2></div>'; return; }
  const { db, catalog } = S;
  let servings = Number(query.servings) || r.servings;
  let step = 0;
  const ticked = new Set();
  const doneSteps = new Set();
  // keep the screen awake while cooking, where supported
  navigator.wakeLock?.request?.('screen').catch(() => {});

  const draw = () => {
    const f = servings / r.servings;
    const s = r.steps[step];
    const durs = findDurations(s.text);
    el.innerHTML = `<div class="cook">
      <div class="cook-top"><div class="inner">
        <a class="icon-btn" href="#/recipe/${esc(r.id)}" aria-label="Exit cooking mode">${icon('x')}</a>
        <div style="flex:1;min-width:0"><div class="label">Cooking · ${fmtMin(r.prepMin + r.cookMin)}</div><div style="font-family:var(--serif);font-size:19px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.title)}</div></div>
        <div class="row hide-sm"><button class="icon-btn" data-s="-1">−</button><span class="num" style="font-size:20px">${servings}</span><button class="icon-btn" data-s="1">+</button><span class="small muted">servings</span></div>
        <button class="btn primary" id="done">I've cooked this</button>
      </div></div>
      <div class="cook-main">
        <aside>
          <div class="row between only-sm" style="margin-bottom:10px"><span class="label">Servings</span><span class="row"><button class="icon-btn" data-s="-1">−</button><span class="num" style="font-size:20px">${servings}</span><button class="icon-btn" data-s="1">+</button></span></div>
          <span class="label">Mise en place · tick as you go</span>
          <div style="margin-top:8px">${r.ingredients.map((l, i) => {
      const ing = catalog.get(l.id);
      const need = ing ? toGrams(ing, l.qty * f, l.unit) : 0;
      const short = ing && !ing.staple && stockGrams(db.inventory, ing) < need * 0.95;
      return `<label class="check-ing ${ticked.has(i) ? 'done' : ''}"><input type="checkbox" data-tick="${i}" ${ticked.has(i) ? 'checked' : ''}>
              <span><b class="num" style="font-weight:500">${esc(formatQty(l.qty * f, l.unit))}</b> ${esc(ingName(l.id))}${l.note ? ` <span class="muted small">— ${esc(l.note)}</span>` : ''}${short ? ' <span class="tag tomato">not in stock</span>' : ''}</span></label>`;
    }).join('')}</div>
        </aside>
        <section>
          <div class="row between"><span class="kicker">Step ${step + 1} of ${r.steps.length}</span>
            <div class="cook-steps-nav">${r.steps.map((_, i) => `<button class="${i === step ? 'on' : doneSteps.has(i) ? 'done' : ''}" data-go="${i}">${i + 1}</button>`).join('')}</div></div>
          <p class="cook-step">${esc(s.text)}</p>
          ${durs.length ? `<div class="row">${durs.map((d) => `<button class="btn small" data-timer="${d.secs}" data-label="Step ${step + 1}">${icon('timer').replace('<svg', '<svg width="16" height="16" style="stroke:currentColor;fill:none;stroke-width:1.5"')} Start ${esc(d.label)} timer</button>`).join('')}</div>` : ''}
          <div class="row" style="margin-top:34px">
            <button class="btn" id="prev" ${step === 0 ? 'disabled' : ''}>Previous</button>
            ${step < r.steps.length - 1 ? '<button class="btn primary" id="next">Next step</button>' : '<button class="btn primary" id="finish">Finish &amp; update kitchen</button>'}
          </div>
          ${step === r.steps.length - 1 && r.servings > 2 ? `<p class="small muted" style="margin-top:16px">Batch cook? You'll be able to store leftover portions in the fridge or freezer.</p>` : ''}
        </section>
      </div></div>`;

    el.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => { servings = Math.max(1, servings + Number(b.dataset.s)); draw(); }));
    el.querySelectorAll('[data-tick]').forEach((c) => c.addEventListener('change', () => { const i = Number(c.dataset.tick); if (c.checked) ticked.add(i); else ticked.delete(i); draw(); }));
    el.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { step = Number(b.dataset.go); draw(); }));
    el.querySelectorAll('[data-timer]').forEach((b) => b.addEventListener('click', () => startTimer(`${b.dataset.label}`, Number(b.dataset.timer))));
    $('#prev', el)?.addEventListener('click', () => { step -= 1; draw(); });
    $('#next', el)?.addEventListener('click', () => { doneSteps.add(step); step += 1; draw(); });
    $('#finish', el)?.addEventListener('click', () => finishSheet(r, servings, query));
    $('#done', el).addEventListener('click', () => finishSheet(r, servings, query));
  };
  draw();
}

function finishSheet(r, servings, query) {
  const household = S.db.preferences.household?.length || 2;
  const defaultLeft = Math.max(0, servings - household);
  const { el, close } = openSheet(`
    <span class="kicker">Well done</span><h2>${esc(r.title)}</h2>
    <p class="muted" style="margin-top:8px">Pantry will take what you used out of the kitchen — oldest items first — and log the meal so it can learn what you like.</p>
    <div class="grid cols-2" style="margin-top:16px">
      <label class="field"><span class="label">Servings cooked</span><input type="number" id="sv" min="1" value="${servings}"></label>
      <label class="field"><span class="label">Leftover portions to keep</span><input type="number" id="lo" min="0" value="${defaultLeft}"></label>
    </div>
    <div class="row" style="margin-top:10px" id="locrow"><span class="label">Store leftovers in the</span>
      <div class="seg"><button class="on" data-loc="fridge">Fridge</button><button data-loc="freezer">Freezer</button></div></div>
    <div class="row" style="margin-top:22px"><button class="btn primary" id="go">Update my kitchen</button></div>
    <div id="after"></div>`);
  let loc = 'fridge';
  el.querySelectorAll('[data-loc]').forEach((b) => b.addEventListener('click', () => { loc = b.dataset.loc; el.querySelectorAll('[data-loc]').forEach((x) => x.classList.toggle('on', x === b)); }));
  $('#go', el).addEventListener('click', async () => {
    $('#go', el).disabled = true;
    const res = await attempt(() => api('POST', '/api/cook', {
      recipeId: r.id, servings: Number($('#sv', el).value) || servings, date: query.date || S.today, meal: query.meal || (r.meals.includes('dinner') ? 'dinner' : r.meals[0]),
      leftoverPortions: Number($('#lo', el).value) || 0, leftoverLocation: loc,
    }));
    $('#after', el).innerHTML = `
      <hr class="rule">
      <span class="label">Taken from the kitchen</span>
      <p class="small" style="margin-top:6px">${res.used.length ? res.used.map((u) => `${esc(u.name)} <span class="muted">(${u.grams} g)</span>`).join(', ') : 'Nothing tracked was used.'}</p>
      ${res.short.length ? `<p class="small status-week">Not in your inventory (so nothing deducted): ${res.short.map((u) => esc(u.name)).join(', ')}.</p>` : ''}
      ${res.leftoverItem ? `<p class="small">${res.leftoverItem.quantity} portion${res.leftoverItem.quantity > 1 ? 's' : ''} of leftovers added to the ${esc(res.leftoverItem.location)}.</p>` : ''}
      <hr class="rule">
      <span class="label">How was it?</span>
      <div class="row" style="margin-top:8px">${starsHtml(0, { name: res.entry.id })}</div>
      <input type="text" id="cm" placeholder="Notes for next time — more chilli, less rice…" style="margin-top:10px">
      <div class="row" style="margin-top:14px"><button class="btn primary" id="rate">Save &amp; close</button><button class="btn ghost" id="skip">Skip</button></div>`;
    let rating = null;
    el.querySelectorAll('[data-star]').forEach((b) => b.addEventListener('click', () => {
      rating = Number(b.dataset.star);
      el.querySelectorAll('[data-star]').forEach((x) => x.classList.toggle('on', Number(x.dataset.star) <= rating));
    }));
    const finish = async (save) => {
      if (save && (rating || $('#cm', el).value)) await api('PUT', `/api/history/${res.entry.id}`, { rating, comment: $('#cm', el).value });
      close(); toast(rating ? 'Saved — Pantry will remember that' : 'Kitchen updated');
      location.hash = '#/'; await reload();
    };
    $('#rate', el).addEventListener('click', () => finish(true));
    $('#skip', el).addEventListener('click', () => finish(false));
  });
}
