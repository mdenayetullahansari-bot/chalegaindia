/**
 * Sell on Chalega (marketplace, step 1): shop registration, products,
 * approval and browsing. Orders and payouts come with Razorpay Route.
 * Needs supabase/migrations/20261224090000_marketplace_sellers.sql.
 */
import { supabase } from '@/lib/supabase';

export const SELLER_CATEGORIES = ['packaged', 'cooked', 'fresh', 'grocery', 'health', 'home', 'other'] as const;
export type SellerCategory = (typeof SELLER_CATEGORIES)[number];
/** Categories that need an FSSAI number. */
export const FOOD_CATEGORIES: SellerCategory[] = ['packaged', 'cooked', 'fresh', 'grocery', 'health'];
export type ReviewStatus = 'pending' | 'approved' | 'paused' | 'rejected';

export type MarketRates = {
  commission: Record<SellerCategory, number>;
  orderFee: number;
  platformFee: number;
  deliveryFee: number;
  freeDeliveryFrom: number;
  codFee: number;
  launchDiscountPct: number;
  launchDays: number;
  payoutHoldDays: number;
  tcsPct: number;
  tdsPct: number;
};

export type Seller = {
  id: string;
  businessName: string;
  ownerName: string;
  phone: string;
  category: SellerCategory;
  ward: number | null;
  area: string;
  address: string;
  about: string;
  emoji: string;
  pan: string;
  gstin: string;
  gstEnrolment: string;
  fssai: string;
  returnPolicy: string;
  status: ReviewStatus;
  adminNote: string;
  approvedAt: string | null;
  products?: number;
  pendingProducts?: number;
};

export type Product = {
  id: string;
  title: string;
  description: string;
  price: number;
  unit: string;
  stock: number;
  emoji: string;
  images: string[];
  status: ReviewStatus;
  adminNote: string;
  shop?: string;
};

export type ShopCard = { id: string; name: string; category: SellerCategory; area: string; ward: number | null; about: string; emoji: string; products: number; image: string | null };
export type ShopPage = ShopCard & { owner: string; address: string; gstin: string; fssai: string; returnPolicy: string; items: Product[] };

const num = (v: unknown) => Number(v) || 0;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const cat = (v: unknown): SellerCategory => ((SELLER_CATEGORIES as readonly string[]).includes(str(v)) ? (v as SellerCategory) : 'other');
const status = (v: unknown): ReviewStatus => (['approved', 'paused', 'rejected'].includes(str(v)) ? (v as ReviewStatus) : 'pending');

export function ratesFrom(r: unknown): MarketRates {
  const o = (r ?? {}) as Record<string, unknown>;
  const c = (o.commission ?? {}) as Record<string, unknown>;
  return {
    commission: Object.fromEntries(SELLER_CATEGORIES.map((k) => [k, num(c[k])])) as Record<SellerCategory, number>,
    orderFee: num(o.order_fee),
    platformFee: num(o.platform_fee),
    deliveryFee: num(o.delivery_fee),
    freeDeliveryFrom: num(o.free_delivery_from),
    codFee: num(o.cod_fee),
    launchDiscountPct: num(o.launch_discount_pct),
    launchDays: num(o.launch_days),
    payoutHoldDays: num(o.payout_hold_days),
    tcsPct: num(o.tcs_pct),
    tdsPct: num(o.tds_pct),
  };
}

function sellerFrom(s: Record<string, unknown>): Seller {
  return {
    id: str(s.id),
    businessName: str(s.business_name),
    ownerName: str(s.owner_name),
    phone: str(s.phone),
    category: cat(s.category),
    ward: s.ward_id == null ? null : num(s.ward_id),
    area: str(s.area),
    address: str(s.address),
    about: str(s.about),
    emoji: str(s.emoji) || '🛍️',
    pan: str(s.pan),
    gstin: str(s.gstin),
    gstEnrolment: str(s.gst_enrolment),
    fssai: str(s.fssai),
    returnPolicy: str(s.return_policy),
    status: status(s.status),
    adminNote: str(s.admin_note),
    approvedAt: s.approved_at ? str(s.approved_at) : null,
    products: s.products == null ? undefined : num(s.products),
    pendingProducts: s.pending_products == null ? undefined : num(s.pending_products),
  };
}

function productFrom(p: Record<string, unknown>): Product {
  return {
    id: str(p.id),
    title: str(p.title),
    description: str(p.description),
    price: num(p.price),
    unit: str(p.unit),
    stock: num(p.stock),
    emoji: str(p.emoji) || '📦',
    images: Array.isArray(p.image_urls) ? (p.image_urls as unknown[]).filter((u): u is string => typeof u === 'string' && /^https:\/\//.test(u)) : [],
    status: status(p.status ?? 'approved'),
    adminNote: str(p.admin_note),
    shop: p.shop ? str(p.shop) : undefined,
  };
}

const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

export async function getMySeller(): Promise<{ rates: MarketRates; seller: Seller | null; products: Product[] }> {
  const { data, error } = await supabase.rpc('get_my_seller');
  if (error) throw error;
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    rates: ratesFrom(r.rates),
    seller: r.seller ? sellerFrom(r.seller as Record<string, unknown>) : null,
    products: list(r.products).map(productFrom),
  };
}

export type SellerForm = Omit<Seller, 'id' | 'ward' | 'status' | 'adminNote' | 'approvedAt' | 'products' | 'pendingProducts'>;

