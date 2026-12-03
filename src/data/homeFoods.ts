/**
 * Built-in foods for the food diary (Milestone 2).
 *
 * Every value is copied from a published source, never estimated. Values are
 * per 100 g. Home cooking varies (oil, recipe, rice variety), so the app
 * always shows these as approximate.
 *
 * Sources
 * 1. USDA FoodData Central, SR Legacy data set (April 2019), read through
 *    the FDC API on 3 Dec 2026. Each item keeps its FDC ID and the exact USDA
 *    description (check at https://fdc.nal.usda.gov/food-details/<ID>/nutrients).
 *    Serving sizes are USDA's own portion weights.
 * 2. Indian Nutrient Databank (INDB): Vijayakumar A, Dubasi HB, Awasthi A,
 *    Jaacks LM. Development of an Indian Food Composition Database. Curr Dev
 *    Nutr. 2024;8(7):103790. doi:10.1016/j.cdnut.2024.103790. Data file
 *    INDB.xlsx from github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB-
 *    (commit fbdb62b), read on 3 Dec 2026. Values are computed by INDB from
 *    cookbook recipes and IFCT 2017. Each item keeps its INDB recipe code and
 *    name. Serving weight = INDB per-serving energy / per-100 g energy.
 *
 * INDB items were added only when (a) energy matches 4·carbs + 4·protein +
 * 9·fat within 3%, and (b) INDB gives a serving between 90 and 350 g. Many
 * INDB deep-fried items (poori, luchi-style breads, dum aloo, pakora) were
 * left out: their fat values look like the whole frying oil was counted.
 * Plain and vegetable khichdi were left out too (no believable serving).
 *
 * Still missing, add only with a cited source: aloo posto, luchi, muri,
 * chire (plain), khichuri, tea with milk and sugar.
 */

export type HomeFoodSource =
  | { kind: 'usda'; fdcId: number; description: string }
  | { kind: 'indb'; code: string; description: string };

export type HomeFood = {
  /** Stable id stored in food_log_entries.food_ref. Never reuse or change. */
  id: string;
  name: string;
  per100g: { kcal: number; protein: number; carbs: number; fat: number };
  serving: { label: string; grams: number };
  source: HomeFoodSource;
};

export const HOME_FOODS_RETRIEVED_ON = '2026-12-03';

export const USDA_SOURCE_NAME = 'USDA FoodData Central (SR Legacy)';
export const INDB_SOURCE_NAME = 'Indian Nutrient Databank (INDB, 2024)';
export const INDB_URL = 'https://doi.org/10.1016/j.cdnut.2024.103790';

export const homeFoodSourceName = (food: HomeFood) =>
  food.source.kind === 'usda' ? USDA_SOURCE_NAME : INDB_SOURCE_NAME;

export const homeFoodSourceUrl = (food: HomeFood) =>
  food.source.kind === 'usda'
    ? `https://fdc.nal.usda.gov/food-details/${food.source.fdcId}/nutrients`
    : INDB_URL;

/** Text stored with each diary entry (food_log_entries.source_note). */
export const homeFoodSourceNote = (food: HomeFood) =>
  (food.source.kind === 'usda'
    ? `${USDA_SOURCE_NAME}, FDC ID ${food.source.fdcId}: ${food.source.description}`
    : `${INDB_SOURCE_NAME}, recipe ${food.source.code}: ${food.source.description}`
  ).slice(0, 300);

