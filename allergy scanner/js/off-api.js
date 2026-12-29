// Open Food Facts API calls.
//
// Checked against the OFF docs and live API, Dec 2026:
//   - Product read: GET https://world.openfoodfacts.org/api/v2/product/{code}?fields=...
//     Found: HTTP 200, { status: 1, product }. Not found: HTTP 404, { status: 0 }.
//     Rate limit: 15 product reads per minute per IP (one call per real scan is fine).
//   - Search: the classic /api/v2/search endpoint sometimes returns a
//     "needs an Open Food Facts account" page, so alternatives use OFF's
//     Search-a-licious service (search.openfoodfacts.org) first, with v2 search
//     as a fallback. Search limit: 10 per minute per IP, never search-as-you-type.
//   - Apps should identify themselves. Browsers can't set User-Agent, but OFF
//     allows an X-User-Agent header through CORS, so we send that.
//   - Only the barcode (product lookup) and the product's category (alternatives)
//     are sent. The user's allergens are never sent: filtering happens on the device.

import { APP } from './app-config.js';

const PRODUCT_URL = 'https://world.openfoodfacts.org/api/v2/product/';
const SEARCH_URL = 'https://search.openfoodfacts.org/search';
const V2_SEARCH_URL = 'https://world.openfoodfacts.org/api/v2/search';
const TIMEOUT_MS = 15000;

export const PRODUCT_FIELDS = [
  'code', 'product_name', 'product_name_en', 'brands', 'image_front_small_url', 'image_front_url',
  'image_small_url', 'image_url', 'allergens_tags', 'traces_tags', 'ingredients_text',
  'ingredients_text_en', 'ingredients_lc', 'lang', 'states_tags', 'categories_hierarchy',
  'categories_tags', 'countries_tags',
].join(',');

const SAL_FIELDS = [
  'code', 'product_name', 'product_name_en', 'brands', 'image_front_small_url', 'allergens',
  'traces', 'ingredients_text', 'ingredients_text_en', 'lang', 'states', 'countries', 'categories',
].join(',');

export class ApiError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind; // 'offline' | 'timeout' | 'busy' | 'server' | 'network'
  }
}

function userAgentHeader() {
  return `${APP.name.replace(/\s+/g, '')}/${APP.version}${APP.contactUrl ? ` (${APP.contactUrl})` : ''}`;
}

async function getJson(url, { headers = {}, allow404 = false } = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiError('offline', 'You appear to be offline.');
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(url, { headers, signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch (e) {
    if (e.name === 'AbortError') throw new ApiError('timeout', 'Open Food Facts took too long to answer.');
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ApiError('offline', 'You appear to be offline.');
    throw new ApiError('network', 'Could not reach Open Food Facts.');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 429 || res.status === 503) throw new ApiError('busy', 'Open Food Facts is busy right now.');
  if (res.status === 404 && allow404) {
    try { return await res.json(); } catch { return { status: 0 }; }
  }
  if (!res.ok) throw new ApiError('server', `Open Food Facts returned an error (${res.status}).`);
  const type = res.headers.get('content-type') || '';
  if (!type.includes('json')) throw new ApiError('server', 'Open Food Facts returned an unexpected page.');
  try {
    return await res.json();
  } catch {
    throw new ApiError('server', 'Open Food Facts returned data we could not read.');
  }
}

// Tries each code in order (e.g. EAN-8 then expanded UPC-E). Returns the product
// (normalized) or null if none was found. Throws ApiError on network/API problems.
export async function lookupProduct(codes) {
  for (const code of codes) {
    const url = `${PRODUCT_URL}${encodeURIComponent(code)}?fields=${PRODUCT_FIELDS}`;
    const data = await getJson(url, { headers: { 'X-User-Agent': userAgentHeader() }, allow404: true });
    if (data && data.status === 1 && data.product) return normalizeProduct({ code, ...data.product });
  }
  return null;
}

// Search-a-licious returns tags under different names and brands like "xx:Brand".
export function normalizeProduct(p) {
  // Brands sometimes come back as tags ("xx:full-circle-market"): make them readable.
  const strip = (v) => {
    const s = String(v).replace(/^[a-z]{2}:/i, '');
    if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(s)) return s.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    return s;
  };
  const brands = Array.isArray(p.brands) ? p.brands.map(strip).join(', ') : String(p.brands || '');
  return {
    code: String(p.code || ''),
    product_name: String(p.product_name_en || p.product_name || '').trim(),
    brands,
    image: p.image_front_small_url || p.image_small_url || p.image_front_url || p.image_url || '',
    allergens_tags: p.allergens_tags || p.allergens || [],
    traces_tags: p.traces_tags || p.traces || [],
    ingredients_text: typeof p.ingredients_text === 'string' ? p.ingredients_text : '',
    ingredients_text_en: typeof p.ingredients_text_en === 'string' ? p.ingredients_text_en : '',
    ingredients_lc: p.ingredients_lc || '',
    lang: p.lang || '',
    states_tags: p.states_tags || p.states || [],
    categories_hierarchy: p.categories_hierarchy || p.categories || [],
    categories_tags: p.categories_tags || [],
    countries_tags: p.countries_tags || p.countries || [],
  };
}

function quote(tag) {
  return `"${String(tag).replace(/["\\]/g, '')}"`;
}

async function searchSal(category, usOnly) {
  const q = `categories:${quote(category)}${usOnly ? ' AND countries:"en:united-states"' : ''}`;
  const params = new URLSearchParams({ q, page_size: '100', sort_by: '-unique_scans_n', fields: SAL_FIELDS });
  const data = await getJson(`${SEARCH_URL}?${params}`);
  return (data.hits || []).map(normalizeProduct);
}

async function searchV2(category, usOnly) {
  const params = new URLSearchParams({
    categories_tags: category,
    page_size: '100',
    sort_by: 'unique_scans_n',
    fields: PRODUCT_FIELDS,
  });
  if (usOnly) params.set('countries_tags', 'en:united-states');
  const data = await getJson(`${V2_SEARCH_URL}?${params}`, { headers: { 'X-User-Agent': userAgentHeader() } });
  return (data.products || []).map(normalizeProduct);
}

// Candidate products in one category, most scanned first. US-only first,
// then worldwide if needed (caller ranks US products first anyway).
export async function searchCategory(category, usOnly) {
  try {
    return await searchSal(category, usOnly);
  } catch (e) {
    if (e.kind === 'offline') throw e;
    return searchV2(category, usOnly);
  }
}
