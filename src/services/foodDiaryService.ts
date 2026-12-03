/**
 * Food diary (Milestone 2): table public.food_log_entries
 * (supabase/migrations/20261203130000_food_log_entries.sql) and barcode
 * lookup on Open Food Facts.
 *
 * Rules
 * - Each entry stores its own per-100 g snapshot, source and retrieval date.
 * - A nutrient missing from the source stays null; nothing is estimated.
 * - Open Food Facts: barcode lookup only (API v3), generic User-Agent with no
 *   personal details, at most 10 lookups a minute from this phone (their
 *   limit is 15), recent products cached on the phone.
 * - Calories and macros only. No targets.
 *
 * Only used while FEATURES.foodDiary is on.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from '@/lib/supabase';
import { HOME_FOODS_RETRIEVED_ON, HomeFood, homeFoodSourceNote } from '@/data/homeFoods';
import { SignedOutError } from '@/services/healthProfileService';

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export const MEALS: { value: Meal; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'dinner', label: 'Dinner' },
  { value: 'snack', label: 'Snack' },
];

export const FOOD_LIMITS = { amountMin: 1, amountMax: 5000 } as const;

/** Per 100 g. null = the source has no value. */
export type Nutrients = {
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
};

export type FoodLogEntry = {
  id: number;
  eaten_on: string;
  meal: Meal;
  source: 'home_food' | 'open_food_facts';
  food_ref: string;
  food_name: string;
  brand: string | null;
  amount_g: number;
  per100g: Nutrients;
  source_note: string;
  retrieved_on: string;
  created_at: string;
};

const COLUMNS =
  'id, eaten_on, meal, source, food_ref, food_name, brand, amount_g, kcal_100g, protein_100g, carbs_100g, fat_100g, source_note, retrieved_on, created_at';

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const toEntry = (r: Record<string, unknown>): FoodLogEntry => ({
  id: Number(r.id),
  eaten_on: String(r.eaten_on),
  meal: r.meal as Meal,
  source: r.source as FoodLogEntry['source'],
  food_ref: String(r.food_ref),
  food_name: String(r.food_name),
  brand: (r.brand as string | null) ?? null,
  amount_g: Number(r.amount_g),
  per100g: { kcal: num(r.kcal_100g), protein: num(r.protein_100g), carbs: num(r.carbs_100g), fat: num(r.fat_100g) },
  source_note: String(r.source_note),
  retrieved_on: String(r.retrieved_on),
  created_at: String(r.created_at),
});

/** Today's date in Kolkata as YYYY-MM-DD. */
export const kolkataToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(),
  );

async function requireUserId(): Promise<string> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error && error.name !== 'AuthSessionMissingError') throw error;
  if (!user) throw new SignedOutError();
  return user.id;
}

/* Maths ------------------------------------------------------------- */

/** Nutrients for an amount, from per-100 g values. Missing stays missing. */
export function nutrientsFor(per100g: Nutrients, grams: number): Nutrients {
  const f = grams / 100;
  const scale = (v: number | null) => (v === null ? null : v * f);
  return { kcal: scale(per100g.kcal), protein: scale(per100g.protein), carbs: scale(per100g.carbs), fat: scale(per100g.fat) };
}

/** Day totals, and how many entries had no value for each nutrient. */
export function dayTotals(entries: FoodLogEntry[]) {
  const totals = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  const missing = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const e of entries) {
    const n = nutrientsFor(e.per100g, e.amount_g);
    (Object.keys(totals) as (keyof typeof totals)[]).forEach((k) => {
      if (n[k] === null) missing[k] += 1;
      else totals[k] += n[k] as number;
    });
  }
  return { totals, missing };
}

/* Diary ------------------------------------------------------------- */

export async function listMyFoodLog(day: string): Promise<FoodLogEntry[]> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('food_log_entries')
    .select(COLUMNS)
    .eq('user_id', userId)
    .eq('eaten_on', day)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => toEntry(r as Record<string, unknown>));
}

