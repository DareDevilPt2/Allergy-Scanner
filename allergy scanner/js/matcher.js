// Allergen matching logic. Pure functions, no browser APIs, so it runs in Node tests.
//
// analyzeProduct(product, selection) checks three things, as the spec asks:
//   1. declared allergen tags   (product.allergens_tags)  -> "contains"
//   2. trace tags               (product.traces_tags)     -> "may contain"
//   3. the ingredient text, split into the main list (-> "contains") and
//      "may contain / made in a facility..." statements (-> "may contain").
//
// Safety rule: missing or unclear data never turns into "no listed match".

import { ALLERGEN_BY_ID, NON_WHEAT_GLUTEN_TERMS } from './allergens.js';

export const VERDICT = {
  CONTAINS: 'contains',
  MAY: 'may',
  UNKNOWN: 'unknown',
  NO_MATCH: 'nomatch',
};

// ---------- text helpers ----------

export function normalizeText(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_*•·]/g, ' ') // OFF marks allergens like _milk_
    .replace(/['’‘`´]/g, ' ')
    .replace(/[-‐‑–—]/g, ' ')
    .replace(/[^\S\n]+/g, ' ');
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function blankOut(text, re) {
  return text.replace(re, (m, pre = '', body = '') => {
    if (typeof pre !== 'string') return ' '.repeat(m.length);
    return pre + ' '.repeat(m.length - pre.length);
  });
}

// Remove claims like "gluten free", "nut free facility", "free from milk",
// "does not contain peanuts". Replaced with spaces so positions stay the same.
function removeNegativeClaims(text) {
  let t = text;
  t = blankOut(t, /(^|[^a-z])(?:free (?:from|of)|does not contain|doesn t contain|do not contain|contains no)\b[^.!;\n]*/g);
  t = blankOut(t, /(^|[^a-z])[a-z]+ free(?=$|[^a-z])/g);
  return t;
}

const TRACE_RE = new RegExp(
  [
    'may contain',
    'may also contain',
    'may include',
    'may be present',
    'traces? of',
    'contains? traces',
    'trace amounts?',
    'manufactured (?:in|on) (?:a |the )?(?:facility|plant|shared|equipment|same|factory)',
    '(?:made|produced|processed|packaged|packed|prepared) (?:in|on) (?:a |the )?(?:facility|plant|shared|equipment|same|factory|kitchen)',
    '(?:shared|same) (?:equipment|facility|line|production)',
    'cross contact',
    'cross contamination',
    'may have come into contact',
    '(?:that|which) also (?:handles|processes|uses|packages|makes|produces)',
  ].join('|'),
  'g',
);

// Find where a sentence ends: . ! ; or newline (a "." between digits, like 0.5, doesn't count).
function sentenceEnd(text, from) {
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === '!' || c === ';' || c === '\n') return i;
    if (c === '.' && !(/\d/.test(text[i - 1] || '') && /\d/.test(text[i + 1] || ''))) return i;
  }
  return text.length;
}

// Split ingredient text into the main part and the "may contain" statements.
// Both returned strings have the same length as the input (other part blanked).
export function splitTraceStatements(text) {
  const isTrace = new Array(text.length).fill(false);
  TRACE_RE.lastIndex = 0;
  let m;
  while ((m = TRACE_RE.exec(text))) {
    const end = sentenceEnd(text, m.index + m[0].length);
    for (let i = m.index; i < end; i++) isTrace[i] = true;
  }
  let main = '';
  let traces = '';
  for (let i = 0; i < text.length; i++) {
    if (isTrace[i]) {
      main += ' ';
      traces += text[i];
    } else {
      main += text[i];
      traces += text[i] === '\n' ? '\n' : ' ';
    }
  }
  return { main, traces, hasTraceStatement: isTrace.some(Boolean) };
}

function precededBy(base, index, words) {
  if (!words || !words.length) return false;
  const before = base.slice(0, index);
  const two = before.match(/([a-z]+) ([a-z]+) $/);
  const one = before.match(/([a-z]+) $/);
  const set = new Set(words);
  if (one && set.has(one[1])) return true;
  if (two && set.has(`${two[1]} ${two[2]}`)) return true;
  return false;
}

// Return the distinct terms found in `text`. `base` is the unmasked text used
// to look at the words in front of a match (e.g. "coconut" before "milk").
export function findTerms(text, base, terms, notAfter = {}) {
  const found = [];
  for (const term of terms) {
    const t = normalizeText(term).trim();
    if (!t) continue;
    const re = new RegExp(`(^|[^a-z0-9])(${escapeRe(t)})(?:s|es)?(?=$|[^a-z0-9])`, 'g');
    let m;
    while ((m = re.exec(text))) {
      const start = m.index + m[1].length;
      if (!precededBy(base, start, notAfter[term])) {
        found.push(term);
        break;
      }
      re.lastIndex = start + 1;
    }
  }
  return [...new Set(found)];
}

function applyExcludes(text, phrases = []) {
  let t = text;
  for (const p of phrases) {
    const n = normalizeText(p).trim();
    if (!n) continue;
    t = blankOut(t, new RegExp(`(^|[^a-z0-9])${escapeRe(n)}(?:s|es)?(?=$|[^a-z0-9])`, 'g'));
  }
  return t;
}

