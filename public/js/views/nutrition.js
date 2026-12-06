// Nutrition — planned intake per person against configurable targets.
import {
  S, esc, weekOf, fmtDate, dayName, dayIntake, targetsFor, $, icon, addDays, weekStart, recipeById, slotTitle,
} from '../core.js';
import { NUTRIENTS, progress } from '/lib/nutrition.mjs';
import { MEALS } from '/lib/plan.mjs';

let member = 0;

export function render(el) {
  const { db, today } = S;
  const ws = S.week || weekStart(today);
  const week = weekOf(ws);
  const t = targetsFor(member);
  const days = week.days.map((d) => ({ d, n: dayIntake(d) }));
  const counted = days.filter((x) => x.n.planned >= 2);
  const avg = Object.fromEntries(NUTRIENTS.map(({ key }) => [key, counted.length ? counted.reduce((a, x) => a + x.n[key], 0) / counted.length : 0]));
  const maxKcal = Math.max(t.kcal * 1.25, ...days.map((x) => x.n.kcal));
  const people = db.preferences.household || [{ name: 'You' }];

  el.innerHTML = `
  <header class="page-head split">
    <div><span class="kicker">Nutrition · week of ${fmtDate(ws, { day: 'numeric', month: 'long' })}</span><h1>What you'll eat</h1>
      <p class="dek">Per person, one serving of each planned meal. Estimated from the ingredient database — expect ±15%, and remember snacks and drinks aren't in here.</p></div>
    <div class="row">
      <button class="icon-btn" id="prev" aria-label="Previous week">${icon('left')}</button>
      <button class="icon-btn" id="next" aria-label="Next week">${icon('right')}</button>
      ${people.length > 1 ? `<div class="seg">${people.map((p, i) => `<button class="${i === member ? 'on' : ''}" data-m="${i}">${esc(p.name)}</button>`).join('')}</div>` : ''}
    </div>
  </header>

  <section class="section">
    <div class="macro-grid">
      ${['kcal', 'protein', 'fibre', 'carbs'].map((k) => {
    const n = NUTRIENTS.find((x) => x.key === k); const p = progress(avg[k], t[k], k);
    return `<div><span class="label">${n.label} / day</span><div class="num">${k === 'kcal' ? Math.round(avg[k]) : avg[k].toFixed(0)}<small class="small muted"> ${n.unit}</small></div>
          <div class="small ${p.status === 'ok' ? '' : p.status === 'over' ? 'status-soon' : 'status-week'}">target ${t[k]} ${n.unit} · ${Math.round(p.pct * 100)}%</div></div>`;
  }).join('')}
    </div>
    <p class="small muted" style="margin-top:8px">${counted.length} of 7 days have at least two meals planned and are included in these averages. Targets are set in <a href="#/taste">Your table</a>.</p>
  </section>

  <section class="section">
    <div class="section-head"><h2><span class="idx">01</span>Calories by day</h2><span class="small muted">dashed line = your ${t.kcal} kcal target · hatched = includes an eating-out estimate</span></div>
    <div class="day-bars">
      <div class="target" style="bottom:${(t.kcal / maxKcal) * 100}%"><span>${t.kcal}</span></div>
      ${days.map(({ d, n }) => `<div class="b"><span class="small" style="color:var(--ink)">${n.kcal || ''}</span>
        <div class="bar ${n.kcal > t.kcal * 1.1 ? 'over' : n.estimated ? 'est' : ''}" style="height:${(n.kcal / maxKcal) * 82}%" title="${n.kcal} kcal"></div>
        <span style="margin-top:6px;${d.date === today ? 'color:var(--olive);font-weight:600' : ''}">${dayName(d.date, 'short')}</span></div>`).join('')}
    </div>
  </section>

  <section class="section">
    <div class="section-head"><h2><span class="idx">02</span>Day by day</h2></div>
    <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:13.5px;min-width:640px">
      <thead><tr>${['Day', 'Meals', ...NUTRIENTS.map((n) => `${n.label}`)].map((h, i) => `<th class="label" style="text-align:${i < 2 ? 'left' : 'right'};padding:8px 6px;border-bottom:1px solid var(--ink)">${h}</th>`).join('')}</tr></thead>
      <tbody>${days.map(({ d, n }) => `<tr style="border-bottom:1px solid var(--rule-soft)">
        <td style="padding:10px 6px;font-family:var(--serif);font-size:16px">${dayName(d.date, 'short')}</td>
        <td style="padding:10px 6px;max-width:260px" class="small muted">${MEALS.map((m) => d.meals[m] ? esc(slotTitle(d.meals[m]).split(' with ')[0]) : '—').join(' · ')}</td>
        ${NUTRIENTS.map(({ key, unit }) => { const p = progress(n[key], t[key], key); return `<td style="padding:10px 6px;text-align:right;font-variant-numeric:tabular-nums" class="${n.planned >= 2 && p.status === 'over' ? 'status-soon' : n.planned >= 2 && p.status === 'under' && key !== 'kcal' ? 'status-week' : ''}">${n.planned ? `${key === 'kcal' ? n[key] : n[key].toFixed(0)}${key === 'kcal' ? '' : ` ${unit}`}` : '—'}</td>`; }).join('')}
      </tr>`).join('')}
      <tr><td style="padding:10px 6px" class="label">Target</td><td></td>${NUTRIENTS.map(({ key }) => `<td style="padding:10px 6px;text-align:right" class="small muted">${['sugar', 'salt', 'fat'].includes(key) ? '≤ ' : ''}${t[key]}</td>`).join('')}</tr>
      </tbody></table></div>
  </section>

  <section class="section">
    <div class="section-head"><h2><span class="idx">03</span>Best protein &amp; fibre in the library</h2></div>
    <div class="grid cols-2">
      ${[['protein', 'Protein'], ['fibre', 'Fibre']].map(([k, l]) => `<div><span class="label">${l} per serving</span><ul class="list tight" style="margin-top:8px">${[...db.recipes].sort((a, b) => (b.nutrition?.[k] || 0) - (a.nutrition?.[k] || 0)).slice(0, 5)
    .map((r) => `<li><a class="grow" href="#/recipe/${esc(r.id)}" style="text-decoration:none;font-family:var(--serif)">${esc(r.title)}</a><span class="num">${r.nutrition?.[k]} g</span><span class="small muted" style="width:70px;text-align:right">${r.nutrition?.kcal} kcal</span></li>`).join('')}</ul></div>`).join('')}
    </div>
  </section>`;

  el.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => { member = Number(b.dataset.m); render(el); }));
  $('#prev', el).addEventListener('click', () => { S.week = addDays(ws, -7); render(el); });
  $('#next', el).addEventListener('click', () => { S.week = addDays(ws, 7); render(el); });
  void recipeById;
}
