import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeProduct, VERDICT, splitTraceStatements, normalizeText } from '../js/matcher.js';

// A product with a complete English ingredient list.
function product(overrides = {}) {
  return {
    code: '0000000000000',
    product_name: 'Test product',
    brands: 'Test brand',
    allergens_tags: [],
    traces_tags: [],
    ingredients_text_en: 'Water, sugar, salt.',
    lang: 'en',
    states_tags: ['en:ingredients-completed'],
    ...overrides,
  };
}

const pick = (...selected) => ({ selected, custom: [] });
const ids = (list) => list.map((x) => x.id).sort();

describe('contains', () => {
  test('declared allergen tag', () => {
    const r = analyzeProduct(product({ allergens_tags: ['en:peanuts'] }), pick('peanuts'));
    assert.equal(r.verdict, VERDICT.CONTAINS);
    assert.deepEqual(ids(r.contains), ['peanuts']);
  });

  test('ingredient text only, no tags', () => {
    const r = analyzeProduct(product({ ingredients_text_en: 'Sugar, roasted peanuts, salt' }), pick('peanuts'));
    assert.equal(r.verdict, VERDICT.CONTAINS);
  });

  test('egg synonyms: albumin, ovalbumin, mayonnaise', () => {
    for (const ing of ['Water, albumin', 'ovalbumin, sugar', 'Mayonnaise (oil, vinegar)', 'EGG YOLKS']) {
      const r = analyzeProduct(product({ ingredients_text_en: ing }), pick('eggs'));
      assert.equal(r.verdict, VERDICT.CONTAINS, ing);
    }
  });

  test('milk synonyms: casein, whey, sodium caseinate, lactose, ghee', () => {
    for (const ing of ['casein', 'Whey protein concentrate', 'sodium caseinate', 'lactose', 'ghee', 'butter', 'nonfat dry milk']) {
      const r = analyzeProduct(product({ ingredients_text_en: `Sugar, ${ing}, salt` }), pick('milk'));
      assert.equal(r.verdict, VERDICT.CONTAINS, ing);
    }
  });

  test('OFF allergen markup like _milk_ is understood', () => {
    const r = analyzeProduct(product({ ingredients_text_en: 'Sugar, skimmed _milk_ powder' }), pick('milk'));
    assert.equal(r.verdict, VERDICT.CONTAINS);
  });

  test('shellfish covers crustacean and mollusc tags', () => {
    assert.equal(analyzeProduct(product({ allergens_tags: ['en:crustaceans'] }), pick('shellfish')).verdict, VERDICT.CONTAINS);
    assert.equal(analyzeProduct(product({ allergens_tags: ['en:molluscs'] }), pick('shellfish')).verdict, VERDICT.CONTAINS);
  });

  test('sesame from tahini, soy from tofu, fish from anchovies', () => {
    assert.equal(analyzeProduct(product({ ingredients_text_en: 'chickpeas, tahini' }), pick('sesame')).verdict, VERDICT.CONTAINS);
    assert.equal(analyzeProduct(product({ ingredients_text_en: 'tofu, water' }), pick('soy')).verdict, VERDICT.CONTAINS);
    assert.equal(analyzeProduct(product({ ingredients_text_en: 'olive oil, anchovies' }), pick('fish')).verdict, VERDICT.CONTAINS);
  });

  test('tree nut tag en:nuts and almond text', () => {
    assert.equal(analyzeProduct(product({ allergens_tags: ['en:nuts'] }), pick('treeNuts')).verdict, VERDICT.CONTAINS);
    assert.equal(analyzeProduct(product({ ingredients_text_en: 'Sugar, almonds' }), pick('treeNuts')).verdict, VERDICT.CONTAINS);
  });

  test('only picked allergens are reported', () => {
    const r = analyzeProduct(
      product({ allergens_tags: ['en:milk', 'en:soybeans', 'en:peanuts'], ingredients_text_en: 'milk, soy lecithin, peanuts' }),
      pick('milk'),
    );
    assert.deepEqual(ids(r.contains), ['milk']);
    assert.deepEqual(r.mayContain, []);
  });
});

