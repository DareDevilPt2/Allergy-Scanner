import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectAlternatives, pickCategories } from '../js/alternatives.js';
import { buildStoreLinks, buildStoreUrl, disclosureLines, searchQuery } from '../js/store-links.js';
import { STORES, GENERAL_DISCLOSURE } from '../js/store-config.js';
import { countStoreTap, countUrl } from '../js/analytics.js';

const base = (o) => ({
  product_name: 'Thing',
  brands: 'Brand',
  allergens_tags: [],
  traces_tags: [],
  ingredients_text_en: 'Water, sugar',
  lang: 'en',
  states_tags: [],
  countries_tags: ['en:united-states'],
  ...o,
});
const sel = { selected: ['peanuts'], custom: [] };

test('alternatives drop contains, may-contain and missing-data products', () => {
  const candidates = [
    base({ code: '1', ingredients_text_en: 'peanuts' }),
    base({ code: '2', traces_tags: ['en:peanuts'] }),
    base({ code: '3', ingredients_text_en: '' }),
    base({ code: '4', states_tags: ['en:ingredients-to-be-completed'] }),
    base({ code: '5' }),
  ];
  assert.deepEqual(selectAlternatives(candidates, sel).map((p) => p.code), ['5']);
});

test('alternatives exclude the scanned product, prefer US, keep order, cap at 5', () => {
  const candidates = [
    base({ code: '0000000000010' }),
    base({ code: '11', countries_tags: ['en:france'] }),
    ...['12', '13', '14', '15', '16', '17'].map((code) => base({ code })),
  ];
  const out = selectAlternatives(candidates, sel, { excludeCode: '10' }).map((p) => p.code);
  assert.deepEqual(out, ['12', '13', '14', '15', '16']);
});

test('alternatives sharing more categories with the scanned product rank first', () => {
  const ref = ['en:spreads', 'en:sweet-spreads', 'en:chocolate-spreads', 'en:hazelnut-spreads'];
  const candidates = [
    base({ code: '1', product_name: 'Hot sauce', categories_hierarchy: ['en:spreads', 'en:sweet-spreads'] }),
    base({ code: '2', product_name: 'Choc spread', categories_hierarchy: ['en:spreads', 'en:sweet-spreads', 'en:chocolate-spreads'], countries_tags: ['en:france'] }),
    base({ code: '3', product_name: 'Jam', categories_hierarchy: ['en:spreads', 'en:sweet-spreads'] }),
  ];
  assert.deepEqual(selectAlternatives(candidates, sel, { referenceCategories: ref }).map((p) => p.code), ['2', '1', '3']);
});

test('no qualifying alternatives returns an empty list (rules not loosened)', () => {
  assert.deepEqual(selectAlternatives([base({ code: '1', ingredients_text_en: 'peanut oil' })], sel), []);
});

test('pickCategories reads the hierarchy from most specific', () => {
  assert.deepEqual(pickCategories({ categories_hierarchy: ['en:snacks', 'fr:truc', 'en:chips'] }), ['en:chips', 'en:snacks']);
});

test('store links: plain search URLs, no affiliate codes by default', () => {
  const links = buildStoreLinks({ brands: 'General Mills', product_name: 'Honey Nut Cheerios' }, STORES);
  assert.deepEqual(links.map((l) => l.id), ['amazon', 'instacart', 'doordash']);
  assert.equal(links[0].url, 'https://www.amazon.com/s?k=General%20Mills%20Honey%20Nut%20Cheerios');
  assert.equal(links[2].url, 'https://www.doordash.com/search/store/General%20Mills%20Honey%20Nut%20Cheerios/');
  for (const l of links) assert.ok(!/tag=|affiliate/.test(l.url));
  assert.deepEqual(disclosureLines(STORES, GENERAL_DISCLOSURE), []);
});

test('store links: brand not repeated when the name starts with it', () => {
  assert.equal(searchQuery({ brands: 'Cheerios', product_name: 'Cheerios Original' }), 'Cheerios Original');
});

test('affiliate code is added and disclosure turns on', () => {
  const stores = STORES.map((s) => (s.id === 'amazon' ? { ...s, affiliate: { ...s.affiliate, code: 'example-20' } } : s));
  assert.equal(buildStoreUrl(stores[0], 'x y'), 'https://www.amazon.com/s?k=x+y&tag=example-20');
  assert.deepEqual(disclosureLines(stores, GENERAL_DISCLOSURE), [
    GENERAL_DISCLOSURE,
    'As an Amazon Associate I earn from qualifying purchases.',
  ]);
});

test('analytics sends only the store name', () => {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (url, opts) => {
    calls.push({ url, opts });
    return Promise.resolve();
  };
  try {
    assert.equal(countStoreTap('amazon', { goatcounterCode: 'mycode' }), true);
    const u = new URL(calls[0].url);
    assert.equal(u.host, 'mycode.goatcounter.com');
    assert.deepEqual([...u.searchParams.keys()].sort(), ['e', 'p', 'rnd', 't']);
    assert.equal(u.searchParams.get('p'), 'store-amazon');
    assert.equal(u.searchParams.get('t'), 'store-amazon');
    assert.equal(calls[0].opts.referrerPolicy, 'no-referrer');
    assert.equal(calls[0].opts.credentials, 'omit');
    // Disabled when no code, and refuses anything that isn't a plain store id.
    assert.equal(countStoreTap('amazon', { goatcounterCode: '' }), false);
    assert.equal(countStoreTap('amazon?peanuts', { goatcounterCode: 'mycode' }), false);
    assert.equal(calls.length, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.match(countUrl('c', 'doordash'), /^https:\/\/c\.goatcounter\.com\/count\?p=store-doordash&t=store-doordash&e=true&rnd=/);
});

test('analytics never throws when fetch is blocked', () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('blocked'); };
  try {
    assert.equal(countStoreTap('amazon', { goatcounterCode: 'mycode' }), false);
  } finally {
    globalThis.fetch = realFetch;
  }
});