export const HOME_FOODS: HomeFood[] = [
  {
    id: 'rice-white-cooked',
    name: 'Rice, white, cooked (plain)',
    per100g: { kcal: 130, protein: 2.69, carbs: 28.17, fat: 0.28 },
    serving: { label: '1 cup', grams: 158 },
    source: { kind: 'usda', fdcId: 169757, description: 'Rice, white, long-grain, regular, unenriched, cooked without salt' },
  },
  {
    id: 'roti-chapati',
    name: 'Roti / chapati (shop-bought)',
    per100g: { kcal: 297, protein: 11.25, carbs: 46.36, fat: 7.45 },
    serving: { label: '1 piece', grams: 68 },
    source: { kind: 'usda', fdcId: 171844, description: 'Bread, chapati or roti, plain, commercially prepared' },
  },
  {
    id: 'lentils-boiled',
    name: 'Lentils, boiled (plain dal, no oil)',
    per100g: { kcal: 116, protein: 9.02, carbs: 20.13, fat: 0.38 },
    serving: { label: '1 cup', grams: 198 },
    source: { kind: 'usda', fdcId: 172421, description: 'Lentils, mature seeds, cooked, boiled, without salt' },
  },
  {
    id: 'indb-fish-curry-bengali',
    name: 'Bengali fish curry',
    per100g: { kcal: 109.4, protein: 7.26, carbs: 4.42, fat: 7.03 },
    serving: { label: '1 bowl', grams: 310 },
    source: { kind: 'indb', code: 'BFP223', description: 'Bengal fish curry (Bengali machli curry)' },
  },
  {
    id: 'indb-egg-curry',
    name: 'Egg curry',
    per100g: { kcal: 117.5, protein: 5.38, carbs: 4.03, fat: 8.81 },
    serving: { label: '1 bowl', grams: 152 },
    source: { kind: 'indb', code: 'BFP240', description: 'Egg curry (Anda curry)' },
  },
  {
    id: 'indb-chicken-curry',
    name: 'Chicken curry',
    per100g: { kcal: 129.2, protein: 11.79, carbs: 3.38, fat: 7.57 },
    serving: { label: '1 bowl', grams: 248 },
    source: { kind: 'indb', code: 'ASC240', description: 'Chicken curry' },
  },
  {
    id: 'indb-moong-dal',
    name: 'Moong dal (washed, cooked)',
    per100g: { kcal: 50.0, protein: 2.68, carbs: 5.91, fat: 1.68 },
    serving: { label: '1 bowl', grams: 277 },
    source: { kind: 'indb', code: 'ASC151', description: 'Washed moong dal (Dhuli moong ki dal)' },
  },
  {
    id: 'indb-aloo-sabzi',
    name: 'Potato curry (aloo sabzi)',
    per100g: { kcal: 89.6, protein: 1.52, carbs: 10.42, fat: 4.47 },
    serving: { label: '1 bowl', grams: 202 },
    source: { kind: 'indb', code: 'BFP239', description: 'Potato curry (Aloo ki sabzi)' },
  },
  {
    id: 'indb-aloo-gobi',
    name: 'Potato cauliflower (aloo gobi)',
    per100g: { kcal: 106.2, protein: 1.9, carbs: 5.99, fat: 8.13 },
    serving: { label: '1 bowl', grams: 176 },
    source: { kind: 'indb', code: 'ASC171', description: 'Potato cauliflower (Aloo gobhi)' },
  },
  {
    id: 'indb-veg-poha',
    name: 'Vegetable poha (flattened rice)',
    per100g: { kcal: 180.5, protein: 4.89, carbs: 21.52, fat: 8.07 },
    serving: { label: '1 bowl', grams: 98 },
    source: { kind: 'indb', code: 'BFP045', description: 'Vegetable poha' },
  },
  {
    id: 'potato-boiled',
    name: 'Potato, boiled',
    per100g: { kcal: 86, protein: 1.71, carbs: 20.01, fat: 0.1 },
    serving: { label: '1 medium', grams: 167 },
    source: { kind: 'usda', fdcId: 170440, description: 'Potatoes, boiled, cooked without skin, flesh, without salt' },
  },
  {
    id: 'egg-boiled',
    name: 'Egg, boiled',
    per100g: { kcal: 155, protein: 12.58, carbs: 1.12, fat: 10.61 },
    serving: { label: '1 large egg', grams: 50 },
    source: { kind: 'usda', fdcId: 173424, description: 'Egg, whole, cooked, hard-boiled' },
  },
  {
    id: 'egg-fried',
    name: 'Egg, fried',
    per100g: { kcal: 196, protein: 13.61, carbs: 0.83, fat: 14.84 },
    serving: { label: '1 large egg', grams: 46 },
    source: { kind: 'usda', fdcId: 173423, description: 'Egg, whole, cooked, fried' },
  },
  {
    id: 'milk-whole',
    name: 'Milk, whole',
    per100g: { kcal: 61, protein: 3.15, carbs: 4.8, fat: 3.25 },
    serving: { label: '1 cup', grams: 244 },
    source: { kind: 'usda', fdcId: 171265, description: 'Milk, whole, 3.25% milkfat, with added vitamin D' },
  },
  {
    id: 'curd-plain',
    name: 'Curd (plain, whole milk)',
    per100g: { kcal: 61, protein: 3.47, carbs: 4.66, fat: 3.25 },
    serving: { label: '1 cup', grams: 245 },
    source: { kind: 'usda', fdcId: 171284, description: 'Yogurt, plain, whole milk' },
  },
  {
    id: 'banana',
    name: 'Banana',
    per100g: { kcal: 89, protein: 1.09, carbs: 22.84, fat: 0.33 },
    serving: { label: '1 medium', grams: 118 },
    source: { kind: 'usda', fdcId: 173944, description: 'Bananas, raw' },
  },
  {
    id: 'papaya',
    name: 'Papaya',
    per100g: { kcal: 43, protein: 0.47, carbs: 10.82, fat: 0.26 },
    serving: { label: '1 cup pieces', grams: 145 },
    source: { kind: 'usda', fdcId: 169926, description: 'Papayas, raw' },
  },
  {
    id: 'guava',
    name: 'Guava',
    per100g: { kcal: 68, protein: 2.55, carbs: 14.32, fat: 0.95 },
    serving: { label: '1 fruit', grams: 55 },
    source: { kind: 'usda', fdcId: 173044, description: 'Guavas, common, raw' },
  },
  {
    id: 'mustard-oil',
    name: 'Mustard oil',
    per100g: { kcal: 884, protein: 0, carbs: 0, fat: 100 },
    serving: { label: '1 teaspoon', grams: 4.5 },
    source: { kind: 'usda', fdcId: 172337, description: 'Oil, mustard' },
  },
  {
    id: 'ghee',
    name: 'Ghee (butter oil)',
    per100g: { kcal: 876, protein: 0.28, carbs: 0, fat: 99.48 },
    serving: { label: '1 tablespoon', grams: 12.8 },
    source: { kind: 'usda', fdcId: 173412, description: 'Butter oil, anhydrous' },
  },
  {
    id: 'sugar',
    name: 'Sugar',
    per100g: { kcal: 387, protein: 0, carbs: 99.98, fat: 0 },
    serving: { label: '1 teaspoon', grams: 4.2 },
    source: { kind: 'usda', fdcId: 169655, description: 'Sugars, granulated' },
  },
];

export const findHomeFood = (id: string) => HOME_FOODS.find((f) => f.id === id) ?? null;
