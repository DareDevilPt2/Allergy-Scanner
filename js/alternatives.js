// Choosing and ranking alternative products. Pure functions, tested in Node.
//
// Money never affects this: store links and affiliate settings are not passed
// in here and are only added later, when the chosen list is displayed.

import { analyzeProduct, VERDICT } from './matcher.js';

export const MAX_ALTERNATIVES = 5;

// Most specific categories first. OFF lists categories_hierarchy from broad to
// narrow, so read it backwards. English tags first; others as a fallback.
export function pickCategories(product, max = 2) {
  const list = Array.isArray(product.categories_hierarchy) && product.categories_hierarchy.length
    ? product.categories_hierarchy
    : product.categories_tags || [];
  const reversed = [...list].reverse();
  const en = reversed.filter((c) => /^en:/.test(c));
  const other = reversed.filter((c) => !/^en:/.test(c));
  return [...en, ...other].slice(0, max);
}

export function isSoldInUS(product) {
  return (product.countries_tags || []).some((c) => String(c).toLowerCase() === 'en:united-states');
}

// candidates: products in the order the search returned them (most scanned first).
// Keeps only products with an English ingredient list, no data problems, and no
// contains / may-contain match for any of the user's allergens.
// Ranking: most categories in common with the scanned product first (OFF data
// sometimes puts odd products in a category, and this keeps the closest
// matches on top), then products sold in the US, then the search order.
export function selectAlternatives(candidates, selection, { excludeCode, referenceCategories = [], max = MAX_ALTERNATIVES } = {}) {
  const seen = new Set();
  if (excludeCode) seen.add(stripZeros(excludeCode));
  const ok = [];
  for (const p of candidates || []) {
    const key = stripZeros(p.code);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (!String(p.product_name || '').trim()) continue;
    const result = analyzeProduct(p, selection);
    if (result.verdict !== VERDICT.NO_MATCH) continue;
    ok.push(p);
  }
  const ref = new Set(referenceCategories);
  const overlap = (p) => (p.categories_hierarchy || p.categories_tags || []).filter((c) => ref.has(c)).length;
  const ranked = ok
    .map((p, i) => ({ p, i, shared: overlap(p), us: isSoldInUS(p) ? 0 : 1 }))
    .sort((a, b) => b.shared - a.shared || a.us - b.us || a.i - b.i)
    .map((x) => x.p);
  return ranked.slice(0, max);
}

function stripZeros(code) {
  return String(code || '').replace(/\D/g, '').replace(/^0+/, '');
}
