import { Product, ProductCategory } from '@/data/products';
import { findInCatalog, getCatalog } from '@/lib/catalog';
import { Tone } from '@/ui';

/* ------------------------------------------------------------------ */
/* Money and delivery — mirrors checkout.tsx so the shop never shows   */
/* a different fee from the one the order is charged.                 */
/* ------------------------------------------------------------------ */

export const FREE_DELIVERY_THRESHOLD = 499;
export const REDUCED_DELIVERY_THRESHOLD = 299;

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** `kind` and `amount` let the screen word the label in the chosen language. */
export const DELIVERY_TIERS: { kind: 'under' | 'range' | 'above'; amount: string; label: string; fee: string }[] = [
  { kind: 'under', amount: rupees(REDUCED_DELIVERY_THRESHOLD), label: `Under ${rupees(REDUCED_DELIVERY_THRESHOLD)}`, fee: '₹49' },
  {
    kind: 'range',
    amount: rupees(REDUCED_DELIVERY_THRESHOLD),
    label: `${rupees(REDUCED_DELIVERY_THRESHOLD)}–${rupees(FREE_DELIVERY_THRESHOLD - 1)}`,
    fee: '₹29',
  },
  { kind: 'above', amount: rupees(FREE_DELIVERY_THRESHOLD), label: `${rupees(FREE_DELIVERY_THRESHOLD)} and above`, fee: 'Free' },
];

/* ------------------------------------------------------------------ */
/* Aisles                                                              */
/* ------------------------------------------------------------------ */

export type Aisle = 'All' | ProductCategory;

export const AISLES: Aisle[] = [
  'All',
  "Today's Fresh Market",
  'Vegetables',
  'Fish & Meat',
  'Fruits',
  'Breakfast & Dairy',
  'Seasonal',
  'Wellness & Fitness',
  'Nursery & Plants',
  'Gardening',
];

export const AISLE_META: Record<Aisle, { label: string; emoji: string; tone: Tone }> = {
  All: { label: 'All', emoji: '🛍️', tone: 'neutral' },
  "Today's Fresh Market": { label: 'Today’s picks', emoji: '⭐', tone: 'streak' },
  Vegetables: { label: 'Vegetables', emoji: '🥦', tone: 'success' },
  'Fish & Meat': { label: 'Fish & meat', emoji: '🐟', tone: 'info' },
  Fruits: { label: 'Fruits', emoji: '🍊', tone: 'points' },
  'Breakfast & Dairy': { label: 'Breakfast & dairy', emoji: '🥛', tone: 'info' },
  Seasonal: { label: 'Seasonal', emoji: '🥭', tone: 'warning' },
  'Wellness & Fitness': { label: 'Walk gear', emoji: '👟', tone: 'primary' },
  'Nursery & Plants': { label: 'Plants', emoji: '🪴', tone: 'success' },
  Gardening: { label: 'Gardening', emoji: '🧺', tone: 'primary' },
};

/** Aisle tiles on the home view (Today's picks has its own hero). */
export const BROWSE_AISLES: ProductCategory[] = [
  'Vegetables',
  'Fish & Meat',
  'Fruits',
  'Breakfast & Dairy',
  'Seasonal',
  'Nursery & Plants',
  'Gardening',
  'Wellness & Fitness',
];

export const toneFor = (product: Product): Tone => AISLE_META[product.category].tone;

/**
 * Everything below reads the current catalogue at call time (src/lib/catalog.ts),
 * so a price or availability change from the database applies without a
 * restart. Screens subscribe with useCatalog() to re-render when it changes.
 */
export const getAvailableProducts = () => getCatalog().filter((p) => p.available);

export const inAisle = (aisle: Aisle) =>
  getAvailableProducts().filter((p) => aisle === 'All' || p.category === aisle);

/** "Fresh today" is the catalogue's own featuredToday flag. */
export const getFreshToday = () => getAvailableProducts().filter((p) => p.featuredToday);

export const findProduct = (id: string) => findInCatalog(id);

/* ------------------------------------------------------------------ */
/* Ready baskets — editorial groupings of real catalogue items.        */
/* Totals are always computed from current prices, never hard-coded.   */
/* ------------------------------------------------------------------ */

export type Basket = {
  id: string;
  title: string;
  blurb: string;
  emoji: string;
  tone: Tone;
  items: { id: string; qty: number }[];
  /** Optional GardenVerse hand-off for plant baskets. */
  gardenProductId?: string;
};

