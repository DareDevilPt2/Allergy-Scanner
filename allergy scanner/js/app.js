// UI for the allergen scanner.
import { ALLERGENS, ALL_NUTS } from './allergens.js';
import { analyzeProduct, VERDICT } from './matcher.js';
import { fromTyped } from './barcode.js';
import { lookupProduct, searchCategory, ApiError } from './off-api.js';
import { selectAlternatives, pickCategories, MAX_ALTERNATIVES } from './alternatives.js';
import { buildStoreLinks, disclosureLines } from './store-links.js';
import { STORES, GENERAL_DISCLOSURE, DIFFERENT_VERSION_NOTE } from './store-config.js';
import { countStoreTap } from './analytics.js';
import { Scanner, ScanError } from './scanner.js';
import * as store from './storage.js';

const SHORT_DISCLAIMER = 'Always check the label. Not medical advice or a guarantee.';
const $ = (id) => document.getElementById(id);

// Small DOM builder. Text always goes in as text nodes, never as HTML, because
// product names and ingredient lists come from a public database.
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

// ---------------- state ----------------

let selection = store.loadSelection() || { selected: [], custom: [] };
let draft = null; // selection being edited
let lastCodes = null; // for "Try again"
let lookupToken = 0;
const scanner = new Scanner($('video'));

// ---------------- views ----------------

const VIEWS = ['disclaimer', 'setup', 'home', 'scan', 'loading', 'result', 'error'];

function show(name, { push = true } = {}) {
  if (name !== 'scan') scanner.stop();
  for (const v of VIEWS) $(`view-${v}`).hidden = v !== name;
  $('btn-top-allergens').hidden = !['home', 'result', 'error'].includes(name);
  window.scrollTo(0, 0);
  const heading = $(`view-${name}`).querySelector('h2');
  if (heading) {
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }
  // Keep the Android back button inside the app. The address never changes.
  if (push && ['setup', 'scan', 'result', 'error'].includes(name)) {
    history.pushState({ view: name }, '', location.href);
  }
}

window.addEventListener('popstate', () => {
  if (!store.disclaimerAccepted()) return show('disclaimer', { push: false });
  if (store.isEmptySelection(selection)) return openSetup(false);
  show('home', { push: false });
});

function start() {
  for (const node of document.querySelectorAll('[data-disclaimer]')) {
    node.replaceChildren($('tpl-disclaimer').content.cloneNode(true));
  }
  if (!store.disclaimerAccepted()) return show('disclaimer', { push: false });
  if (store.isEmptySelection(selection)) return openSetup(false);
  goHome();
}

function goHome() {
  renderChecking();
  show('home', { push: false });
}

// ---------------- disclaimer ----------------

$('btn-accept').addEventListener('click', () => {
  store.acceptDisclaimer();
  if (store.isEmptySelection(selection)) openSetup(false);
  else goHome();
});

// ---------------- allergen setup ----------------

function openSetup(canCancel = true) {
  draft = { selected: [...selection.selected], custom: selection.custom.map((c) => ({ ...c, aliases: [...c.aliases] })) };
  renderChoices();
  renderCustomList();
  $('setup-error').hidden = true;
  $('custom-error').hidden = true;
  $('btn-setup-cancel').hidden = !canCancel || store.isEmptySelection(selection);
  show('setup', { push: canCancel });
}

function renderChoices() {
  const box = $('allergen-choices');
  box.replaceChildren(
    ...ALLERGENS.map((a) =>
      el(
        'label',
        { class: 'choice' },
        el('input', {
          type: 'checkbox',
          value: a.id,
          checked: draft.selected.includes(a.id),
          onchange: (e) => {
            toggle(a.id, e.target.checked);
            syncAllNuts();
          },
        }),
        el('span', { class: 'choice-label' }, a.label, a.hint ? el('small', {}, a.hint) : null),
      ),
    ),
  );
  syncAllNuts();
}

function toggle(id, on) {
  const set = new Set(draft.selected);
  if (on) set.add(id);
  else set.delete(id);
  // Keep the order of the ALLERGENS list.
  draft.selected = ALLERGENS.map((a) => a.id).filter((x) => set.has(x));
  $('setup-error').hidden = true;
}