describe('may contain', () => {
  test('trace tag: peanuts in frozen orange chicken', () => {
    const r = analyzeProduct(
      product({
        product_name: 'Orange chicken',
        ingredients_text_en: 'Chicken, wheat flour, sugar, orange juice concentrate, soybean oil.',
        allergens_tags: ['en:gluten', 'en:soybeans'],
        traces_tags: ['en:peanuts'],
      }),
      pick('peanuts'),
    );
    assert.equal(r.verdict, VERDICT.MAY);
    assert.deepEqual(ids(r.mayContain), ['peanuts']);
    assert.deepEqual(r.contains, []);
  });

  test('"may contain" sentence in the ingredient text', () => {
    const r = analyzeProduct(
      product({ ingredients_text_en: 'Oats, sugar, salt. May contain tree nuts and milk.' }),
      pick('treeNuts', 'milk'),
    );
    assert.equal(r.verdict, VERDICT.MAY);
    assert.deepEqual(ids(r.mayContain), ['milk', 'treeNuts']);
  });

  test('"made in a facility that also processes" counts as may contain', () => {
    const r = analyzeProduct(
      product({ ingredients_text_en: 'Rice, salt. Made in a facility that also processes peanuts.' }),
      pick('peanuts'),
    );
    assert.equal(r.verdict, VERDICT.MAY);
  });

  test('tracesListed is false when no traces are given', () => {
    const r = analyzeProduct(product(), pick('peanuts'));
    assert.equal(r.tracesListed, false);
  });
});

describe('both', () => {
  test('one allergen contained, another as a trace', () => {
    const r = analyzeProduct(
      product({ allergens_tags: ['en:milk'], traces_tags: ['en:nuts'], ingredients_text_en: 'Sugar, milk, cocoa' }),
      pick('milk', 'treeNuts'),
    );
    assert.equal(r.verdict, VERDICT.CONTAINS);
    assert.deepEqual(ids(r.contains), ['milk']);
    assert.deepEqual(ids(r.mayContain), ['treeNuts']);
  });

  test('an allergen that is contained is not also listed as may contain', () => {
    const r = analyzeProduct(
      product({ allergens_tags: ['en:milk'], traces_tags: ['en:milk'], ingredients_text_en: 'milk' }),
      pick('milk'),
    );
    assert.deepEqual(ids(r.contains), ['milk']);
    assert.deepEqual(r.mayContain, []);
  });
});

