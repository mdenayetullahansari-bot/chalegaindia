/**
 * Admin side of the product catalogue (today's prices and availability).
 * Functions are defined in supabase/migrations/20261202100000_product_catalog.sql
 * and require public.is_chalega_admin().
 */
import { supabase } from '@/lib/supabase';
import { refreshCatalog } from '@/lib/catalog';

export type AdminProduct = {
  id: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  emoji: string;
  available: boolean;
  featured_today: boolean;
  active: boolean;
  updated_at: string;
  sort_order: number;
};

export async function adminListProducts(): Promise<AdminProduct[]> {
  const { data, error } = await supabase.rpc('admin_list_products');
  if (error) throw error;
  return ((data ?? []) as AdminProduct[]).map((p) => ({ ...p, price: Number(p.price) }));
}

export async function adminUpdateProduct(
  productId: string,
  price: number,
  available: boolean,
  featuredToday?: boolean,
) {
  const { error } = await supabase.rpc('admin_update_product', {
    p_product_id: productId,
    p_price: price,
    p_available: available,
    p_featured_today: featuredToday ?? null,
  });
  if (error) throw error;
  // Show the change in this admin's own shop right away.
  refreshCatalog(true);
}