type NewEntry = {
  meal: Meal;
  amount_g: number;
  source: FoodLogEntry['source'];
  food_ref: string;
  food_name: string;
  brand: string | null;
  per100g: Nutrients;
  source_note: string;
  retrieved_on: string;
};

async function addEntry(entry: NewEntry): Promise<FoodLogEntry> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('food_log_entries')
    .insert({
      user_id: userId,
      eaten_on: kolkataToday(),
      meal: entry.meal,
      source: entry.source,
      food_ref: entry.food_ref,
      food_name: entry.food_name.slice(0, 200),
      brand: entry.brand ? entry.brand.slice(0, 200) : null,
      amount_g: Math.round(entry.amount_g * 10) / 10,
      kcal_100g: entry.per100g.kcal,
      protein_100g: entry.per100g.protein,
      carbs_100g: entry.per100g.carbs,
      fat_100g: entry.per100g.fat,
      source_note: entry.source_note.slice(0, 300),
      retrieved_on: entry.retrieved_on,
    })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  return toEntry(data as Record<string, unknown>);
}

export function addHomeFood(food: HomeFood, meal: Meal, grams: number) {
  return addEntry({
    meal,
    amount_g: grams,
    source: 'home_food',
    food_ref: food.id,
    food_name: food.name,
    brand: null,
    per100g: { ...food.per100g },
    source_note: homeFoodSourceNote(food),
    retrieved_on: HOME_FOODS_RETRIEVED_ON,
  });
}

export function addPackagedFood(product: OffProduct, meal: Meal, grams: number) {
  return addEntry({
    meal,
    amount_g: grams,
    source: 'open_food_facts',
    food_ref: product.code,
    food_name: product.name,
    brand: product.brand,
    per100g: product.per100g,
    source_note: `Open Food Facts (ODbL), product ${product.code}`,
    retrieved_on: product.retrievedOn,
  });
}

/** Delete one entry; errors if nothing was deleted. */
export async function deleteFoodLogEntry(id: number): Promise<void> {
  const userId = await requireUserId();
  const { data, error } = await supabase.from('food_log_entries').delete().eq('id', id).eq('user_id', userId).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('This entry was not deleted. Pull down to refresh and try again.');
}

/** Short message for the user. */
export function foodDiaryErrorMessage(error: unknown): string {
  if (error instanceof SignedOutError) return 'Please sign in to use the food diary.';
  if (error instanceof FoodLookupError) return error.message;
  const e = error as { code?: string; message?: string } | null;
  if (e?.code === '42501') return 'Saving is not allowed. Please give consent on the Health profile screen first.';
  if (e?.code === '23514') return 'One of the values is outside the allowed range. Please check the amount.';
  if (e?.code === 'P0001' && e.message) return e.message;
  if (e instanceof Error && e.message.startsWith('This entry')) return e.message;
  return 'Something went wrong. Check your connection and try again.';
}

/* Open Food Facts --------------------------------------------------- */

const OFF_BASE = 'https://world.openfoodfacts.org';
const OFF_USER_AGENT = 'ChalegaKolkata/1.0';
const OFF_FIELDS = 'code,product_name,brands,nutrition_data_per,nutriments';
const LOOKUPS_PER_MINUTE = 10;
const CACHE_KEY = 'foodDiary.recentProducts.v1';
const CACHE_SIZE = 20;
const CACHE_DAYS = 30;

export const OFF_ATTRIBUTION =
  'Packaged food data from Open Food Facts, available under the Open Database License (ODbL).';
export const offProductUrl = (code: string) => `${OFF_BASE}/product/${code}`;
export const OFF_LICENCE_URL = 'https://opendatacommons.org/licenses/odbl/1-0/';

export type OffProduct = {
  code: string;
  name: string;
  brand: string | null;
  /** Per 100 g (or 100 ml for drinks, as labelled on the pack). */
  per100g: Nutrients;
  retrievedOn: string;
};

export class FoodLookupError extends Error {
  kind: 'invalid' | 'not_found' | 'no_nutrition' | 'rate_limited' | 'offline';
  constructor(kind: FoodLookupError['kind'], message: string) {
    super(message);
    this.kind = kind;
    this.name = 'FoodLookupError';
  }
}