describe('unknown / incomplete data', () => {
  test('no ingredient text and no tags -> unknown, never no-match', () => {
    const r = analyzeProduct(product({ ingredients_text_en: '', ingredients_text: '' }), pick('milk'));
    assert.equal(r.verdict, VERDICT.UNKNOWN);
    assert.ok(r.issues.some((i) => i.code === 'no-ingredients'));
  });

  test('ingredients marked to be completed -> unknown', () => {
    const r = analyzeProduct(product({ states_tags: ['en:ingredients-to-be-completed'] }), pick('milk'));
    assert.equal(r.verdict, VERDICT.UNKNOWN);
  });

  test('non-English ingredient list -> unknown', () => {
    const r = analyzeProduct(
      product({ ingredients_text_en: '', ingredients_text: 'Eau, sucre, sel', lang: 'fr' }),
      pick('milk'),
    );
    assert.equal(r.verdict, VERDICT.UNKNOWN);
    assert.ok(r.issues.some((i) => i.code === 'not-english'));
  });

  test('another language stored in the _en field is caught (real OFF case)', () => {
    const r = analyzeProduct(
      product({
        lang: 'sk',
        ingredients_text_en:
          'pšeničná múka, pitná voda, cukor, rastlinný olej repkový, droždie, vaječná melanž. Výrobok môže obsahovať arašidy.',
      }),
      pick('wheat', 'eggs', 'peanuts'),
    );
    assert.equal(r.verdict, VERDICT.UNKNOWN);
    assert.ok(r.issues.some((i) => i.code === 'not-english'));
  });

  test('French list on a product wrongly marked English is caught (real OFF case)', () => {
    const r = analyzeProduct(
      product({
        lang: 'en',
        ingredients_text_en:
          'sucre de canne brut, noisettes (16%), huile de tournesol, cacao maigre en poudre (7,5 %), lait écrémé en poudre, beurre de karité, émulsifiant : lécithines.',
      }),
      pick('treeNuts', 'milk'),
    );
    assert.equal(r.verdict, VERDICT.UNKNOWN);
  });

  test('Spanish list on a product wrongly marked English is caught (real OFF case)', () => {
    const r = analyzeProduct(
      product({
        lang: 'en',
        ingredients_text_en: '',
        ingredients_text:
          'Azúcar, aceite vegetal refinado (nabina, palma), cacao desgrasado (6,5%), leche desnatada en polvo, suero de leche en polvo, avellanas 4%, emulgente: lecitinas, aroma. Puede contener cacahuetes y otros frutos secos.',
      }),
      pick('treeNuts', 'milk', 'peanuts'),
    );
    assert.equal(r.verdict, VERDICT.UNKNOWN);
  });

  test('French text without accents in the _en field is caught', () => {
    const r = analyzeProduct(product({ lang: 'fr', ingredients_text_en: 'eau, sucre, sel, farine de ble, levure' }), pick('wheat'));
    assert.equal(r.verdict, VERDICT.UNKNOWN);
  });

  test('English list on a product with a wrong language code is accepted (real OFF case: Cheerios, lang "la")', () => {
    const r = analyzeProduct(
      product({
        lang: 'la',
        ingredients_text_en: '',
        ingredients_text: 'Whole grain oats, corn starch, sugar, salt, tripotassium phosphate, vitamin e (mixed tocopherols) added to preserve freshness',
      }),
      pick('milk'),
    );
    assert.equal(r.verdict, VERDICT.NO_MATCH);
  });

  test('match plus incomplete data shows both the match and the issue', () => {
    const r = analyzeProduct(
      product({ ingredients_text_en: '', ingredients_text: '', allergens_tags: ['en:milk'] }),
      pick('milk'),
    );
    assert.equal(r.verdict, VERDICT.CONTAINS);
    assert.ok(r.issues.length > 0);
  });

  test('ingredients_text used when lang is en and there is no _en field', () => {
    const r = analyzeProduct(product({ ingredients_text_en: '', ingredients_text: 'milk', lang: 'en' }), pick('milk'));
    assert.equal(r.verdict, VERDICT.CONTAINS);
    assert.deepEqual(r.issues, []);
  });
});

describe('no listed match', () => {
  test('complete data and nothing matches', () => {
    const r = analyzeProduct(product({ allergens_tags: ['en:soybeans'], ingredients_text_en: 'Water, soy protein' }), pick('peanuts', 'milk'));
    assert.equal(r.verdict, VERDICT.NO_MATCH);
    assert.deepEqual(r.contains, []);
    assert.deepEqual(r.mayContain, []);
    assert.deepEqual(r.issues, []);
  });
});