function syncAllNuts() {
  $('chk-allnuts').checked = ALL_NUTS.every((id) => draft.selected.includes(id));
}

$('chk-allnuts').addEventListener('change', (e) => {
  for (const id of ALL_NUTS) toggle(id, e.target.checked);
  for (const input of $('allergen-choices').querySelectorAll('input')) {
    input.checked = draft.selected.includes(input.value);
  }
});

function renderCustomList() {
  $('custom-list').replaceChildren(
    ...draft.custom.map((c) =>
      el(
        'li',
        { class: 'custom-item' },
        el('span', {}, el('strong', {}, c.name), c.aliases.length ? ` (also: ${c.aliases.join(', ')})` : ''),
        el(
          'button',
          {
            type: 'button',
            class: 'btn btn-small',
            'aria-label': `Remove ${c.name}`,
            onclick: () => {
              draft.custom = draft.custom.filter((x) => x.id !== c.id);
              renderCustomList();
            },
          },
          'Remove',
        ),
      ),
    ),
  );
}

$('btn-add-custom').addEventListener('click', () => {
  const name = $('custom-name').value.trim();
  const aliases = $('custom-aliases').value.split(',').map((s) => s.trim()).filter(Boolean);
  const err = $('custom-error');
  if (name.length < 2) {
    err.textContent = 'Type an ingredient name (at least 2 letters).';
    err.hidden = false;
    return;
  }
  if (draft.custom.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
    err.textContent = `${name} is already on your list.`;
    err.hidden = false;
    return;
  }
  err.hidden = true;
  draft.custom.push({ id: `${Date.now()}`, name, aliases });
  $('custom-name').value = '';
  $('custom-aliases').value = '';
  $('setup-error').hidden = true;
  renderCustomList();
});

$('form-setup').addEventListener('submit', (e) => {
  e.preventDefault();
  // Something typed but not added yet: add it rather than lose it.
  if ($('custom-name').value.trim().length >= 2) $('btn-add-custom').click();
  if (store.isEmptySelection(draft)) {
    $('setup-error').hidden = false;
    $('setup-error').scrollIntoView({ block: 'center' });
    return;
  }
  selection = draft;
  store.saveSelection(selection);
  goHome();
});

$('btn-setup-cancel').addEventListener('click', goHome);
$('btn-edit-allergens').addEventListener('click', () => openSetup(true));
$('btn-top-allergens').addEventListener('click', () => openSetup(true));

function selectionLabels(sel) {
  return [
    ...ALLERGENS.filter((a) => sel.selected.includes(a.id)).map((a) => a.label),
    ...sel.custom.map((c) => `${c.name} (custom)`),
  ];
}

function renderChecking() {
  $('checking-list').textContent = selectionLabels(selection).join(', ');
}

// ---------------- scanning ----------------

$('btn-scan').addEventListener('click', startScan);

async function startScan() {
  if (store.isEmptySelection(selection)) return openSetup(false);
  $('camera-error').hidden = true;
  $('scan-status').hidden = false;
  $('scan-status').textContent = 'Starting camera…';
  show('scan');
  try {
    await scanner.start((parsed) => lookup(parsed.codes, parsed.display));
    if (scanner.running) $('scan-status').textContent = 'Hold the barcode inside the box. Keep it steady and well lit.';
  } catch (e) {
    showCameraError(e);
  }
}

