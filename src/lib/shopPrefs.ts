import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Per-device shopping preferences: favourites and recently viewed products.
 * Stored only on this device (never sent to the server), so they are a
 * convenience, not account data. Every read and write fails soft.
 */

const FAVOURITES_KEY = 'chalega_shop_favourites';
const RECENT_KEY = 'chalega_shop_recently_viewed';

const MAX_FAVOURITES = 60;
const MAX_RECENT = 12;

async function readIds(key: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

async function writeIds(key: string, ids: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(ids));
  } catch (error) {
    console.log('Failed to save shop preference:', error);
  }
}

export function getFavourites() {
  return readIds(FAVOURITES_KEY);
}

/** Adds or removes a product and returns the new list (newest first). */
export async function toggleFavourite(productId: string): Promise<string[]> {
  const current = await readIds(FAVOURITES_KEY);
  const next = current.includes(productId)
    ? current.filter((id) => id !== productId)
    : [productId, ...current].slice(0, MAX_FAVOURITES);
  await writeIds(FAVOURITES_KEY, next);
  return next;
}

export function getRecentlyViewed() {
  return readIds(RECENT_KEY);
}

export async function recordProductView(productId: string): Promise<void> {
  const current = await readIds(RECENT_KEY);
  const next = [productId, ...current.filter((id) => id !== productId)].slice(0, MAX_RECENT);
  await writeIds(RECENT_KEY, next);
}