describe('custom ingredients', () => {
  const custom = (name, aliases = []) => ({ selected: [], custom: [{ id: 'c1', name, aliases }] });

  test('matches the name', () => {
    const r = analyzeProduct(product({ ingredients_text_en: 'Water, corn syrup, salt' }), custom('corn'));
    assert.equal(r.verdict, VERDICT.CONTAINS);
    assert.equal(r.contains[0].label, 'corn');
    assert.equal(r.hasCustom, true);
  });

  test('matches an alias', () => {
    const r = analyzeProduct(product({ ingredients_text_en: 'Water, maize starch' }), custom('corn', ['maize']));
    assert.equal(r.verdict, VERDICT.CONTAINS);
  });

  test('matches in a may-contain sentence', () => {
    const r = analyzeProduct(product({ ingredients_text_en: 'Rice. May contain mustard.' }), custom('mustard'));
    assert.equal(r.verdict, VERDICT.MAY);
  });

  test('matches a non-taxonomy allergen tag like en:Corn', () => {
    const r = analyzeProduct(product({ allergens_tags: ['en:Corn'] }), custom('corn'));
    assert.equal(r.verdict, VERDICT.CONTAINS);
  });

  test('does not match inside another word', () => {
    const r = analyzeProduct(product({ ingredients_text_en: 'Popcorn kernels, salt' }), custom('corn'));
    assert.equal(r.verdict, VERDICT.NO_MATCH);
  });
});

describe('wheat versus gluten', () => {
  test('wheat flour -> contains wheat and contains gluten', () => {
    const p = product({ ingredients_text_en: 'Wheat flour, water, yeast', allergens_tags: ['en:gluten'] });
    assert.equal(analyzeProduct(p, pick('wheat')).verdict, VERDICT.CONTAINS);
    assert.equal(analyzeProduct(p, pick('gluten')).verdict, VERDICT.CONTAINS);
  });

  test('plain "enriched flour" counts as wheat', () => {
    const p = product({ ingredients_text_en: 'Enriched flour (niacin, iron), sugar' });
    assert.equal(analyzeProduct(p, pick('wheat')).verdict, VERDICT.CONTAINS);
  });

  test('barley only -> gluten yes, wheat no', () => {
    const p = product({ ingredients_text_en: 'Rice, barley malt extract, salt', allergens_tags: ['en:gluten'] });
    assert.equal(analyzeProduct(p, pick('gluten')).verdict, VERDICT.CONTAINS);
    assert.equal(analyzeProduct(p, pick('wheat')).verdict, VERDICT.NO_MATCH);
  });

  test('rye only -> gluten yes, wheat no', () => {
    const p = product({ ingredients_text_en: 'Whole rye flour, water, salt', allergens_tags: ['en:gluten'] });
    assert.equal(analyzeProduct(p, pick('gluten')).verdict, VERDICT.CONTAINS);
    assert.equal(analyzeProduct(p, pick('wheat')).verdict, VERDICT.NO_MATCH);
  });

  test('gluten tag with no grain visible in the text -> may contain wheat (unclear)', () => {
    const p = product({ ingredients_text_en: 'Water, modified starch, natural flavor', allergens_tags: ['en:gluten'] });
    const r = analyzeProduct(p, pick('wheat'));
    assert.equal(r.verdict, VERDICT.MAY);
    assert.match(r.mayContain[0].reasons.join(' '), /may be wheat/i);
  });

  test('gluten tag with no ingredient text -> may contain wheat plus unknown issue', () => {
    const p = product({ ingredients_text_en: '', ingredients_text: '', allergens_tags: ['en:gluten'] });
    const r = analyzeProduct(p, pick('wheat'));
    assert.equal(r.verdict, VERDICT.MAY);
    assert.ok(r.issues.length > 0);
  });

  test('gluten trace -> may contain wheat', () => {
    const p = product({ ingredients_text_en: 'Rice, salt', traces_tags: ['en:gluten'] });
    assert.equal(analyzeProduct(p, pick('wheat')).verdict, VERDICT.MAY);
    assert.equal(analyzeProduct(p, pick('gluten')).verdict, VERDICT.MAY);
  });

  test('oats -> may contain gluten, not wheat', () => {
    const p = product({ ingredients_text_en: 'Whole grain oats, sugar' });
    assert.equal(analyzeProduct(p, pick('gluten')).verdict, VERDICT.MAY);
    assert.equal(analyzeProduct(p, pick('wheat')).verdict, VERDICT.NO_MATCH);
  });

  test('gluten-free oats -> no gluten match', () => {
    const p = product({ ingredients_text_en: 'Gluten-free oats, sugar' });
    assert.equal(analyzeProduct(p, pick('gluten')).verdict, VERDICT.NO_MATCH);
  });

  test('spelt and semolina are wheat', () => {
    assert.equal(analyzeProduct(product({ ingredients_text_en: 'Spelt flour' }), pick('wheat')).verdict, VERDICT.CONTAINS);
    assert.equal(analyzeProduct(product({ ingredients_text_en: 'Durum semolina' }), pick('wheat')).verdict, VERDICT.CONTAINS);
  });
});