function tagName(tag) {
  const m = String(tag).match(/^([a-z]{2,3}):(.*)$/i);
  if (m && m[1].toLowerCase() !== 'en') return null; // a tag in another language
  return normalizeText((m ? m[2] : tag).replace(/-/g, ' ')).trim();
}

function lowerTags(tags) {
  return (Array.isArray(tags) ? tags : []).map((t) => String(t).toLowerCase());
}

function quoteList(terms) {
  return terms.map((t) => `“${t}”`).join(', ');
}

// ---------- product data helpers ----------

// Common words in English ingredient lists. Used to check that a list really is
// English: OFF data sometimes has another language in the "_en" field, or a
// wrong language code (e.g. an English list on a product marked "la").
const ENGLISH_WORDS = new Set(
  ('and or of with contains less than water sugar salt oil flour milk natural flavor flavour flavors flavours '
  + 'acid corn starch syrup wheat soy lecithin color colour colors vitamin powder extract juice cream cheese butter '
  + 'egg eggs whole grain grains rice cane sea yeast baking soda sodium citric vegetable palm sunflower canola cocoa '
  + 'chocolate vanilla spices spice garlic onion onions tomato tomatoes dried modified protein concentrate gum xanthan '
  + 'guar pectin honey organic enriched niacin iron folic riboflavin thiamine thiamin mononitrate reduced potassium '
  + 'calcium phosphate chloride sulfate carbonate may contain made from peanuts peanut almonds nuts beans peas lemon '
  + 'orange apple fruit pepper vinegar mustard seeds seed fat nonfat skim dry roasted ground artificial preservative '
  + 'preserve freshness added mixed tocopherols beef chicken pork fish meat broth stock carrots potatoes celery '
  + 'parsley cinnamon caramel dextrose maltodextrin glucose fructose high brown white unbleached bleached cultures '
  + 'enzymes emulsifier thickener stabilizer acidity regulator raising agent agents glycerin lactic ascorbic malic '
  + 'ingredients oats rolled cultured pasteurized natural sauce mix filling coating wheat peanut chips bran malt '
  + 'the an to for as in is by on at not no this that product facility processes also equipment other including '
  + 'hazelnuts hazelnut almond walnuts walnut cashews pecans pistachios coconut nutmeg squash paprika turmeric ginger '
  + 'cumin oregano basil thyme rosemary sage dill cilantro mint lime berries strawberries blueberries raspberries '
  + 'cherries grapes raisins dates figs banana bananas mango pineapple peach pear apples oranges lemons carrot potato '
  + 'peppers jalapeno chili chilli spinach kale cabbage broccoli mushrooms olives olive avocado sesame tahini whey '
  + 'casein lactose yogurt buttermilk shrimp crab salmon tuna anchovies turkey ham bacon sausage gelatin collagen '
  + 'egg yolks whites albumen mayonnaise mustard ketchup soybean soybeans tofu almonds pecan cashew pistachio '
  + 'barley rye spelt semolina durum quinoa millet sorghum buckwheat tapioca cassava potato arrowroot pea lentils '
  + 'chickpeas beans black kidney navy pinto green red yellow blue sweet sour hot smoked cured fresh frozen '
  + 'concentrated sweetener sucralose stevia aspartame erythritol sorbitol xylitol monk extractives smoke '
  + 'antioxidant antioxidants rosemary bha bht edta disodium monosodium glutamate inosinate guanylate yeast '
  + 'leavening bicarbonate pyrophosphate aluminum ammonium magnesium zinc oxide copper selenium iodide iodized '
  + 'cellulose carrageenan agar locust bean carob annatto beta carotene paprika oleoresin titanium dioxide lake '
  + 'caramel brine juices puree paste flakes crumbs bits pieces chunks sliced diced chopped minced')
    .split(/\s+/),
);

// True if the text reads as an English ingredient list. The product's language
// code is NOT trusted on its own: real OFF products marked "en" have French or
// Spanish lists (and then no allergen tags either).
export function looksEnglish(text) {
  const t = String(text || '');
  const letters = t.match(/\p{L}/gu) || [];
  if (!letters.length) return false;
  // Lots of accented letters: not English.
  const nonAscii = letters.filter((c) => c.charCodeAt(0) > 127).length;
  if (nonAscii / letters.length > 0.05) return false;
  // Enough common English ingredient words.
  const words = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z]+/g) || [];
  const hits = words.filter((w) => ENGLISH_WORDS.has(w)).length;
  if (words.length < 4) return hits > 0;
  return hits / words.length >= 0.2;
}

export function getIngredientText(product) {
  const en = String(product.ingredients_text_en || '').trim();
  const any = String(product.ingredients_text || '').trim();
  if (en && looksEnglish(en)) return { text: en, english: true };
  if (any && looksEnglish(any)) return { text: any, english: true };
  const text = en || any;
  return { text, english: false };
}

