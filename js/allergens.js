// Allergen definitions used by the matcher.
//
// How Open Food Facts (OFF) tags allergens, checked against the OFF allergens
// taxonomy (taxonomies/allergens.txt, Dec 2026):
//   en:peanuts, en:nuts (tree nuts), en:eggs, en:milk, en:soybeans, en:fish,
//   en:crustaceans, en:molluscs, en:sesame-seeds, en:gluten.
//   There is NO separate wheat tag: wheat, barley, rye, oats and spelt are all
//   synonyms of en:gluten. So "wheat" is decided from the ingredient text, and
//   a bare en:gluten tag with no visible grain is reported as "may contain wheat".
//   Coconut is not a tree nut in OFF (and not in current FDA guidance).
//
// All terms are written in normalized form: lowercase, no accents, hyphens and
// apostrophes turned into spaces (see normalizeText in matcher.js).
// A trailing "s" or "es" is always allowed, so "egg" also matches "eggs".

// Words that, right before "flour", mean the flour is NOT wheat.
const NON_WHEAT_FLOUR_QUALIFIERS = [
  'rice', 'brown rice', 'white rice', 'sweet rice', 'glutinous rice', 'almond', 'coconut',
  'corn', 'maize', 'potato', 'sweet potato', 'tapioca', 'cassava', 'chickpea', 'garbanzo',
  'garbanzo bean', 'gram', 'besan', 'soy', 'soya', 'soybean', 'oat', 'sorghum', 'buckwheat',
  'quinoa', 'millet', 'amaranth', 'teff', 'arrowroot', 'banana', 'plantain', 'pea', 'lentil',
  'bean', 'fava', 'fava bean', 'black bean', 'white bean', 'navy bean', 'mung bean', 'peanut',
  'sesame', 'hemp', 'flax', 'flaxseed', 'chestnut', 'water chestnut', 'hazelnut', 'cashew',
  'pecan', 'walnut', 'pistachio', 'macadamia', 'sunflower', 'sunflower seed', 'pumpkin seed',
  'carob', 'cricket', 'masa', 'barley', 'malted barley', 'rye', 'lupin', 'mesquite', 'acorn',
  'tiger nut', 'tigernut', 'yam', 'konjac', 'psyllium', 'urad', 'cauliflower', 'apple',
  'grape seed', 'seed', 'nut', 'fish', 'gluten free', 'wheat free', 'grain free',
];

// Terms that mean wheat. Also used for gluten.
const WHEAT_TERMS = [
  'wheat', 'flour', 'semolina', 'durum', 'spelt', 'farro', 'einkorn', 'emmer', 'kamut',
  'khorasan', 'triticale', 'bulgur', 'bulghur', 'couscous', 'seitan', 'farina', 'graham',
  'freekeh', 'atta', 'maida', 'panko', 'breadcrumb', 'bread crumb', 'cracker meal', 'matzo',
  'matzah', 'matzoh', 'soy sauce', 'shoyu', 'wheat starch', 'wheat germ', 'wheat gluten',
];

const WHEAT_NOT_AFTER = {
  flour: NON_WHEAT_FLOUR_QUALIFIERS,
  'soy sauce': ['gluten free', 'wheat free'],
  shoyu: ['gluten free', 'wheat free'],
  breadcrumb: ['gluten free'],
  'bread crumb': ['gluten free'],
  panko: ['gluten free'],
  couscous: ['gluten free', 'pearl corn', 'corn', 'rice', 'quinoa'],
};

// Grains other than wheat that explain an en:gluten tag.
export const NON_WHEAT_GLUTEN_TERMS = ['barley', 'rye', 'malt', 'malted', 'oat', 'oatmeal'];

const PLANT_MILK_QUALIFIERS = [
  'coconut', 'almond', 'oat', 'soy', 'soya', 'rice', 'cashew', 'hemp', 'pea', 'macadamia',
  'hazelnut', 'flax', 'quinoa', 'walnut', 'pistachio', 'plant', 'plant based', 'vegan',
];