function showCameraError(e) {
  const box = $('camera-error');
  $('scan-status').hidden = true;
  const code = e instanceof ScanError ? e.code : 'other';
  const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const messages = {
    denied: [
      'Camera access is turned off for this site.',
      isApple
        ? 'To turn it on: tap "aA" in the address bar, then Website Settings, then set Camera to Allow. Or go to Settings > Apps > Safari > Camera. Then try again.'
        : 'To turn it on: tap the icon to the left of the address bar, then Permissions (or Site settings), and allow Camera. Then try again.',
    ],
    nocamera: ['No camera was found on this device.', 'You can type the barcode number instead.'],
    inuse: ['The camera is being used by another app.', 'Close the other app, then try again.'],
    insecure: ['The camera only works when the site is opened over https.', 'Open the https:// address of this site.'],
    unsupported: ['This browser does not allow camera access.', 'Try Chrome on Android or Safari on iPhone, or type the barcode number.'],
    library: ['The barcode reader could not be loaded.', 'Check your connection and try again, or type the barcode number.'],
    other: ['The camera could not be started.', 'Try again, or type the barcode number.'],
  };
  const [title, help] = messages[code] || messages.other;
  box.replaceChildren(
    el('p', { class: 'camera-error-title' }, title),
    el('p', {}, help),
    el('button', { type: 'button', class: 'btn btn-primary btn-big', onclick: startScan }, 'Try again'),
  );
  box.hidden = false;
}

$('btn-scan-cancel').addEventListener('click', () => {
  scanner.stop();
  history.back();
});
$('btn-scan-type').addEventListener('click', () => {
  scanner.stop();
  goHome();
  $('manual-code').focus();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && scanner.running) {
    scanner.stop();
    if (!$('view-scan').hidden) goHome();
  }
});

$('form-manual').addEventListener('submit', (e) => {
  e.preventDefault();
  if (store.isEmptySelection(selection)) return openSetup(false);
  const parsed = fromTyped($('manual-code').value);
  const err = $('manual-error');
  if (!parsed.ok) {
    err.textContent = {
      empty: 'Type the numbers under the barcode.',
      length: 'Barcodes on food usually have 8, 12 or 13 digits. Check the number and try again.',
      invalid: "That number doesn't look like a valid barcode. Check each digit and try again.",
    }[parsed.reason];
    err.hidden = false;
    return;
  }
  err.hidden = true;
  $('manual-code').blur();
  lookup(parsed.codes, parsed.display);
});

// ---------------- lookup ----------------

async function lookup(codes, display) {
  lastCodes = { codes, display };
  const token = ++lookupToken;
  $('loading-text').textContent = 'Looking up product…';
  show('loading', { push: false });
  try {
    const product = await lookupProduct(codes);
    if (token !== lookupToken) return;
    renderResult(product, display);
  } catch (e) {
    if (token !== lookupToken) return;
    showError(e);
  }
}

function showError(e) {
  const kind = e instanceof ApiError ? e.kind : 'network';
  $('error-detail').textContent = {
    offline: "You're offline. Connect to the internet and try again.",
    timeout: 'Open Food Facts took too long to answer. Try again in a moment.',
    busy: 'Open Food Facts is busy right now. Wait a minute and try again.',
    server: 'Open Food Facts sent back an error. Try again in a moment.',
    network: 'Could not reach Open Food Facts. Check your connection and try again.',
  }[kind];
  show('error');
}

$('btn-error-retry').addEventListener('click', () => lastCodes && lookup(lastCodes.codes, lastCodes.display));
$('btn-error-home').addEventListener('click', goHome);

// ---------------- results ----------------

function section(kind, icon, title, body) {
  return el(
    'section',
    { class: `verdict verdict-${kind}` },
    el('h3', { class: 'verdict-title' }, el('span', { class: 'verdict-icon', 'aria-hidden': 'true' }, icon), title),
    body,
  );
}

function allergenList(items) {
  return el(
    'ul',
    { class: 'allergen-list' },
    items.map((m) =>
      el(
        'li',
        {},
        el('strong', {}, m.label),
        m.custom ? el('span', { class: 'tag' }, 'custom') : null,
        el('span', { class: 'reasons' }, m.reasons.join(' ')),
      ),
    ),
  );
}

function noPhoto(cls) {
  return el('div', { class: `${cls} product-img-missing`, role: 'img', 'aria-label': 'No photo available' }, 'No photo');
}

