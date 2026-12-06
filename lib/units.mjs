// Unit handling. Everything converts through grams so recipes, inventory and
// shopping lists can be compared regardless of how each was written down.

const MASS = { g: 1, kg: 1000, oz: 28.35, lb: 453.6 };
const VOLUME = { ml: 1, l: 1000, tsp: 5, tbsp: 15, cup: 240, pint: 568 };
const COUNT_DEFAULTS = { pinch: 0.5, handful: 30, sprig: 1, bunch: 30, thumb: 15 };
export const COUNT_UNITS = ['piece', 'clove', 'slice', 'tin', 'can', 'bunch', 'thumb', 'pack', 'stick',
  'fillet', 'cube', 'jar', 'bulb', 'head', 'sprig', 'pinch', 'handful', 'pouch', 'rasher', 'egg', 'loaf'];

const ALIASES = {
  gram: 'g', grams: 'g', gr: 'g', kilo: 'kg', kilos: 'kg', kgs: 'kg',
  millilitre: 'ml', millilitres: 'ml', milliliter: 'ml', litre: 'l', litres: 'l', liter: 'l', ltr: 'l', cl: 'cl',
  teaspoon: 'tsp', teaspoons: 'tsp', tablespoon: 'tbsp', tablespoons: 'tbsp', tbs: 'tbsp', tbl: 'tbsp',
  cups: 'cup', pints: 'pint', pt: 'pint',
  pc: 'piece', pcs: 'piece', pieces: 'piece', x: 'piece', whole: 'piece', each: 'piece', ea: 'piece', '': 'piece',
  cloves: 'clove', slices: 'slice', tins: 'tin', cans: 'can', bunches: 'bunch', thumbs: 'thumb', packs: 'pack',
  packet: 'pack', packets: 'pack', sticks: 'stick', fillets: 'fillet', cubes: 'cube', jars: 'jar', bulbs: 'bulb',
  heads: 'head', sprigs: 'sprig', pinches: 'pinch', handfuls: 'handful', pouches: 'pouch', rashers: 'rasher',
  eggs: 'egg', loaves: 'loaf',
};

export function normUnit(u) {
  const k = String(u ?? '').trim().toLowerCase().replace(/\.$/, '');
  if (k === 'cl') return 'cl';
  return ALIASES[k] ?? k;
}

export const isCountUnit = (u) => COUNT_UNITS.includes(normUnit(u));

// grams in ONE of `unit` for this ingredient (null if unknowable)
export function gramsPerUnit(ing, unit) {
  const u = normUnit(unit);
  if (u === 'cl') return 10 * (ing?.density ?? 1);
  if (MASS[u]) return MASS[u];
  if (VOLUME[u]) {
    // ground spices and seeds are much lighter than water
    const d = ing?.density ?? (ing?.category === 'Herbs & Spices' ? 0.5 : 1);
    return VOLUME[u] * d;
  }
  if (ing?.units?.[u]) return ing.units[u];
  if (['piece', 'tin', 'can', 'egg', 'fillet', 'clove', 'cube', 'pouch', 'slice', 'head', 'rasher'].includes(u) && ing?.pieceG) return ing.pieceG;
  if (u === 'pack' && ing?.pack) {
    if (ing.pack.unit === 'count') return (ing.pieceG || 100) * ing.pack.size;
    return ing.pack.size * (ing.pack.unit === 'ml' ? (ing.density ?? 1) : 1);
  }
  if (COUNT_DEFAULTS[u]) return COUNT_DEFAULTS[u];
  if (ing?.pieceG) return ing.pieceG;
  return null;
}

export function toGrams(ing, qty, unit) {
  const g = gramsPerUnit(ing, unit);
  return g == null ? null : Number(qty) * g;
}

export function fromGrams(ing, grams, unit) {
  const g = gramsPerUnit(ing, unit);
  return g ? grams / g : null;
}

// Express grams in the ingredient's base unit (what we count stock in).
export function toBase(ing, qty, unit) {
  const g = toGrams(ing, qty, unit);
  if (g == null) return null;
  return fromGrams(ing, g, ing.base);
}

