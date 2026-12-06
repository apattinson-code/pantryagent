// The Kitchen — inventory across fridge, freezer and cupboards, plus photo & receipt intake.
import {
  S, esc, api, reload, attempt, itemName, formatQty, fmtDate, openSheet, icon, toast, $,
} from '../core.js';
import {
  expiryStatus, expiryLabel, daysLeft, defaultExpiry, LOCATIONS,
} from '/lib/inventory.mjs';
import { COUNT_UNITS, normUnit } from '/lib/units.mjs';
import { REVIEW_THRESHOLD } from '/lib/receipt.mjs';

let tab = 'all';
let query = '';

const UNIT_OPTIONS = ['g', 'kg', 'ml', 'l', 'piece', 'tin', 'clove', 'slice', 'pack', 'bunch', 'jar', 'portion'];
const unitOptions = (selected, ing) => {
  const list = [...new Set([ing?.base, ...Object.keys(ing?.units || {}), ...UNIT_OPTIONS, selected].filter(Boolean))];
  return list.map((u) => `<option ${u === selected ? 'selected' : ''}>${esc(u)}</option>`).join('');
};
const ingredientOptions = (selected) => `<option value="">— custom / unknown —</option>${[...S.catalog.all]
  .sort((a, b) => a.name.localeCompare(b.name))
  .map((i) => `<option value="${esc(i.id)}" ${i.id === selected ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}`;

export function render(el) {
  const { db, today } = S;
  const counts = Object.fromEntries(LOCATIONS.map((l) => [l, db.inventory.filter((x) => x.location === l).length]));
  const q = query.trim().toLowerCase();
  const items = db.inventory
    .filter((x) => tab === 'all' || x.location === tab)
    .filter((x) => !q || itemName(x).toLowerCase().includes(q))
    .sort((a, b) => (daysLeft(a, today) ?? 9999) - (daysLeft(b, today) ?? 9999));
  const review = db.scans.filter((s) => s.status === 'review');
  const pending = db.scans.filter((s) => s.status === 'pending');

  el.innerHTML = `
  <header class="page-head split">
    <div><span class="kicker">Inventory</span><h1>The Kitchen</h1>
      <p class="dek">${db.inventory.length} things across fridge, freezer and cupboards — soonest to spoil first.</p></div>
    <div class="row no-print">
      <button class="btn primary" id="add">${icon('plus')} Add item</button>
      <button class="btn" id="photo">Add from photos</button>
      <button class="btn" id="receipt">Paste receipt</button>
    </div>
  </header>

  ${review.map((s) => reviewBlock(s)).join('')}
  ${pending.map((s) => `
    <section class="section notice">
      <div class="row between"><div><b>${s.files.length} photo${s.files.length > 1 ? 's' : ''} waiting to be identified</b> <span class="integration">Needs Claude Code</span><br>
      <span class="small">Open a terminal in the Pantry folder, run <span class="code">claude</span>, then type <span class="code">/scan-photos</span>. Claude will look at the photos and send its findings back here for you to confirm. Nothing is saved until you do.</span></div>
      <div class="row"><div class="thumbs">${s.files.map((f) => `<img src="/${esc(f)}" alt="">`).join('')}</div><button class="btn small ghost" data-dismiss-scan="${esc(s.id)}">Discard</button></div></div>
    </section>`).join('')}

  <div class="row between" style="margin-bottom:6px">
    <div class="loc-tabs" role="tablist">
      ${[['all', 'Everything', db.inventory.length], ...LOCATIONS.map((l) => [l, l[0].toUpperCase() + l.slice(1), counts[l]])].map(([k, label, n]) => `
        <button role="tab" class="${tab === k ? 'on' : ''}" data-tab="${k}">${label}<sup>${n}</sup></button>`).join('')}
    </div>
    <input type="search" id="q" placeholder="Search the kitchen" value="${esc(query)}" style="max-width:240px">
  </div>

  ${items.length ? `<ul class="list">${items.map((x) => itemRow(x, today)).join('')}</ul>`
    : `<p class="empty">${db.inventory.length ? 'Nothing matches.' : 'The shelves are bare. Add something, paste a receipt, or load the sample kitchen from the Today page.'}</p>`}
  `;

  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; render(el); }));
  const qi = $('#q', el);
  qi.addEventListener('input', () => { query = qi.value; const pos = qi.selectionStart; render(el); const n = $('#q', el); n.focus(); n.setSelectionRange(pos, pos); });
  $('#add', el).addEventListener('click', () => itemSheet());
  $('#photo', el).addEventListener('click', photoSheet);
  $('#receipt', el).addEventListener('click', receiptSheet);
  el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => itemSheet(db.inventory.find((x) => x.id === b.dataset.edit))));
  el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => attempt(async () => {
    await api('DELETE', `/api/inventory/${b.dataset.del}`); await reload();
  }, 'Removed')));
  el.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', async () => {
    const it = db.inventory.find((x) => x.id === b.dataset.id);
    const unit = normUnit(it.unit);
    const step = COUNT_UNITS.includes(unit) || unit === 'portion' ? 1 : unit === 'kg' || unit === 'l' ? 0.1 : (it.quantity >= 200 ? 50 : 10);
    const q = Math.max(0, Math.round((it.quantity + Number(b.dataset.step) * step) * 100) / 100);
    if (q === 0) await api('DELETE', `/api/inventory/${it.id}`); else await api('PUT', `/api/inventory/${it.id}`, { quantity: q });
    await reload();
  }));
  el.querySelectorAll('[data-dismiss-scan]').forEach((b) => b.addEventListener('click', () => attempt(async () => { await api('DELETE', `/api/scans/${b.dataset.dismissScan}`); await reload(); })));
  el.querySelectorAll('[data-review]').forEach((block) => wireReview(block, db.scans.find((s) => s.id === block.dataset.review)));
}

function itemRow(x, today) {
  const st = expiryStatus(x, today);
  return `<li class="inv-item">
    <span class="dot ${st}" title="${esc(expiryLabel(x, today))}"></span>
    <div class="grow">
      <div class="name">${esc(itemName(x))}${x.kind === 'leftover' ? ' <span class="tag olive">leftovers</span>' : ''}${!x.ingredientId && x.kind !== 'leftover' ? ' <span class="tag outline" title="Not linked to the ingredient catalogue, so recipes can\'t use it">custom</span>' : ''}</div>
      <div class="sub">${esc(x.location)} · bought ${fmtDate(x.purchased, { day: 'numeric', month: 'short' })} · <span class="status-${st}">${esc(expiryLabel(x, today))}</span>${x.note ? ` · ${esc(x.note)}` : ''}</div>
    </div>
    <button class="icon-btn hide-sm" data-step="-1" data-id="${esc(x.id)}" aria-label="Less">${icon('minus')}</button>
    <span class="qty">${esc(formatQty(x.quantity, x.unit))}</span>
    <button class="icon-btn hide-sm" data-step="1" data-id="${esc(x.id)}" aria-label="More">${icon('plus')}</button>
    <div class="actions">
      <button class="icon-btn" data-edit="${esc(x.id)}" aria-label="Edit">${icon('edit')}</button>
      <button class="icon-btn" data-del="${esc(x.id)}" aria-label="Delete">${icon('trash')}</button>
    </div>
  </li>`;
}

// ── Add / edit one item ─────────────────────────────────────
function itemSheet(existing) {
  const { today } = S;
  const it = existing || { ingredientId: '', quantity: '', unit: 'g', location: 'fridge', purchased: today, expires: '', note: '' };
  const { el, close } = openSheet(`
    <span class="kicker">${existing ? 'Edit item' : 'Add to the kitchen'}</span>
    <h2>${existing ? esc(itemName(existing)) : 'What did you bring home?'}</h2>
    <form id="f" class="stack" style="margin-top:18px">
      <label class="field"><span class="label">Ingredient</span>
        <input type="text" name="search" placeholder="Start typing — e.g. spinach, chicken thighs" autocomplete="off" ${existing ? '' : 'autofocus'} value="${existing ? esc(itemName(existing)) : ''}">
        <div id="sugg" class="chips" style="margin-top:8px"></div>
        <input type="hidden" name="ingredientId" value="${esc(it.ingredientId || '')}">
      </label>
      <div class="grid cols-3 keep-2">
        <label class="field"><span class="label">Quantity</span><input type="number" step="any" min="0" name="quantity" value="${esc(it.quantity)}" required></label>
        <label class="field"><span class="label">Unit</span><select name="unit">${unitOptions(it.unit, S.catalog.get(it.ingredientId))}</select></label>
        <label class="field"><span class="label">Where</span><select name="location">${LOCATIONS.map((l) => `<option ${l === it.location ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
      <div class="grid cols-2">
        <label class="field"><span class="label">Bought</span><input type="date" name="purchased" value="${esc(it.purchased)}"></label>
        <label class="field"><span class="label">Use by <span class="muted" id="auto" style="text-transform:none;letter-spacing:0;font-weight:400"></span></span><input type="date" name="expires" value="${esc(it.expires)}"></label>
      </div>
      <label class="field"><span class="label">Note</span><input type="text" name="note" value="${esc(it.note || '')}" placeholder="opened, half a bag, from the market…"></label>
      <div class="row" style="margin-top:18px">
        <button class="btn primary" type="submit">${existing ? 'Save' : 'Add'}</button>
        ${existing ? '' : '<button class="btn" type="button" id="another">Add &amp; another</button>'}
      </div>
    </form>`);
  const f = $('#f', el);
  let expiresTouched = !!existing;
  f.expires.addEventListener('input', () => { expiresTouched = true; });
  const setIng = (ing) => {
    f.ingredientId.value = ing?.id || '';
    if (ing) {
      f.search.value = ing.name;
      f.unit.innerHTML = unitOptions(existing && existing.ingredientId === ing.id ? existing.unit : ing.base, ing);
      if (!existing) f.location.value = ing.location;
    }
    updateExpiry();
    $('#sugg', el).innerHTML = '';
  };
  const updateExpiry = () => {
    const ing = S.catalog.get(f.ingredientId.value);
    if (!ing) { $('#auto', el).textContent = ''; return; }
    const d = defaultExpiry(ing, f.location.value, f.purchased.value || today);
    $('#auto', el).textContent = `· typical: ${fmtDate(d, { day: 'numeric', month: 'short' })}`;
    if (!expiresTouched) f.expires.value = d;
  };
  f.search.addEventListener('input', () => {
    f.ingredientId.value = '';
    const res = S.catalog.search(f.search.value, 6);
    $('#sugg', el).innerHTML = res.map((i) => `<button type="button" class="chip" data-pick="${esc(i.id)}">${esc(i.name)} <span class="muted small">${esc(i.location)}</span></button>`).join('');
    el.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => setIng(S.catalog.get(b.dataset.pick))));
  });
  f.location.addEventListener('change', updateExpiry);
  f.purchased.addEventListener('change', updateExpiry);
  if (existing) updateExpiry();

  const submit = async (again) => {
    if (!f.quantity.value) { f.quantity.focus(); return; }
    let ingredientId = f.ingredientId.value;
    if (!ingredientId && f.search.value) {
      const m = S.catalog.match(f.search.value);
      if (m.confidence >= 0.85) ingredientId = m.ingredient.id;
    }
    const body = {
      ingredientId: ingredientId || null, name: ingredientId ? undefined : f.search.value || 'Unnamed item',
      quantity: Number(f.quantity.value), unit: f.unit.value, location: f.location.value,
      purchased: f.purchased.value || today, expires: f.expires.value || undefined, note: f.note.value,
    };
    if (existing) {
      if (ingredientId) body.name = S.catalog.get(ingredientId).name;
      await attempt(() => api('PUT', `/api/inventory/${existing.id}`, body), 'Saved');
    } else await attempt(() => api('POST', '/api/inventory', body), `Added ${body.name || S.catalog.get(ingredientId).name}`);
    await reload();
    if (again) { close(); itemSheet(); } else close();
  };
  f.addEventListener('submit', (e) => { e.preventDefault(); submit(false); });
  $('#another', el)?.addEventListener('click', () => submit(true));
}

