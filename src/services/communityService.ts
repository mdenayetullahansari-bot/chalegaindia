/**
 * Community features: bazaar price board, elder check-in, walk groups.
 * Every call goes through SECURITY DEFINER functions defined in
 * supabase/migrations/20261202090100_community_features.sql.
 */
import { supabase } from '@/lib/supabase';

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/* ------------------------------------------------------------------ */
/* Bazaar price board                                                  */
/* ------------------------------------------------------------------ */

export type BazaarMarket = { id: string; name: string; area: string | null };

export type BazaarPrice = {
  item_id: string;
  name_en: string;
  name_bn: string;
  unit: string;
  emoji: string;
  today_price: number | null;
  today_reports: number;
  yesterday_price: number | null;
  my_price: number | null;
};

export async function getBazaarMarkets(): Promise<BazaarMarket[]> {
  const { data, error } = await supabase
    .from('chalega_bazaar_markets')
    .select('id, name, area')
    .eq('active', true)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return (data ?? []) as BazaarMarket[];
}

export async function getBazaarPrices(marketId: string): Promise<BazaarPrice[]> {
  const { data, error } = await supabase.rpc('get_bazaar_prices', { p_market_id: marketId });
  if (error) throw error;
  return ((data ?? []) as BazaarPrice[]).map((p) => ({
    ...p,
    today_price: num(p.today_price),
    yesterday_price: num(p.yesterday_price),
    my_price: num(p.my_price),
    today_reports: Number(p.today_reports) || 0,
  }));
}

export async function submitBazaarPrice(marketId: string, itemId: string, price: number) {
  const { error } = await supabase.rpc('submit_bazaar_price', {
    p_market_id: marketId,
    p_item_id: itemId,
    p_price: price,
  });
  if (error) throw error;
}

/* ------------------------------------------------------------------ */
/* Elder check-in                                                      */
/* ------------------------------------------------------------------ */

export type ElderStatus = {
  enabled: boolean;
  invite_code: string;
  check_by_hour: number;
  checked_in_today: boolean;
  last_checkin_at: string | null;
  contact_names: string[];
  contacts: ElderContact[];
};

export type ElderContact = { id: string; name: string; since: string };

export type FollowedElder = {
  elder_id: string;
  name: string;
  checked_in_today: boolean;
  last_checkin_at: string | null;
  check_by_hour: number;
  overdue: boolean;
  enabled: boolean;
};

export async function getMyElderStatus(): Promise<ElderStatus | null> {
  const { data, error } = await supabase.rpc('elder_get_my_status');
  if (error) throw error;
  const row = (data ?? [])[0] as ElderStatus | undefined;
  return row ? { ...row, contact_names: row.contact_names ?? [], contacts: row.contacts ?? [] } : null;
}

export async function enableElderCheckIn(checkByHour: number): Promise<string> {
  const { data, error } = await supabase.rpc('elder_enable', { p_check_by_hour: checkByHour });
  if (error) throw error;
  return String(data);
}

export async function disableElderCheckIn() {
  const { error } = await supabase.rpc('elder_disable');
  if (error) throw error;
}

export async function elderCheckIn(): Promise<string> {
  const { data, error } = await supabase.rpc('elder_check_in');
  if (error) throw error;
  return String(data);
}

export async function followElderWithCode(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('elder_link_with_code', { p_code: code });
  if (error) throw error;
  // A wrong code comes back as { ok: false, message } (not an error) so the
  // server can count wrong attempts.
  const result = (data ?? {}) as { ok?: boolean; name?: string; message?: string };
  if (!result.ok) throw new Error(result.message || 'That code was not found.');
  return String(result.name);
}

export async function getFollowedElders(): Promise<FollowedElder[]> {
  const { data, error } = await supabase.rpc('elder_list_followed');
  if (error) throw error;
  return (data ?? []) as FollowedElder[];
}

export async function unfollowElder(elderId: string) {
  const { error } = await supabase.rpc('elder_unfollow', { p_elder_id: elderId });
  if (error) throw error;
}

export async function removeElderContact(contactId: string) {
  const { error } = await supabase.rpc('elder_remove_contact', { p_contact_id: contactId });
  if (error) throw error;
}

export async function removeAllElderContacts() {
  const { error } = await supabase.rpc('elder_remove_all_contacts');
  if (error) throw error;
}

/* ------------------------------------------------------------------ */
/* Walk groups                                                         */
/* ------------------------------------------------------------------ */

export type WalkGroup = {
  id: string;
  name: string;
  meeting_point: string;
  ward_id: number | null;
  days: string;
  start_time: string;
  women_only: boolean;
  description: string | null;
  member_count: number;
  is_member: boolean;
  same_ward: boolean;
  status: 'pending' | 'approved' | 'rejected' | 'archived';
  is_mine: boolean;
};

export type AdminWalkGroup = Omit<WalkGroup, 'is_member' | 'same_ward' | 'is_mine'> & {
  admin_note: string | null;
  creator_name: string;
  created_at: string;
};

export async function listWalkGroups(wardId: number | null): Promise<WalkGroup[]> {
  const { data, error } = await supabase.rpc('list_walk_groups', { p_ward_id: wardId });
  if (error) throw error;
  return (data ?? []) as WalkGroup[];
}

export async function createWalkGroup(input: {
  name: string;
  meetingPoint: string;
  wardId: number | null;
  days: string;
  startTime: string;
  womenOnly: boolean;
  description: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('create_walk_group', {
    p_name: input.name,
    p_meeting_point: input.meetingPoint,
    p_ward_id: input.wardId,
    p_days: input.days,
    p_start_time: input.startTime,
    p_women_only: input.womenOnly,
    p_description: input.description,
  });
  if (error) throw error;
  return String(data);
}

export async function joinWalkGroup(groupId: string) {
  const { error } = await supabase.rpc('join_walk_group', { p_group_id: groupId });
  if (error) throw error;
}

export async function leaveWalkGroup(groupId: string) {
  const { error } = await supabase.rpc('leave_walk_group', { p_group_id: groupId });
  if (error) throw error;
}

export async function adminListWalkGroups(status: string | null): Promise<AdminWalkGroup[]> {
  const { data, error } = await supabase.rpc('admin_list_walk_groups', { p_status: status });
  if (error) throw error;
  return (data ?? []) as AdminWalkGroup[];
}

export async function adminSetWalkGroupStatus(groupId: string, status: string, note: string) {
  const { error } = await supabase.rpc('admin_set_walk_group_status', {
    p_group_id: groupId,
    p_status: status,
    p_note: note,
  });
  if (error) throw error;
}

/** "06:30:00" → "6:30 am" */
export const formatTime = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  const suffix = h < 12 ? 'am' : 'pm';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, '0')} ${suffix}`;
};
