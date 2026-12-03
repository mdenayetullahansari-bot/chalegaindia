/**
 * The product catalogue the app shows.
 *
 * Starts with the built-in list (src/data/products.ts). When
 * FEATURES.remoteCatalog is on, it loads public.chalega_products, keeps a
 * copy on the phone for offline use, and refreshes when the shop opens.
 * Screens read it through useCatalog() / getCatalog() so a price change
 * appears without an app release. If the database can't be reached, the
 * last saved copy (or the built-in list) is used, so the shop never goes blank.
 */
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { products as builtInProducts, Product, ProductCategory, ProductUnit } from '@/data/products';
import { FEATURES } from '@/lib/features';
import { supabase } from '@/lib/supabase';
import { withTimeout } from '@/lib/withTimeout';

const CACHE_KEY = 'chalega_catalog_v1';
/** Don't refetch more often than this when screens refocus. */
const MIN_REFRESH_MS = 60 * 1000;

export type CatalogSource = 'built-in' | 'saved' | 'live';

type CatalogState = { products: Product[]; source: CatalogSource; updatedAt: number };

let state: CatalogState = { products: builtInProducts, source: 'built-in', updatedAt: 0 };
let lastFetch = 0;
let inFlight: Promise<void> | null = null;
let hydrated = false;
const listeners = new Set<() => void>();

const setState = (next: CatalogState) => {
  state = next;
  listeners.forEach((l) => l());
};

type ProductRow = {
  id: string;
  name: string;
  category: string;
  unit: string;
  price: number | string;
  emoji: string | null;
  description: string | null;
  available: boolean;
  seasonal: boolean;
  featured_today: boolean;
};

const toProduct = (row: ProductRow): Product => ({
  id: row.id,
  name: row.name,
  category: row.category as ProductCategory,
  unit: row.unit as ProductUnit,
  price: Number(row.price),
  emoji: row.emoji || '🛒',
  description: row.description || '',
  available: row.available,
  seasonal: row.seasonal,
  featuredToday: row.featured_today,
});

/** Load the copy saved on this phone, once, before the first network fetch. */
async function hydrate() {
  if (hydrated || !FEATURES.remoteCatalog) return;
  hydrated = true;
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as { products: Product[]; updatedAt: number };
    if (Array.isArray(saved.products) && saved.products.length > 0 && state.source !== 'live') {
      setState({ products: saved.products, source: 'saved', updatedAt: saved.updatedAt || 0 });
    }
  } catch (error) {
    console.log('Catalogue: could not read saved copy', error);
  }
}

/**
 * Fetch the latest catalogue. Safe to call often: it is skipped while the
 * switch is off, while a fetch is running, or within a minute of the last one
 * (unless forced).
 */
export function refreshCatalog(force = false): Promise<void> {
  if (!FEATURES.remoteCatalog) return Promise.resolve();
  if (inFlight) return inFlight;
  if (!force && Date.now() - lastFetch < MIN_REFRESH_MS) return Promise.resolve();

  inFlight = (async () => {
    await hydrate();
    try {
      const { data, error } = await withTimeout(
        supabase
          .from('chalega_products')
          .select('id, name, category, unit, price, emoji, description, available, seasonal, featured_today')
          .order('sort_order', { ascending: true }),
        15000,
        'Catalogue',
      );
      if (error) throw error;
      const rows = (data ?? []) as ProductRow[];
      if (rows.length > 0) {
        const products = rows.map(toProduct);
        const updatedAt = Date.now();
        setState({ products, source: 'live', updatedAt });
        AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ products, updatedAt })).catch(() => {});
      }
      lastFetch = Date.now();
    } catch (error) {
      // Keep showing the saved or built-in list.
      console.log('Catalogue: refresh failed, using', state.source, error);
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The current catalogue (all products, including unavailable ones). */
export const getCatalog = (): Product[] => state.products;

export const getCatalogSource = (): CatalogSource => state.source;

export const findInCatalog = (id: string): Product | undefined => state.products.find((p) => p.id === id);

/** React hook: the current catalogue; re-renders the screen when it changes. */
export function useCatalog(): Product[] {
  return useSyncExternalStore(subscribe, getCatalog, getCatalog);
}