// ── Photos: stored locally, identified by the Claude Code scanner agent ─────
async function downscale(file, max = 1600) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

function photoSheet() {
  let files = [];
  const { el, close } = openSheet(`
    <span class="kicker">Add from photos</span>
    <h2>Show Claude your shopping</h2>
    <p class="muted" style="margin-top:8px">Snap your groceries on the counter, a receipt, or the inside of a cupboard. Photos stay on this computer in <span class="code">data/uploads</span>.</p>
    <div class="notice" style="margin:14px 0"><span class="integration">Needs Claude Code</span> Identification runs in Claude Code (your existing subscription — no API key or paid service). After uploading, run <span class="code">/scan-photos</span> in Claude Code. You'll confirm every uncertain item here before anything is saved.</div>
    <div class="grid cols-2" style="margin-bottom:14px">
      <label class="field"><span class="label">What's in the photo?</span><select id="kind"><option value="groceries">Groceries / shopping haul</option><option value="receipt">Receipt or order confirmation</option><option value="cupboard">Inside a fridge or cupboard</option></select></label>
      <label class="field"><span class="label">Where will it go?</span><select id="loc"><option value="">Let Claude decide</option>${LOCATIONS.map((l) => `<option>${l}</option>`).join('')}</select></label>
    </div>
    <label class="dropzone" id="dz"><input type="file" id="file" accept="image/*" multiple capture="environment" class="sr">
      <div style="font-family:var(--serif);font-size:19px">Drop photos here, or tap to choose</div><div class="small muted">JPEG, PNG or HEIC from your phone · several at once is fine</div></label>
    <div class="thumbs" id="thumbs" style="margin-top:12px"></div>
    <label class="field" style="margin-top:12px"><span class="label">Anything Claude should know?</span><input type="text" id="note" placeholder="e.g. the chicken is going straight in the freezer"></label>
    <div class="row" style="margin-top:18px"><button class="btn primary" id="go" disabled>Upload for identification</button></div>`);
  const input = $('#file', el); const dz = $('#dz', el);
  const add = async (list) => {
    for (const f of list) if (f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name)) {
      try { files.push(await downscale(f)); } catch { toast(`Couldn't read ${f.name} — try JPEG/PNG`); }
    }
    $('#thumbs', el).innerHTML = files.map((src) => `<img src="${src}" alt="">`).join('');
    $('#go', el).disabled = !files.length;
  };
  input.addEventListener('change', () => add(input.files));
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('drag'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
  dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('drag'); add(e.dataTransfer.files); });
  $('#go', el).addEventListener('click', async () => {
    $('#go', el).disabled = true;
    await attempt(() => api('POST', '/api/scans', { images: files, kind: $('#kind', el).value, location: $('#loc', el).value || null, note: $('#note', el).value }), 'Uploaded — now run /scan-photos in Claude Code');
    close(); await reload();
  });
}

