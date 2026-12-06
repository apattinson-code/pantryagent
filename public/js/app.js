// Router + shell.
import { S, refresh, esc, issueNo, fmtDate } from './core.js';
import { expiryStatus } from '/lib/inventory.mjs';
import * as dashboard from './views/dashboard.js';
import * as kitchen from './views/kitchen.js';
import * as plan from './views/plan.js';
import * as shop from './views/shop.js';
import * as recipes from './views/recipes.js';
import * as cook from './views/cook.js';
import * as nutrition from './views/nutrition.js';
import * as taste from './views/taste.js';

const ROUTES = {
  '': dashboard.render,
  kitchen: kitchen.render,
  plan: plan.render,
  shop: shop.render,
  recipes: recipes.renderList,
  recipe: recipes.renderDetail,
  cook: cook.render,
  nutrition: nutrition.render,
  taste: taste.render,
  more: renderMore,
};

const root = document.getElementById('app');
let lastRoute = null;

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [pathPart, query = ''] = raw.split('?');
  const [name = '', ...params] = pathPart.split('/').map(decodeURIComponent);
  return { name, params, query: Object.fromEntries(new URLSearchParams(query)) };
}

export async function render({ reload = false } = {}) {
  if (reload || !S.db) await refresh();
  const route = parseHash();
  const fn = ROUTES[route.name] || dashboard.render;
  updateChrome(route.name);
  const key = location.hash;
  try {
    await fn(root, route.params, route.query);
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="page-head"><span class="kicker">Something went wrong</span><h2>${esc(e.message)}</h2></div>`;
  }
  if (key !== lastRoute) { window.scrollTo(0, 0); lastRoute = key; }
}
window.pantryRender = render;

function updateChrome(name) {
  const active = name === 'recipe' ? 'recipes' : name;
  for (const a of document.querySelectorAll('[data-route]')) {
    const on = a.dataset.route === active || (a.dataset.route === 'more' && ['recipes', 'recipe', 'nutrition', 'taste', 'more'].includes(name));
    a.classList.toggle('active', on);
  }
  const t = S.today;
  document.getElementById('issue-left').textContent = `No. ${issueNo(t)} · ${fmtDate(t, { month: 'long', year: 'numeric' })}`;
  document.getElementById('issue-right').textContent = `${fmtDate(t, { weekday: 'long', day: 'numeric', month: 'long' })}`;
  // badges: things that need attention in the kitchen
  const urgent = S.db.inventory.filter((x) => ['expired', 'today', 'soon'].includes(expiryStatus(x, t))).length
    + S.db.scans.filter((s) => s.status === 'review').length;
  for (const a of document.querySelectorAll('[data-route="kitchen"]')) {
    a.querySelector('.badge')?.remove();
    if (urgent) a.insertAdjacentHTML('beforeend', `<span class="badge">${urgent}</span>`);
  }
  document.title = `Pantry${name ? ` · ${name[0].toUpperCase()}${name.slice(1)}` : ''}`;
}

function renderMore(el) {
  el.innerHTML = `<div class="page-head"><span class="kicker">More</span><h1>The back pages</h1></div>
  <ul class="list">
    ${[['recipes', 'Recipes', 'The library — seed recipes, yours, and Claude\'s'], ['nutrition', 'Nutrition', 'Calories, protein & fibre against your targets'],
    ['taste', 'Your table', 'Preferences, ratings, what Pantry has learned']].map(([r, t, d]) => `
    <li><a href="#/${r}" style="text-decoration:none;display:block;flex:1"><h3>${t}</h3><span class="muted small">${d}</span></a></li>`).join('')}
  </ul>`;
}

window.addEventListener('hashchange', () => render());
render({ reload: true });