export const BASKETS: Basket[] = [
  {
    id: 'sabzi-week',
    title: 'Sabzi for the week',
    blurb: 'The everyday Bengali kitchen basics.',
    emoji: '🥘',
    tone: 'success',
    items: [
      { id: 'veg-potato', qty: 2 },
      { id: 'veg-onion', qty: 1 },
      { id: 'veg-tomato', qty: 1 },
      { id: 'veg-spinach', qty: 2 },
      { id: 'veg-bhindi', qty: 1 },
      { id: 'veg-green-chilli', qty: 1 },
    ],
  },
  {
    id: 'breakfast',
    title: 'Breakfast table',
    blurb: 'Milk, eggs, bread and butter for the morning.',
    emoji: '🍳',
    tone: 'info',
    items: [
      { id: 'breakfast-milk', qty: 2 },
      { id: 'breakfast-eggs', qty: 1 },
      { id: 'breakfast-bread', qty: 1 },
      { id: 'breakfast-butter', qty: 1 },
    ],
  },
  {
    id: 'fruit-bowl',
    title: 'After-walk fruit bowl',
    blurb: 'A mix of fresh fruit for the week.',
    emoji: '🍉',
    tone: 'points',
    items: [
      { id: 'fruit-banana', qty: 1 },
      { id: 'fruit-papaya', qty: 1 },
      { id: 'fruit-guava', qty: 1 },
      { id: 'fruit-pomegranate', qty: 1 },
    ],
  },
  {
    id: 'tomato-kit',
    title: 'Grow your first tomato',
    blurb: 'Plant, grow bag, cocopeat and compost. Track it in My Garden.',
    emoji: '🍅',
    tone: 'success',
    gardenProductId: 'nursery-tomato',
    items: [
      { id: 'nursery-tomato', qty: 1 },
      { id: 'garden-grow-bag', qty: 1 },
      { id: 'garden-cocopeat', qty: 1 },
      { id: 'garden-vermicompost', qty: 1 },
    ],
  },
  {
    id: 'balcony',
    title: 'Balcony kitchen garden',
    blurb: 'Seeds, soil and tools to start growing at home.',
    emoji: '🌿',
    tone: 'primary',
    items: [
      { id: 'garden-seed-pack', qty: 1 },
      { id: 'nursery-potting-soil', qty: 1 },
      { id: 'garden-hand-tools', qty: 1 },
      { id: 'garden-watering-can', qty: 1 },
    ],
  },
];

export type ResolvedBasket = Basket & {
  lines: { product: Product; qty: number }[];
  total: number;
  /** True when some catalogue items are currently unavailable. */
  partial: boolean;
};

export function resolveBasket(basket: Basket): ResolvedBasket | null {
  const lines = basket.items
    .map(({ id, qty }) => ({ product: findProduct(id), qty }))
    .filter((l): l is { product: Product; qty: number } => !!l.product && l.product.available);
  if (lines.length === 0) return null;
  return {
    ...basket,
    lines,
    total: lines.reduce((sum, l) => sum + l.product.price * l.qty, 0),
    partial: lines.length < basket.items.length,
  };
}

export const getReadyBaskets = () =>
  BASKETS.map(resolveBasket).filter((b): b is ResolvedBasket => !!b);

export const basketsContaining = (productId: string) =>
  getReadyBaskets().filter((b) => b.lines.some((l) => l.product.id === productId));

/* ------------------------------------------------------------------ */
/* Sorting and suggestions                                             */
/* ------------------------------------------------------------------ */

export type SortKey = 'featured' | 'price-asc' | 'price-desc' | 'name';

export const SORT_LABEL: Record<SortKey, string> = {
  featured: 'Featured',
  'price-asc': 'Price: low to high',
  'price-desc': 'Price: high to low',
  name: 'A–Z',
};

export function sortProducts(list: Product[], key: SortKey): Product[] {
  const copy = [...list];
  switch (key) {
    case 'price-asc':
      return copy.sort((a, b) => a.price - b.price);
    case 'price-desc':
      return copy.sort((a, b) => b.price - a.price);
    case 'name':
      return copy.sort((a, b) => a.name.localeCompare(b.name));
    default:
      // Catalogue order, with today's picks first.
      return copy.sort((a, b) => Number(b.featuredToday) - Number(a.featuredToday));
  }
}

/**
 * Items that would close the gap to free delivery on their own: the
 * cheapest available products priced at or above the gap, not already in
 * the cart. Falls back to the priciest items if nothing covers it.
 */
export function freeDeliveryFillers(cart: Record<string, number>, gap: number, limit = 6): Product[] {
  if (gap <= 0) return [];
  const pool = getAvailableProducts().filter((p) => !(cart[p.id] > 0));
  const covering = pool.filter((p) => p.price >= gap).sort((a, b) => a.price - b.price);
  if (covering.length > 0) return covering.slice(0, limit);
  return [...pool].sort((a, b) => b.price - a.price).slice(0, limit);
}

/** Other available items from the same aisle(s) as the cart, for "Goes well with". */
export function relatedTo(productIds: string[], limit = 8): Product[] {
  const aisles = new Set(productIds.map((id) => findProduct(id)?.category).filter(Boolean));
  return getAvailableProducts()
    .filter((p) => aisles.has(p.category) && !productIds.includes(p.id))
    .sort((a, b) => Number(b.featuredToday) - Number(a.featuredToday))
    .slice(0, limit);
}
