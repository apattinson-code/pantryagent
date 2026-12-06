// Turning messy text (supermarket receipts, online order confirmations,
// photo detections from the Claude Code scanner agent) into inventory
// candidates that the user confirms before anything is saved.
import { parseQuantityLine, normUnit, toGrams, fromGrams } from './units.mjs';
import { defaultExpiry, isoDate } from './inventory.mjs';

export const REVIEW_THRESHOLD = 0.75;

const NOISE = /\b(total|sub ?total|balance|visa|mastercard|amex|contactless|change|cash|card|vat|savings?|clubcard|nectar|points|receipt|thank|store|tel|www|price cut|promotion|multibuy|bag charge|carrier bag|delivery|refund|auth|merchant|terminal|items?\s+sold|you saved|member|loyalty)\b/i;

const STORE = /^(tesco|sainsbury'?s|waitrose|asda|aldi|lidl|co-?op|m\s?&\s?s|marks|morrisons|ocado|iceland|whole foods|planet organic|abel|riverford)\b(\s+(express|local|extra|metro|superstore|food|simply food))?\s*$/i;

function cleanLine(raw) {
  return raw
    .replace(/£\s?\d+[.,]\d{2}/g, ' ') // £1.25
    .replace(/\s\d+[.,]\d{2}\s*[A-Z*]?\s*$/g, ' ') // trailing price + VAT code
    .replace(/\s-?\d+[.,]\d{2}\b/g, ' ')
    .replace(/\b\d+\s*@\s*/g, (m) => `${parseInt(m, 10)} x `) // "2 @ 0.55" → "2 x"
    .replace(/[*#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// One candidate, normalised. `det` may come from a receipt line or an AI detection.
export function makeCandidate(det, catalog, today = isoDate()) {
  let ing = det.ingredientId ? catalog.get(det.ingredientId) : null;
  let confidence = det.confidence ?? null;
  if (!ing && det.name) {
    const m = catalog.match(det.name);
    ing = m.confidence >= 0.45 ? m.ingredient : null;
    confidence = confidence == null ? m.confidence : Math.min(confidence, Math.max(m.confidence, 0.5));
  }
  if (confidence == null) confidence = ing ? 0.9 : 0.3;
  let quantity = det.quantity != null ? Number(det.quantity) : null;
  let unit = det.unit ? normUnit(det.unit) : null;
  let qtyAssumed = false;
  if (ing && quantity == null) {
    // assume one supermarket pack
    qtyAssumed = true;
    if (ing.pack?.unit === 'count') { quantity = ing.pack.size; unit = ing.base; } else if (ing.pack?.size) {
      quantity = ing.pack.size; unit = ing.pack.unit;
    } else { quantity = 1; unit = ing.base; }
  }
  if (ing && unit && (unit === 'g' || unit === 'ml') && ing.base !== 'g' && ing.base !== 'ml') {
    // "400g chopped tomatoes" → 1 tin
    const g = toGrams(ing, quantity, unit);
    const inBase = fromGrams(ing, g, ing.base);
    if (inBase != null) { quantity = Math.max(1, Math.round(inBase * 4) / 4); unit = ing.base; }
  }
  const location = det.location || ing?.location || 'cupboard';
  const reasons = [];
  if (!ing) reasons.push('not recognised — pick an ingredient or keep as a custom item');
  else if (confidence < REVIEW_THRESHOLD) reasons.push(`best guess: ${ing.name}`);
  if (qtyAssumed) reasons.push('quantity assumed (one pack)');
  if (det.reason) reasons.push(det.reason);
  return {
    key: det.key || Math.random().toString(36).slice(2, 9),
    raw: det.raw || det.name || '',
    name: det.displayName || ing?.name || det.name || 'Unknown item',
    ingredientId: ing?.id || null,
    quantity: quantity ?? 1,
    unit: unit || ing?.base || 'piece',
    location,
    expires: det.expires || (ing ? defaultExpiry(ing, location, det.purchased || today) : null),
    confidence: Number(Number(confidence).toFixed(2)),
    needsReview: !ing || confidence < REVIEW_THRESHOLD || qtyAssumed && !det.quantityOptional,
    reasons,
    include: ing ? confidence >= 0.45 : false,
  };
}

export function parseReceiptText(text, catalog, today = isoDate()) {
  const out = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length < 3 || NOISE.test(line) || STORE.test(line) || /^\d+[./-]\d+[./-]\d+/.test(line) || /^[\d\s.,:£-]+$/.test(line)) continue;
    const cleaned = cleanLine(line);
    if (!/[a-z]{3}/i.test(cleaned)) continue;
    const { qty, unit, name, explicitCount } = parseQuantityLine(cleaned);
    const c = makeCandidate({ raw: line, name: name || cleaned, quantity: qty, unit }, catalog, today);
    // A bare count on a weighed item ("2 x carrots") means packs
    if (c.ingredientId && qty != null && unit === 'piece' && !explicitCount) {
      const ing = catalog.get(c.ingredientId);
      if (ing.base === 'g' || ing.base === 'ml') {
        c.quantity = qty * (ing.pack?.unit === 'count' ? (ing.pieceG || 100) : ing.pack?.size || 1);
        c.unit = ing.base;
      } else if (ing.pack?.unit === 'count' && ing.pack.size > 1 && ing.base === 'piece' && !/\b(loose|each)\b/i.test(line)) {
        // "2 x eggs" usually means two boxes; flag it rather than guess silently
        c.reasons.push(`is that ${qty} pieces or ${qty} packs of ${ing.pack.size}?`);
        c.needsReview = true;
      }
    }
    out.push(c);
  }
  // merge duplicates of the same ingredient
  const merged = [];
  for (const c of out) {
    const prev = c.ingredientId && merged.find((m) => m.ingredientId === c.ingredientId && m.unit === c.unit);
    if (prev) { prev.quantity += c.quantity; prev.raw += ` + ${c.raw}`; } else merged.push(c);
  }
  return merged;
}
