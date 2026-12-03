/**
 * Built-in foods for the food diary (Milestone 2).
 *
 * Every value is copied from a published source, never estimated. All items
 * here come from USDA FoodData Central, SR Legacy data set (published
 * April 2019), read through the FDC API on 3 Dec 2026. Each item keeps its
 * FDC ID and the exact USDA description, so anyone can check it at
 * https://fdc.nal.usda.gov/food-details/<FDC ID>/nutrients.
 * Serving sizes are USDA's own portion weights for that food.
 *
 * Values are per 100 g. Home cooking varies (oil, recipe, rice variety), so
 * the app always shows these as approximate.
 *
 * Not included yet, because no source could be verified: cooked Bengali
 * dishes (aloo posto, mixed sabzi, rui/katla fish curry, egg curry, chicken
 * curry, khichuri, luchi), moong dal, muri, chire and tea with milk and
 * sugar. Add them only with a cited source (for example IFCT 2017 or the
 * Indian Nutrient Databank), never with estimated numbers.
 */

export type HomeFood = {
  /** Stable id stored in food_log_entries.food_ref. Never reuse or change. */
  id: string;
  name: string;
  per100g: { kcal: number; protein: number; carbs: number; fat: number };
  serving: { label: string; grams: number };
  source: { fdcId: number; description: string };
};

export const HOME_FOODS_SOURCE = 'USDA FoodData Central (SR Legacy)';
export const HOME_FOODS_RETRIEVED_ON = '2026-12-03';

export const homeFoodSourceUrl = (fdcId: number) =>
  `https://fdc.nal.usda.gov/food-details/${fdcId}/nutrients`;

/** Text stored with each diary entry (food_log_entries.source_note). */
export const homeFoodSourceNote = (food: HomeFood) =>
  `${HOME_FOODS_SOURCE}, FDC ID ${food.source.fdcId}: ${food.source.description}`.slice(0, 300);

export const HOME_FOODS: HomeFood[] = [
  {
    id: 'rice-white-cooked',
    name: 'Rice, white, cooked (plain)',
    per100g: { kcal: 130, protein: 2.69, carbs: 28.17, fat: 0.28 },
    serving: { label: '1 cup', grams: 158 },
    source: { fdcId: 169757, description: 'Rice, white, long-grain, regular, unenriched, cooked without salt' },
  },
  {
    id: 'roti-chapati',
    name: 'Roti / chapati (shop-bought)',
    per100g: { kcal: 297, protein: 11.25, carbs: 46.36, fat: 7.45 },
    serving: { label: '1 piece', grams: 68 },
    source: { fdcId: 171844, description: 'Bread, chapati or roti, plain, commercially prepared' },
  },
  {
    id: 'lentils-boiled',
    name: 'Lentils, boiled (plain dal, no oil)',
    per100g: { kcal: 116, protein: 9.02, carbs: 20.13, fat: 0.38 },
    serving: { label: '1 cup', grams: 198 },
    source: { fdcId: 172421, description: 'Lentils, mature seeds, cooked, boiled, without salt' },
  },
  {
    id: 'potato-boiled',
    name: 'Potato, boiled',
    per100g: { kcal: 86, protein: 1.71, carbs: 20.01, fat: 0.1 },
    serving: { label: '1 medium', grams: 167 },
    source: { fdcId: 170440, description: 'Potatoes, boiled, cooked without skin, flesh, without salt' },
  },
  {
    id: 'egg-boiled',
    name: 'Egg, boiled',
    per100g: { kcal: 155, protein: 12.58, carbs: 1.12, fat: 10.61 },
    serving: { label: '1 large egg', grams: 50 },
    source: { fdcId: 173424, description: 'Egg, whole, cooked, hard-boiled' },
  },
  {
    id: 'egg-fried',
    name: 'Egg, fried',
    per100g: { kcal: 196, protein: 13.61, carbs: 0.83, fat: 14.84 },
    serving: { label: '1 large egg', grams: 46 },
    source: { fdcId: 173423, description: 'Egg, whole, cooked, fried' },
  },
  {
    id: 'milk-whole',
    name: 'Milk, whole',
    per100g: { kcal: 61, protein: 3.15, carbs: 4.8, fat: 3.25 },
    serving: { label: '1 cup', grams: 244 },
    source: { fdcId: 171265, description: 'Milk, whole, 3.25% milkfat, with added vitamin D' },
  },
  {
    id: 'curd-plain',
    name: 'Curd (plain, whole milk)',
    per100g: { kcal: 61, protein: 3.47, carbs: 4.66, fat: 3.25 },
    serving: { label: '1 cup', grams: 245 },
    source: { fdcId: 171284, description: 'Yogurt, plain, whole milk' },
  },
  {
    id: 'banana',
    name: 'Banana',
    per100g: { kcal: 89, protein: 1.09, carbs: 22.84, fat: 0.33 },
    serving: { label: '1 medium', grams: 118 },
    source: { fdcId: 173944, description: 'Bananas, raw' },
  },
  {
    id: 'papaya',
    name: 'Papaya',
    per100g: { kcal: 43, protein: 0.47, carbs: 10.82, fat: 0.26 },
    serving: { label: '1 cup pieces', grams: 145 },
    source: { fdcId: 169926, description: 'Papayas, raw' },
  },
  {
    id: 'guava',
    name: 'Guava',
    per100g: { kcal: 68, protein: 2.55, carbs: 14.32, fat: 0.95 },
    serving: { label: '1 fruit', grams: 55 },
    source: { fdcId: 173044, description: 'Guavas, common, raw' },
  },
  {
    id: 'mustard-oil',
    name: 'Mustard oil',
    per100g: { kcal: 884, protein: 0, carbs: 0, fat: 100 },
    serving: { label: '1 teaspoon', grams: 4.5 },
    source: { fdcId: 172337, description: 'Oil, mustard' },
  },
  {
    id: 'ghee',
    name: 'Ghee (butter oil)',
    per100g: { kcal: 876, protein: 0.28, carbs: 0, fat: 99.48 },
    serving: { label: '1 tablespoon', grams: 12.8 },
    source: { fdcId: 173412, description: 'Butter oil, anhydrous' },
  },
  {
    id: 'sugar',
    name: 'Sugar',
    per100g: { kcal: 387, protein: 0, carbs: 99.98, fat: 0 },
    serving: { label: '1 teaspoon', grams: 4.2 },
    source: { fdcId: 169655, description: 'Sugars, granulated' },
  },
];

export const findHomeFood = (id: string) => HOME_FOODS.find((f) => f.id === id) ?? null;