const NON_DAIRY_BUTTER_QUALIFIERS = [
  'peanut', 'cocoa', 'cacao', 'shea', 'nut', 'almond', 'cashew', 'sunflower', 'sunflower seed',
  'seed', 'apple', 'soy', 'soy nut', 'mango', 'illipe', 'kokum', 'sal', 'pumpkin seed',
  'hazelnut', 'pistachio', 'walnut', 'pecan', 'macadamia', 'coconut', 'vegan', 'plant',
  'plant based', 'sesame', 'tahini', 'cookie', 'nut and seed',
];

export const ALLERGENS = [
  {
    id: 'peanuts',
    label: 'Peanuts',
    offTags: ['en:peanuts'],
    terms: ['peanut', 'groundnut', 'ground nut', 'arachis', 'monkey nut', 'beer nut', 'goober'],
  },
  {
    id: 'treeNuts',
    label: 'Tree nuts',
    offTags: ['en:nuts'],
    terms: [
      'tree nut', 'nut', 'almond', 'brazil nut', 'cashew', 'chestnut', 'hazelnut', 'filbert',
      'macadamia', 'pecan', 'pistachio', 'walnut', 'pine nut', 'pinon', 'pignoli', 'pignolia',
      'hickory nut', 'beechnut', 'queensland nut', 'praline', 'marzipan', 'gianduja',
      'frangipane', 'nut butter', 'nut oil', 'nut meal', 'nut paste', 'nutella',
    ],
    mayTerms: ['nougat'],
    notAfter: {
      nut: ['ground', 'beer', 'monkey', 'tiger', 'pea', 'soy', 'cola', 'kola', 'betel'],
      chestnut: ['water', 'horse'],
    },
    excludes: ['water chestnut', 'tiger nut', 'tigernut', 'nut free'],
  },
  {
    id: 'eggs',
    label: 'Eggs',
    offTags: ['en:eggs'],
    terms: [
      'egg', 'egg white', 'egg yolk', 'yolk', 'albumin', 'albumen', 'ovalbumin', 'ovomucoid',
      'ovomucin', 'ovovitellin', 'ovotransferrin', 'livetin', 'lysozyme', 'mayonnaise',
      'meringue', 'eggnog',
    ],
    excludes: ['egg plant'],
  },
  {
    id: 'milk',
    label: 'Milk',
    offTags: ['en:milk'],
    terms: [
      'milk', 'dairy', 'butter', 'buttermilk', 'butterfat', 'butter oil', 'butterscotch',
      'cream', 'cheese', 'whey', 'casein', 'caseinate', 'lactose', 'lactalbumin',
      'lactoglobulin', 'lactoferrin', 'ghee', 'curd', 'yogurt', 'yoghurt', 'kefir', 'custard',
      'milkfat', 'paneer', 'ricotta', 'mascarpone', 'creme fraiche', 'half and half',
      'recaldent', 'quark',
    ],
    notAfter: {
      milk: PLANT_MILK_QUALIFIERS,
      butter: NON_DAIRY_BUTTER_QUALIFIERS,
      cream: ['coconut', 'cashew', 'oat', 'soy', 'vegan', 'plant based'],
      cheese: ['vegan', 'cashew', 'plant based'],
      yogurt: ['coconut', 'soy', 'almond', 'oat', 'cashew', 'plant based', 'vegan'],
      yoghurt: ['coconut', 'soy', 'almond', 'oat', 'cashew', 'plant based', 'vegan'],
      curd: ['bean', 'soy', 'soybean'],
    },
    excludes: ['cream of tartar', 'cream of coconut', 'butter bean', 'milk thistle', 'milkweed', 'non dairy', 'nondairy'],
  },
  {
    id: 'wheat',
    label: 'Wheat',
    hint: 'Including flour',
    offTags: ['en:wheat'], // not used by OFF today (wheat is grouped under en:gluten); kept in case it appears
    terms: WHEAT_TERMS,
    notAfter: WHEAT_NOT_AFTER,
  },
  {
    id: 'gluten',
    label: 'Gluten',
    hint: 'Wheat, barley and rye',
    offTags: ['en:gluten'],
    terms: [...WHEAT_TERMS, 'gluten', 'barley', 'rye', 'malt', 'malted', 'malt extract', 'malt vinegar'],
    mayTerms: ['oat', 'oatmeal'],
    mayReason: 'oats are often grown or processed with gluten grains',
    notAfter: {
      ...WHEAT_NOT_AFTER,
      oat: ['gluten free', 'certified gluten free'],
      oatmeal: ['gluten free', 'certified gluten free'],
    },
  },
  {
    id: 'soy',
    label: 'Soy',
    offTags: ['en:soybeans'],
    terms: [
      'soy', 'soya', 'soja', 'soybean', 'soy bean', 'soya bean', 'edamame', 'tofu', 'tempeh',
      'miso', 'natto', 'bean curd', 'tvp', 'textured vegetable protein', 'shoyu', 'tamari',
      'yuba', 'okara', 'kinako',
    ],
    mayTerms: ['lecithin'],
    mayReason: 'lecithin is often made from soy',
    notAfter: {
      lecithin: ['sunflower', 'canola', 'rapeseed', 'egg', 'egg yolk', 'rice'],
    },
  },
  {
    id: 'fish',
    label: 'Fish',
    offTags: ['en:fish'],
    terms: [
      'fish', 'anchovy', 'anchovies', 'cod', 'codfish', 'salmon', 'tuna', 'tilapia', 'pollock',
      'pollack', 'haddock', 'halibut', 'sardine', 'mackerel', 'herring', 'trout', 'catfish',
      'swordfish', 'mahi mahi', 'snapper', 'flounder', 'carp', 'perch', 'hake', 'whitefish',
      'basa', 'pangasius', 'swai', 'grouper', 'turbot', 'bonito', 'eel', 'roe', 'caviar',
      'surimi', 'fish sauce', 'fish oil', 'fish gelatin', 'worcestershire', 'menhaden',
      'pilchard', 'sprat', 'smelt', 'monkfish', 'barramundi', 'cod liver oil',
    ],
  },
  {
    id: 'shellfish',
    label: 'Shellfish',
    offTags: ['en:crustaceans', 'en:molluscs'],
    terms: [
      'shellfish', 'shrimp', 'prawn', 'crab', 'crabmeat', 'lobster', 'crayfish', 'crawfish',
      'langoustine', 'langostino', 'krill', 'scampi', 'clam', 'mussel', 'oyster', 'scallop',
      'squid', 'calamari', 'octopus', 'cuttlefish', 'snail', 'escargot', 'abalone', 'cockle',
      'whelk', 'conch', 'sea urchin', 'crustacean', 'crustacea', 'mollusc', 'mollusk',
      'oyster sauce',
    ],
    excludes: ['crab apple', 'crabapple', 'oyster mushroom', 'oyster cracker', 'oyster plant'],
  },
  {
    id: 'sesame',
    label: 'Sesame',
    offTags: ['en:sesame-seeds'],
    terms: ['sesame', 'tahini', 'tahina', 'benne', 'gingelly', 'gomasio', 'halvah', 'halva', 'sesamol', 'sesamum'],
    mayTerms: ['zaatar', 'za atar'],
    mayReason: "za'atar often contains sesame",
  },
];

export const ALLERGEN_BY_ID = Object.fromEntries(ALLERGENS.map((a) => [a.id, a]));

// "All nuts" is a shortcut in the picker that turns on both of these.
export const ALL_NUTS = ['peanuts', 'treeNuts'];
