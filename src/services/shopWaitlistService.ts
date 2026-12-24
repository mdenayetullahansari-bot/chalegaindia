/**
 * "Tell me when shopping opens" list for the shopping preview.
 * Needs supabase/migrations/20261223090000_shop_waitlist.sql.
 */
import { supabase } from '@/lib/supabase';

/** Joins (or refreshes) the list with the basket size. Returns how many people are on it. */
export async function joinShopWaitlist(items: number, total: number): Promise<number> {
  const { data, error } = await supabase.rpc('join_shop_waitlist', {
    p_items: Math.max(0, Math.round(items)),
    p_total: Math.max(0, Math.round(total)),
  });
  if (error) throw error;
  return Number(data ?? 0);
}

export async function amIOnShopWaitlist(): Promise<boolean> {
  const { data, error } = await supabase.rpc('am_i_on_shop_waitlist');
  if (error) throw error;
  return data === true;
}