export function dataIssues(product) {
  const issues = [];
  const { text, english } = getIngredientText(product);
  const states = lowerTags(product.states_tags);
  if (!text) {
    issues.push({ code: 'no-ingredients', message: 'There is no ingredient list for this product in Open Food Facts.' });
  } else if (!english) {
    issues.push({
      code: 'not-english',
      message: "The ingredient list isn't in English, so ingredient names could not be checked reliably.",
    });
  }
  if (text && states.includes('en:ingredients-to-be-completed')) {
    issues.push({ code: 'incomplete', message: 'Open Food Facts marks the ingredient list as incomplete.' });
  }
  return issues;
}

// ---------- selection helpers ----------

// selection = { selected: ['peanuts', 'milk', ...], custom: [{ id, name, aliases: [] }] }
export function buildDefinitions(selection) {
  const defs = [];
  for (const id of selection?.selected || []) {
    const d = ALLERGEN_BY_ID[id];
    if (d) defs.push(d);
  }
  for (const c of selection?.custom || []) {
    const name = String(c.name || '').trim();
    if (!name) continue;
    const aliases = (c.aliases || []).map((a) => String(a).trim()).filter(Boolean);
    defs.push({ id: `custom:${c.id || name}`, label: name, custom: true, offTags: [], terms: [name, ...aliases] });
  }
  return defs;
}

// ---------- main analysis ----------

export function analyzeProduct(product, selection) {
  const defs = buildDefinitions(selection);
  const allergenTags = lowerTags(product.allergens_tags);
  const traceTags = lowerTags(product.traces_tags);
  const { text: rawText } = getIngredientText(product);
  const issues = dataIssues(product);

  const base = normalizeText(rawText);
  const cleaned = removeNegativeClaims(base);
  const { main, traces, hasTraceStatement } = splitTraceStatements(cleaned);

  const contains = [];
  const mayContain = [];

  for (const def of defs) {
    const containsReasons = [];
    const mayReasons = [];
    const excludedMain = applyExcludes(main, def.excludes);
    const excludedTraces = applyExcludes(traces, def.excludes);

    // 1. Declared allergen tags and 2. trace tags.
    if (!def.custom) {
      if (def.offTags.some((t) => allergenTags.includes(t))) containsReasons.push('Listed in the product’s allergens.');
      if (def.offTags.some((t) => traceTags.includes(t))) mayReasons.push('Listed as a possible trace.');
    }
    // Tags that aren't in the taxonomy keep their own wording (e.g. "en:corn"),
    // so also check the tag names against the terms. This is the only tag check
    // custom ingredients get.
    const tagHits = (tags) =>
      tags.some((tag) => {
        const n = tagName(tag);
        return n && findTerms(n, n, def.terms, def.notAfter).length > 0;
      });
    if (!containsReasons.length && tagHits(allergenTags)) containsReasons.push('Listed in the product’s allergens.');
    if (!mayReasons.length && tagHits(traceTags)) mayReasons.push('Listed as a possible trace.');

    // 3. Ingredient text.
    const mainHits = findTerms(excludedMain, base, def.terms, def.notAfter);
    if (mainHits.length) containsReasons.push(`Ingredients include ${quoteList(mainHits)}.`);
    const traceHits = findTerms(excludedTraces, base, def.terms, def.notAfter);
    if (traceHits.length) mayReasons.push(`The label says it may contain ${quoteList(traceHits)}.`);
    if (def.mayTerms) {
      const soft = findTerms(excludedMain, base, def.mayTerms, def.notAfter);
      if (soft.length) {
        mayReasons.push(`Ingredients include ${quoteList(soft)}${def.mayReason ? ` (${def.mayReason})` : ''}.`);
      }
    }

    // Wheat versus gluten: OFF groups wheat under en:gluten.
    if (def.id === 'wheat' && !containsReasons.length) {
      if (allergenTags.includes('en:gluten')) {
        const explained = base && findTerms(main, base, NON_WHEAT_GLUTEN_TERMS).length > 0;
        if (!explained) {
          mayReasons.push('Listed as containing gluten, and the ingredients don’t show which grain. It may be wheat.');
        }
      }
      if (traceTags.includes('en:gluten') && !traceHits.length) {
        const explained = base && findTerms(traces, base, NON_WHEAT_GLUTEN_TERMS).length > 0;
        if (!explained) mayReasons.push('Listed as possibly containing gluten, which may be wheat.');
      }
    }

    const entry = { id: def.id, label: def.label, custom: !!def.custom };
    if (containsReasons.length) {
      contains.push({ ...entry, reasons: containsReasons });
    } else if (mayReasons.length) {
      mayContain.push({ ...entry, reasons: [...new Set(mayReasons)] });
    }
  }

  let verdict = VERDICT.NO_MATCH;
  if (contains.length) verdict = VERDICT.CONTAINS;
  else if (mayContain.length) verdict = VERDICT.MAY;
  else if (issues.length) verdict = VERDICT.UNKNOWN;

  return {
    verdict,
    contains,
    mayContain,
    issues,
    tracesListed: traceTags.length > 0 || hasTraceStatement,
    hasCustom: defs.some((d) => d.custom),
  };
}