describe('false matches avoided', () => {
  const noMatch = (ing, ...sel) => {
    const r = analyzeProduct(product({ ingredients_text_en: ing }), pick(...sel));
    assert.equal(r.verdict, VERDICT.NO_MATCH, `${ing} should not match ${sel}`);
  };

  test('eggplant is not egg', () => noMatch('Eggplant, olive oil, garlic', 'eggs'));
  test('coconut milk is not milk', () => noMatch('Coconut milk, water, guar gum', 'milk'));
  test('almond milk is not milk (but is tree nut)', () => {
    noMatch('Almond milk (water, almonds)', 'milk');
    assert.equal(analyzeProduct(product({ ingredients_text_en: 'Almond milk (water, almonds)' }), pick('treeNuts')).verdict, VERDICT.CONTAINS);
  });
  test('peanut butter / cocoa butter is not milk', () => noMatch('Peanut butter, cocoa butter, sugar', 'milk'));
  test('peanut butter is peanut', () => {
    assert.equal(analyzeProduct(product({ ingredients_text_en: 'Peanut butter' }), pick('peanuts')).verdict, VERDICT.CONTAINS);
  });
  test('cream of tartar is not milk', () => noMatch('Flour-free mix: cream of tartar, baking soda', 'milk'));
  test('lactic acid is not milk', () => noMatch('Water, lactic acid, sodium stearoyl lactylate', 'milk'));
  test('rice flour / buckwheat is not wheat', () => noMatch('Rice flour, buckwheat flour, tapioca starch', 'wheat'));
  test('buckwheat is not gluten', () => noMatch('Buckwheat groats', 'gluten'));
  test('nutmeg / coconut / butternut is not tree nut', () => noMatch('Nutmeg, coconut, butternut squash', 'treeNuts'));
  test('water chestnut is not tree nut', () => noMatch('Water chestnuts, bamboo shoots', 'treeNuts'));
  test('peanuts are not tree nuts, and tree nuts are not peanuts', () => {
    noMatch('Roasted peanuts, salt', 'treeNuts');
    noMatch('Cashews, almonds', 'peanuts');
  });
  test('shellfish is not fish', () => noMatch('Shrimp, crab', 'fish'));
  test('oyster mushroom is not shellfish', () => noMatch('Oyster mushrooms, rice', 'shellfish'));
  test('maltodextrin is not gluten', () => noMatch('Maltodextrin, corn starch', 'gluten'));
  test('"dairy-free" and "milk free" claims are not milk', () => noMatch('Dairy-free. Water, rice. Milk free.', 'milk'));
  test('"egg free" is not egg', () => noMatch('Egg free pasta: rice, corn', 'eggs'));
  test('sunflower lecithin is not soy', () => noMatch('Sugar, sunflower lecithin', 'soy'));
  test('butter beans are not milk', () => noMatch('Butter beans, water, salt', 'milk'));
});

describe('helpers', () => {
  test('normalizeText strips accents and hyphens', () => {
    assert.equal(normalizeText('Crème-fraîche'), 'creme fraiche');
  });
  test('splitTraceStatements separates the may-contain sentence', () => {
    const t = normalizeText('Sugar, salt. May contain milk. Contains: soy.');
    const { main, traces } = splitTraceStatements(t);
    assert.ok(main.includes('soy'));
    assert.ok(!main.includes('milk'));
    assert.ok(traces.includes('milk'));
  });
});