function productHeader(product, display) {
  const name = product.product_name || 'Name not listed';
  return el(
    'div',
    { class: 'product' },
    product.image
      ? el('img', {
          class: 'product-img',
          src: product.image,
          alt: `Photo of ${name}`,
          referrerpolicy: 'no-referrer',
          onerror: (e) => e.target.replaceWith(noPhoto('product-img')),
        })
      : noPhoto('product-img'),
    el(
      'div',
      { class: 'product-info' },
      el('p', { class: 'product-name' }, name),
      el('p', { class: 'product-brand' }, product.brands || 'Brand not listed'),
      el('p', { class: 'product-code' }, `Barcode ${display}`),
      el('p', { class: 'product-confirm' }, 'Make sure this is the product in your hand.'),
    ),
  );
}

function actions() {
  return el(
    'div',
    { class: 'result-actions' },
    el('button', { type: 'button', class: 'btn btn-primary btn-big', onclick: startScan }, '📷 Scan another'),
    el(
      'button',
      {
        type: 'button',
        class: 'btn btn-secondary btn-big',
        onclick: () => {
          goHome();
          $('manual-code').value = '';
          $('manual-code').focus();
        },
      },
      'Type a barcode',
    ),
  );
}

function renderResult(product, display) {
  const out = $('result');
  if (!product) {
    out.replaceChildren(
      section(
        'unknown',
        '?',
        "Can't check: product not found",
        el(
          'div',
          {},
          el('p', {}, `Barcode ${display} isn't in Open Food Facts, so this product can't be checked.`),
          el('p', { class: 'strong' }, 'Read the ingredient label on the package.'),
        ),
      ),
      el('p', { class: 'short-disclaimer' }, SHORT_DISCLAIMER),
      actions(),
    );
    return show('result');
  }

  const r = analyzeProduct(product, selection);
  const parts = [productHeader(product, display)];

  if (r.contains.length) {
    parts.push(
      section(
        'contains',
        '⛔',
        `Contains ${listWords(r.contains.map((m) => lower(m.label)))}`,
        allergenList(r.contains),
      ),
    );
  }
  if (r.mayContain.length) {
    parts.push(
      section(
        'may',
        '⚠️',
        `May contain ${listWords(r.mayContain.map((m) => lower(m.label)))}`,
        allergenList(r.mayContain),
      ),
    );
  }
  if (r.issues.length) {
    const matched = r.contains.length || r.mayContain.length;
    parts.push(
      section(
        'unknown',
        '?',
        matched ? 'Some product data is missing' : "Can't check this product",
        el(
          'div',
          {},
          el('ul', { class: 'issue-list' }, r.issues.map((i) => el('li', {}, i.message))),
          el(
            'p',
            { class: 'strong' },
            matched
              ? 'Other allergens you picked may also be present. Read the label.'
              : "We can't tell whether it contains your allergens. Read the label.",
          ),
        ),
      ),
    );
  }
  if (r.verdict === VERDICT.NO_MATCH) {
    parts.push(
      section(
        'nomatch',
        'ℹ️',
        'No listed match. Check the label.',
        el('p', {}, 'None of your allergens appear in this product’s data. The data can be wrong or out of date.'),
      ),
    );
  }

  const notes = [];
  if (!r.tracesListed) {
    notes.push('No "may contain" warnings are listed for this product. In the US these warnings are voluntary, so cross-contamination may not be reported.');
  }
  if (r.hasCustom) {
    notes.push('Your custom ingredients are only matched against the ingredient text, which is less reliable.');
  }
  if (notes.length) parts.push(el('ul', { class: 'notes' }, notes.map((n) => el('li', {}, n))));

  parts.push(el('p', { class: 'short-disclaimer' }, SHORT_DISCLAIMER));
  parts.push(actions());

  let altBox = null;
  if (r.contains.length) {
    altBox = el('section', { class: 'alternatives', 'aria-labelledby': 'h-alts' });
    parts.push(altBox);
  }

  out.replaceChildren(...parts);
  show('result');
  if (altBox) loadAlternatives(product, altBox, lookupToken);
}