export async function saveMySeller(f: SellerForm): Promise<void> {
  const { error } = await supabase.rpc('save_my_seller', {
    p_business_name: f.businessName,
    p_owner_name: f.ownerName,
    p_phone: f.phone,
    p_category: f.category,
    p_area: f.area,
    p_address: f.address,
    p_about: f.about,
    p_emoji: f.emoji,
    p_pan: f.pan,
    p_gstin: f.gstin,
    p_gst_enrolment: f.gstEnrolment,
    p_fssai: f.fssai,
    p_return_policy: f.returnPolicy,
  });
  if (error) throw error;
}

export async function saveMyProduct(id: string | null, p: { title: string; description: string; price: number; unit: string; stock: number; emoji: string }): Promise<string> {
  const { data, error } = await supabase.rpc('save_my_product', {
    p_id: id,
    p_title: p.title,
    p_description: p.description,
    p_price: p.price,
    p_unit: p.unit,
    p_stock: p.stock,
    p_emoji: p.emoji,
  });
  if (error) throw error;
  return str(data);
}

export async function setMyProductPaused(id: string, paused: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_my_product_paused', { p_id: id, p_paused: paused });
  if (error) throw error;
}

export async function listShops(): Promise<ShopCard[]> {
  const { data, error } = await supabase.rpc('list_marketplace_shops');
  if (error) throw error;
  return list(data).map((s) => ({
    id: str(s.id),
    name: str(s.name),
    category: cat(s.category),
    area: str(s.area),
    ward: s.ward == null ? null : num(s.ward),
    about: str(s.about),
    emoji: str(s.emoji) || '🛍️',
    products: num(s.products),
    image: typeof s.image === 'string' && /^https:\/\//.test(s.image) ? s.image : null,
  }));
}

export async function getShop(id: string): Promise<ShopPage | null> {
  const { data, error } = await supabase.rpc('get_marketplace_shop', { p_id: id });
  if (error) throw error;
  if (!data) return null;
  const s = data as Record<string, unknown>;
  const items = list(s.products).map(productFrom);
  return {
    id: str(s.id),
    name: str(s.name),
    category: cat(s.category),
    area: str(s.area),
    ward: s.ward == null ? null : num(s.ward),
    about: str(s.about),
    emoji: str(s.emoji) || '🛍️',
    products: items.length,
    image: items.find((i) => i.images.length)?.images[0] ?? null,
    owner: str(s.owner),
    address: str(s.address),
    gstin: str(s.gstin),
    fssai: str(s.fssai),
    returnPolicy: str(s.return_policy),
    items,
  };
}

// ---------- Admin ----------

export async function adminListSellers(): Promise<{ rates: MarketRates; sellers: Seller[]; pendingProducts: Product[] }> {
  const { data, error } = await supabase.rpc('admin_list_sellers');
  if (error) throw error;
  const r = (data ?? {}) as Record<string, unknown>;
  return { rates: ratesFrom(r.rates), sellers: list(r.sellers).map(sellerFrom), pendingProducts: list(r.pending_products).map(productFrom) };
}

export async function adminSetSellerStatus(id: string, s: ReviewStatus, note: string): Promise<void> {
  const { error } = await supabase.rpc('admin_set_seller_status', { p_id: id, p_status: s, p_note: note });
  if (error) throw error;
}

export async function adminSetProductStatus(id: string, s: ReviewStatus, note: string): Promise<void> {
  const { error } = await supabase.rpc('admin_set_product_status', { p_id: id, p_status: s, p_note: note });
  if (error) throw error;
}

export async function adminSaveMarketRates(r: MarketRates): Promise<void> {
  const { error } = await supabase.rpc('admin_save_marketplace_rates', {
    p_rates: {
      commission: r.commission,
      order_fee: r.orderFee,
      platform_fee: r.platformFee,
      delivery_fee: r.deliveryFee,
      free_delivery_from: r.freeDeliveryFrom,
      cod_fee: r.codFee,
      launch_discount_pct: r.launchDiscountPct,
      launch_days: r.launchDays,
      payout_hold_days: r.payoutHoldDays,
    },
  });
  if (error) throw error;
}

// ---------- Fees ----------

/** GST Chalega charges on its own fees to sellers. */
export const GST_ON_FEES_PCT = 18;

/** What a seller receives for one order of `amount`, worked out from the rates. Rough, for the calculator. */
export function sellerPayout(amount: number, category: SellerCategory, rates: MarketRates, inLaunch: boolean) {
  const base = rates.commission[category] ?? 0;
  const pct = inLaunch ? (base * (100 - rates.launchDiscountPct)) / 100 : base;
  const commission = Math.round((amount * pct) / 100);
  const orderFee = amount > 0 ? rates.orderFee : 0;
  const gst = Math.round(((commission + orderFee) * GST_ON_FEES_PCT) / 100);
  const tcs = Math.round((amount * rates.tcsPct) / 100);
  const tds = Math.round((amount * rates.tdsPct) / 100);
  return { pct, commission, orderFee, gst, tcs, tds, net: Math.max(amount - commission - orderFee - gst - tcs - tds, 0) };
}

/** True while a shop is in its launch period (half commission by default). */
export function inLaunchPeriod(approvedAt: string | null, rates: MarketRates, now = Date.now()): boolean {
  if (!approvedAt) return true;
  return now - new Date(approvedAt).getTime() < rates.launchDays * 86400000;
}

export const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