// ── Receipt text: parsed locally, works offline ─────────────
function receiptSheet() {
  const { el, close } = openSheet(`
    <span class="kicker">Paste a receipt</span>
    <h2>From till roll to larder</h2>
    <p class="muted" style="margin-top:8px">Paste the text of an online order confirmation (Ocado, Tesco, Sainsbury's…) or a typed-up receipt. Pantry matches each line to an ingredient, guesses quantities and use-by dates, and asks you about anything uncertain. <span class="integration works">Works offline</span></p>
    <textarea id="t" autofocus style="min-height:220px;margin-top:12px" placeholder="Chopped Tomatoes 400g   0.55
2 x Greek Style Yogurt 500g   3.50
Bananas Loose   0.89
Free Range Eggs 6pk   2.10"></textarea>
    <div class="row" style="margin-top:16px"><button class="btn primary" id="go">Read receipt</button></div>`);
  $('#go', el).addEventListener('click', async () => {
    const { scan } = await attempt(() => api('POST', '/api/scans/receipt', { text: $('#t', el).value }));
    close(); await reload();
    toast(`${scan.items.length} lines read — review below`);
  });
}

// ── Review & confirm (shared by photo scans and receipts) ───
function reviewBlock(scan) {
  const flagged = scan.items.filter((x) => x.needsReview).length;
  return `<section class="section panel" data-review="${esc(scan.id)}">
    <div class="row between" style="align-items:flex-start">
      <div><span class="kicker">${scan.kind === 'receipt-text' ? 'Receipt' : 'Photo scan'} · ${fmtDate(scan.createdAt.slice(0, 10))}${scan.identifiedBy ? ` · identified by ${esc(scan.identifiedBy)}` : ''}</span>
        <h2 style="margin-top:6px">Check before it goes on the shelf</h2>
        ${scan.summary ? `<p class="small" style="margin-top:6px">${esc(scan.summary)}</p>` : ''}
        <p class="small muted" style="margin-top:6px">${scan.items.length} items found. <b class="status-week" data-flag-count>${flagged} need${flagged === 1 ? 's' : ''} your confirmation</b> — tick “confirm” or untick the item.</p></div>
      ${scan.files?.length ? `<div class="thumbs">${scan.files.map((f) => `<a href="/${esc(f)}" target="_blank"><img src="/${esc(f)}" alt=""></a>`).join('')}</div>` : ''}
    </div>
    <div class="review-row hide-sm label" style="border-bottom:1px solid var(--ink)"><span></span><span>Item</span><span>Qty</span><span>Unit</span><span>Where</span><span>Use by</span></div>
    ${scan.items.map((x, i) => `
      <div class="review-row ${x.needsReview ? 'flag' : ''}" data-i="${i}">
        <input type="checkbox" data-f="include" ${x.include ? 'checked' : ''} aria-label="Include">
        <div><select data-f="ingredientId">${ingredientOptions(x.ingredientId)}</select>
          ${!x.ingredientId ? `<input type="text" data-f="name" value="${esc(x.name)}" style="margin-top:4px">` : ''}
          <div class="small muted" style="margin-top:3px">“${esc(x.raw || x.name)}” · ${Math.round(x.confidence * 100)}% sure</div></div>
        <input type="number" step="any" data-f="quantity" value="${esc(x.quantity)}">
        <select data-f="unit">${unitOptions(x.unit, S.catalog.get(x.ingredientId))}</select>
        <select data-f="location">${LOCATIONS.map((l) => `<option ${l === x.location ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <input type="date" data-f="expires" value="${esc(x.expires || '')}">
        ${x.needsReview ? `<div class="why">⚑ ${esc(x.reasons.join(' · ') || 'please check')} &nbsp;<label style="white-space:nowrap"><input type="checkbox" data-f="confirmed" ${x.confirmed ? 'checked' : ''}> confirm</label></div>` : ''}
      </div>`).join('')}
    <div class="row" style="margin-top:16px">
      <button class="btn primary" data-save>Save to kitchen</button>
      <button class="btn ghost" data-discard>Discard scan</button>
      <span class="small muted" data-hint></span>
    </div>
  </section>`;
}

function wireReview(block, scan) {
  const items = scan.items.map((x) => ({ ...x }));
  const unresolved = () => items.filter((x) => x.include && x.needsReview && !x.confirmed);
  const update = () => {
    const n = unresolved().length;
    block.querySelector('[data-save]').disabled = n > 0 || !items.some((x) => x.include);
    block.querySelector('[data-hint]').textContent = n ? `Confirm or untick ${n} flagged item${n > 1 ? 's' : ''} to save.` : `${items.filter((x) => x.include).length} items will be added.`;
    block.querySelector('[data-flag-count]').textContent = n ? `${n} need${n === 1 ? 's' : ''} your confirmation` : 'All checked ✓';
  };
  block.querySelectorAll('.review-row[data-i]').forEach((row) => {
    const x = items[Number(row.dataset.i)];
    row.querySelectorAll('[data-f]').forEach((inp) => inp.addEventListener('change', () => {
      const f = inp.dataset.f;
      if (f === 'include' || f === 'confirmed') x[f] = inp.checked;
      else if (f === 'quantity') x.quantity = Number(inp.value);
      else x[f] = inp.value || null;
      if (f === 'ingredientId') {
        const ing = S.catalog.get(inp.value);
        if (ing) {
          x.name = ing.name; x.unit = ing.base; x.location = ing.location; x.confidence = 1;
          x.expires = defaultExpiry(ing, x.location, S.today);
          row.querySelector('[data-f="unit"]').innerHTML = unitOptions(ing.base, ing);
          row.querySelector('[data-f="location"]').value = ing.location;
          row.querySelector('[data-f="expires"]').value = x.expires;
          x.confirmed = true; // choosing it yourself counts as confirming
          const c = row.querySelector('[data-f="confirmed"]'); if (c) c.checked = true;
          if (!x.include) { x.include = true; row.querySelector('[data-f="include"]').checked = true; }
        }
      }
      if (f !== 'include' && f !== 'confirmed' && x.needsReview && !x.confirmed) {
        x.confirmed = true; const c = row.querySelector('[data-f="confirmed"]'); if (c) c.checked = true;
      }
      update();
    }));
  });
  block.querySelector('[data-save]').addEventListener('click', async () => {
    const { added } = await attempt(() => api('POST', `/api/scans/${scan.id}/confirm`, { items: items.filter((x) => x.include) }));
    toast(`${added} item${added === 1 ? '' : 's'} added to the kitchen`);
    await reload();
  });
  block.querySelector('[data-discard]').addEventListener('click', () => attempt(async () => { await api('DELETE', `/api/scans/${scan.id}`); await reload(); }));
  update();
}

export { REVIEW_THRESHOLD };