function lower(s) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function listWords(words) {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

// ---------------- alternatives ----------------

async function loadAlternatives(product, box, token) {
  const heading = el('h3', { id: 'h-alts' }, 'Alternatives');
  box.replaceChildren(heading, el('p', { class: 'alt-loading', role: 'status' }, el('span', { class: 'spinner spinner-small', 'aria-hidden': 'true' }), ' Looking for alternatives…'));

  const categories = pickCategories(product);
  if (!categories.length) {
    box.replaceChildren(heading, el('p', {}, "This product has no category in Open Food Facts, so we can't suggest alternatives."));
    return;
  }

  let chosen = [];
  let failed = false;
  try {
    // Same specific category; US products first, then worldwide if needed.
    // Only the category is sent; the allergen filtering happens here on the device.
    // At most 4 searches (OFF allows 10 per minute).
    let pool = [];
    outer: for (const usOnly of [true, false]) {
      for (const cat of categories) {
        pool = pool.concat(await searchCategory(cat, usOnly));
      }
      chosen = selectAlternatives(pool, selection, {
        excludeCode: product.code,
        referenceCategories: product.categories_hierarchy || [],
      });
      if (chosen.length >= MAX_ALTERNATIVES) break outer;
    }
  } catch {
    failed = true;
  }
  if (token !== lookupToken || !box.isConnected) return;

  if (failed && !chosen.length) {
    box.replaceChildren(
      heading,
      el('p', { class: 'alt-error' }, '⚠️ Could not load alternatives right now. This does not change the result above.'),
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: () => loadAlternatives(product, box, token) }, 'Try again'),
    );
    return;
  }
  if (!chosen.length) {
    box.replaceChildren(
      heading,
      el('p', {}, 'No alternatives found. We only suggest products from the same category with a full ingredient list and no listed match for any of your allergens, and none qualified.'),
    );
    return;
  }

  // Store links are added only now, after the list is chosen and ordered.
  const disclosure = disclosureLines(STORES, GENERAL_DISCLOSURE);
  box.replaceChildren(
    heading,
    el('p', { class: 'note' }, 'Products in the same category with no listed match for your allergens. Check every label.'),
    el('ul', { class: 'alt-list' }, chosen.map((p) => altCard(p, disclosure))),
    el('p', { class: 'short-disclaimer' }, SHORT_DISCLAIMER),
  );
}

function altCard(p, disclosure) {
  const links = buildStoreLinks(p, STORES);
  return el(
    'li',
    { class: 'alt' },
    el(
      'div',
      { class: 'alt-head' },
      p.image
        ? el('img', {
            class: 'alt-img',
            src: p.image,
            alt: '',
            loading: 'lazy',
            referrerpolicy: 'no-referrer',
            onerror: (e) => e.target.replaceWith(noPhoto('alt-img')),
          })
        : noPhoto('alt-img'),
      el(
        'div',
        {},
        el('p', { class: 'alt-name' }, p.product_name),
        el('p', { class: 'alt-brand' }, p.brands || 'Brand not listed'),
        el('p', { class: 'alt-label' }, el('span', { 'aria-hidden': 'true' }, 'ℹ️ '), 'No listed match, check the label'),
      ),
    ),
    links.length
      ? el(
          'div',
          { class: 'stores' },
          el('p', { class: 'stores-label' }, 'Look for it at:'),
          el(
            'div',
            { class: 'store-links' },
            links.map((l) =>
              el(
                'a',
                {
                  class: 'btn btn-store',
                  href: l.url,
                  target: '_blank',
                  rel: 'noopener noreferrer',
                  onclick: () => countStoreTap(l.id),
                },
                l.name,
                el('span', { class: 'visually-hidden' }, ' (opens in a new tab)'),
              ),
            ),
          ),
          el('p', { class: 'stores-note' }, DIFFERENT_VERSION_NOTE),
          disclosure.length ? el('p', { class: 'stores-disclosure' }, disclosure.join(' ')) : null,
        )
      : null,
  );
}

// ---------------- footer dialogs, offline banner ----------------

for (const b of document.querySelectorAll('[data-open]')) {
  b.addEventListener('click', () => {
    const d = $(b.dataset.open);
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
  });
}
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('click', (e) => {
    if (e.target === d) d.close(); // tap outside to close
  });
}

function updateOnline() {
  $('offline-banner').hidden = navigator.onLine !== false;
}
window.addEventListener('online', updateOnline);
window.addEventListener('offline', updateOnline);
updateOnline();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

start();