export const isValidBarcode = (code: string) => /^[0-9]{8,14}$/.test(code);

const recentLookups: number[] = [];

async function readCache(): Promise<OffProduct[]> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    const list = raw ? (JSON.parse(raw) as OffProduct[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

async function writeCache(product: OffProduct) {
  const list = (await readCache()).filter((p) => p.code !== product.code);
  list.unshift(product);
  try {
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(list.slice(0, CACHE_SIZE)));
  } catch {
    // Cache is only a convenience.
  }
}

/** Products looked up recently on this phone, newest first. */
export const listRecentProducts = readCache;

const daysSince = (isoDate: string) => (Date.now() - new Date(`${isoDate}T00:00:00Z`).getTime()) / 86400000;

const clean = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/** Look up a barcode. Uses the phone cache first (30 days). */
export async function lookupBarcode(input: string): Promise<OffProduct> {
  const code = input.replace(/\s+/g, '');
  if (!isValidBarcode(code)) {
    throw new FoodLookupError('invalid', 'A barcode has 8 to 14 digits. Please check the number.');
  }

  const cached = (await readCache()).find((p) => p.code === code);
  if (cached && daysSince(cached.retrievedOn) <= CACHE_DAYS) return cached;

  const now = Date.now();
  while (recentLookups.length && now - recentLookups[0] > 60000) recentLookups.shift();
  if (recentLookups.length >= LOOKUPS_PER_MINUTE) {
    throw new FoodLookupError('rate_limited', 'Too many lookups in a minute. Please wait a moment and try again.');
  }
  recentLookups.push(now);

  let res: Response;
  try {
    res = await fetch(`${OFF_BASE}/api/v3/product/${code}?fields=${OFF_FIELDS}`, {
      headers: { 'User-Agent': OFF_USER_AGENT, Accept: 'application/json' },
    });
  } catch {
    if (cached) return cached;
    throw new FoodLookupError('offline', 'Couldn’t reach Open Food Facts. Check your connection and try again.');
  }

  if (res.status === 404) {
    throw new FoodLookupError('not_found', 'This product isn’t on Open Food Facts yet. Try a home food instead.');
  }
  if (res.status === 429) {
    throw new FoodLookupError('rate_limited', 'Open Food Facts is busy. Please try again in a minute.');
  }
  if (!res.ok) {
    if (cached) return cached;
    throw new FoodLookupError('offline', 'Open Food Facts didn’t answer. Please try again later.');
  }

  const body = (await res.json()) as {
    result?: { id?: string };
    product?: { code?: string; product_name?: string; brands?: string; nutriments?: Record<string, unknown> };
  };
  if (body.result?.id === 'product_not_found' || !body.product) {
    throw new FoodLookupError('not_found', 'This product isn’t on Open Food Facts yet. Try a home food instead.');
  }

  const n = body.product.nutriments ?? {};
  const per100g: Nutrients = {
    kcal: num(n['energy-kcal_100g']),
    protein: num(n['proteins_100g']),
    carbs: num(n['carbohydrates_100g']),
    fat: num(n['fat_100g']),
  };
  // Only accept values in the ranges the database allows.
  const inRange = (v: number | null, max: number) => (v !== null && v >= 0 && v <= max ? v : null);
  per100g.kcal = inRange(per100g.kcal, 1000);
  per100g.protein = inRange(per100g.protein, 100);
  per100g.carbs = inRange(per100g.carbs, 100);
  per100g.fat = inRange(per100g.fat, 100);

  if (Object.values(per100g).every((v) => v === null)) {
    throw new FoodLookupError('no_nutrition', 'This product has no nutrition facts on Open Food Facts yet.');
  }

  const product: OffProduct = {
    code,
    name: clean(body.product.product_name, 200) ?? `Product ${code}`,
    brand: clean(body.product.brands, 200),
    per100g,
    retrievedOn: kolkataToday(),
  };
  await writeCache(product);
  return product;
}