export function roundQty(q, unit) {
  const u = normUnit(unit);
  if (q == null || Number.isNaN(q)) return q;
  if (isCountUnit(u)) {
    if (q >= 10) return Math.round(q);
    return Math.round(q * 4) / 4; // quarters: 0.25 lemon, 1.5 onions
  }
  if (u === 'tsp' || u === 'tbsp') return Math.round(q * 4) / 4;
  if (q >= 100) return Math.round(q / 5) * 5;
  if (q >= 10) return Math.round(q);
  return Math.round(q * 10) / 10;
}

const FRACTIONS = { 0.25: '¼', 0.5: '½', 0.75: '¾', 0.33: '⅓', 0.67: '⅔' };
export function formatQty(q, unit) {
  const u = normUnit(unit);
  const r = roundQty(q, u);
  if (r == null) return '';
  const whole = Math.floor(r);
  const frac = Math.round((r - whole) * 100) / 100;
  let n = FRACTIONS[frac] ? `${whole || ''}${FRACTIONS[frac]}` : String(Number(r.toFixed(2)));
  if (u === 'piece' || u === 'egg') return n;
  if (u === 'g' || u === 'ml' || u === 'kg' || u === 'l') {
    if (u === 'g' && r >= 1000) return `${Number((r / 1000).toFixed(2))} kg`;
    if (u === 'ml' && r >= 1000) return `${Number((r / 1000).toFixed(2))} l`;
    return `${n} ${u}`;
  }
  const plural = r > 1 && !['tsp', 'tbsp'].includes(u) ? (u.endsWith('ch') ? 'es' : 's') : '';
  return `${n} ${u}${plural}`;
}

// Parse "2 x 400g tins chopped tomatoes", "1½ tbsp miso", "200g spinach", "3 lemons"
const UNICODE_FRAC = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
export function parseQuantityLine(line) {
  let s = String(line).trim().replace(/[¼½¾⅓⅔⅛]/g, (m) => ` ${UNICODE_FRAC[m]}`).replace(/(\d)\s+(0\.\d+)/g, (_, a, b) => String(Number(a) + Number(b)));
  let multiplier = 1;
  const mult = s.match(/^(\d+)\s*[x×]\s*/i);
  if (mult) { multiplier = Number(mult[1]); s = s.slice(mult[0].length); }
  const unitWords = [...Object.keys(MASS), ...Object.keys(VOLUME), 'cl', ...COUNT_UNITS, ...Object.keys(ALIASES).filter(Boolean)]
    .sort((a, b) => b.length - a.length).join('|');
  const re = new RegExp(`^(\\d+(?:[./]\\d+)?)\\s*(${unitWords})?\\b\\.?\\s*(?:of\\s+)?`, 'i');
  const m = s.match(re);
  let qty = null; let unit = null;
  if (m) {
    qty = m[1].includes('/') ? Number(m[1].split('/')[0]) / Number(m[1].split('/')[1]) : Number(m[1]);
    unit = normUnit(m[2] || 'piece');
    s = s.slice(m[0].length);
    if (!s.trim() && m[2]) s = m[2]; // "4 eggs" — the unit word is the item
  }
  // trailing pack size e.g. "Greek yoghurt 500g"
  if (qty == null) {
    const t = s.match(/(\d+(?:\.\d+)?)\s*(kg|g|ml|l|cl)\b/i);
    if (t) { qty = Number(t[1]); unit = normUnit(t[2]); s = s.replace(t[0], ' '); }
  } else if (unit === 'piece') {
    const t = s.match(/(\d+(?:\.\d+)?)\s*(kg|g|ml|l|cl)\b/i); // "2 x 400g tins"
    if (t) { qty *= Number(t[1]); unit = normUnit(t[2]); s = s.replace(t[0], ' '); }
  }
  let explicitCount = false;
  if (qty == null) {
    const pk = s.match(/\b(\d+)\s*(?:pk|pack|pcs?|pieces)\b/i); // "eggs 6PK"
    if (pk) { qty = Number(pk[1]); unit = 'piece'; explicitCount = true; s = s.replace(pk[0], ' '); }
  }
  if (qty != null) qty *= multiplier; else if (multiplier > 1) { qty = multiplier; unit = 'piece'; }
  const name = s.replace(/\b(tins?|cans?|packs?|jars?)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  return { qty, unit, name, explicitCount };
}
