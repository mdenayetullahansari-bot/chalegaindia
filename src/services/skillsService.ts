/**
 * Ward Skills: residents offer skills, neighbours send booking requests.
 * Every call goes through a SECURITY DEFINER function defined in
 * supabase/migrations/20261202090000_ward_skills.sql.
 */
import { supabase } from '@/lib/supabase';

export type SkillCategory = {
  id: string;
  name_en: string;
  name_bn: string;
  icon: string;
  needs_home_visit: boolean;
  sort_order: number;
};

export type SkillProviderStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type SkillProviderPublic = {
  id: string;
  display_name: string;
  category_id: string;
  ward_id: number | null;
  area: string | null;
  bio: string | null;
  price_from: number | null;
  price_unit: string | null;
  availability: string | null;
  rating_avg: number;
  rating_count: number;
  jobs_done: number;
  same_ward?: boolean;
  is_mine?: boolean;
};

export type MySkillProvider = SkillProviderPublic & {
  phone: string;
  status: SkillProviderStatus;
  admin_note: string | null;
};

export type SkillRequestStatus = 'requested' | 'quoted' | 'accepted' | 'declined' | 'cancelled' | 'done';

export type SkillRequest = {
  id: string;
  role: 'customer' | 'provider';
  status: SkillRequestStatus;
  description: string;
  preferred_at: string | null;
  quote_amount: number | null;
  quote_note: string | null;
  created_at: string;
  updated_at: string;
  provider_id: string;
  provider_name: string;
  category_id: string;
  customer_name: string;
  area: string | null;
  customer_phone: string | null;
  provider_phone: string | null;
  has_review: boolean;
  my_rating: number | null;
};

export type AdminSkillProvider = MySkillProvider & {
  user_id: string;
  open_reports: number;
  created_at: string;
};

export type AdminSkillReport = {
  id: string;
  provider_id: string;
  provider_name: string;
  request_id: string | null;
  reason: string;
  status: 'open' | 'resolved';
  created_at: string;
};

const num = (v: unknown) => Number(v) || 0;

export async function getSkillCategories(): Promise<SkillCategory[]> {
  const { data, error } = await supabase
    .from('chalega_skill_categories')
    .select('id, name_en, name_bn, icon, needs_home_visit, sort_order')
    .eq('active', true)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return (data ?? []) as SkillCategory[];
}

/** The signed-in user's ward (profiles.ward_id), used to list nearby providers first. */
export async function getMyWardId(): Promise<number | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from('profiles').select('ward_id').eq('id', user.id).maybeSingle();
  const ward = Number(data?.ward_id);
  return Number.isFinite(ward) && ward > 0 ? ward : null;
}

export async function listSkillProviders(categoryId: string | null, wardId: number | null) {
  const { data, error } = await supabase.rpc('list_skill_providers', {
    p_category_id: categoryId,
    p_ward_id: wardId,
  });
  if (error) throw error;
  return ((data ?? []) as SkillProviderPublic[]).map((p) => ({
    ...p,
    rating_avg: num(p.rating_avg),
  }));
}

export async function getSkillProvider(providerId: string): Promise<SkillProviderPublic | null> {
  const { data, error } = await supabase.rpc('get_skill_provider', { p_provider_id: providerId });
  if (error) throw error;
  const row = (data ?? [])[0] as SkillProviderPublic | undefined;
  return row ? { ...row, rating_avg: num(row.rating_avg) } : null;
}

export async function getMySkillProvider(): Promise<MySkillProvider | null> {
  const { data, error } = await supabase.rpc('get_my_skill_provider');
  if (error) throw error;
  const row = (data ?? [])[0] as MySkillProvider | undefined;
  return row ? { ...row, rating_avg: num(row.rating_avg) } : null;
}

export type SaveSkillProviderInput = {
  displayName: string;
  categoryId: string;
  wardId: number | null;
  area: string;
  bio: string;
  priceFrom: number | null;
  priceUnit: string;
  availability: string;
  phone: string;
};

export async function saveMySkillProvider(input: SaveSkillProviderInput): Promise<string> {
  const { data, error } = await supabase.rpc('save_my_skill_provider', {
    p_display_name: input.displayName,
    p_category_id: input.categoryId,
    p_ward_id: input.wardId,
    p_area: input.area,
    p_bio: input.bio,
    p_price_from: input.priceFrom,
    p_price_unit: input.priceUnit,
    p_availability: input.availability,
    p_phone: input.phone,
  });
  if (error) throw error;
  return String(data);
}

export async function createSkillRequest(input: {
  providerId: string;
  description: string;
  preferredAt: string | null;
  area: string;
  phone: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('create_skill_request', {
    p_provider_id: input.providerId,
    p_description: input.description,
    p_preferred_at: input.preferredAt,
    p_area: input.area,
    p_customer_phone: input.phone,
  });
  if (error) throw error;
  return String(data);
}

export async function getMySkillRequests(): Promise<SkillRequest[]> {
  const { data, error } = await supabase.rpc('get_my_skill_requests');
  if (error) throw error;
  return (data ?? []) as SkillRequest[];
}

export async function respondToSkillRequest(
  requestId: string,
  action: 'accept' | 'decline' | 'quote',
  quote?: { amount: number; note: string },
) {
  const { error } = await supabase.rpc('respond_skill_request', {
    p_request_id: requestId,
    p_action: action,
    p_quote_amount: quote?.amount ?? null,
    p_quote_note: quote?.note ?? null,
  });
  if (error) throw error;
}

export async function customerUpdateSkillRequest(requestId: string, action: 'accept_quote' | 'cancel') {
  const { error } = await supabase.rpc('customer_update_skill_request', {
    p_request_id: requestId,
    p_action: action,
  });
  if (error) throw error;
}

export async function completeSkillRequest(requestId: string) {
  const { error } = await supabase.rpc('complete_skill_request', { p_request_id: requestId });
  if (error) throw error;
}

export async function reviewSkillRequest(requestId: string, rating: number, comment: string) {
  const { error } = await supabase.rpc('review_skill_request', {
    p_request_id: requestId,
    p_rating: rating,
    p_comment: comment,
  });
  if (error) throw error;
}

export async function reportSkillProvider(providerId: string, requestId: string | null, reason: string) {
  const { error } = await supabase.rpc('report_skill_provider', {
    p_provider_id: providerId,
    p_request_id: requestId,
    p_reason: reason,
  });
  if (error) throw error;
}

export async function adminListSkillProviders(status: SkillProviderStatus | null) {
  const { data, error } = await supabase.rpc('admin_list_skill_providers', { p_status: status });
  if (error) throw error;
  return ((data ?? []) as AdminSkillProvider[]).map((p) => ({ ...p, rating_avg: num(p.rating_avg) }));
}

export async function adminSetSkillProviderStatus(providerId: string, status: SkillProviderStatus, note: string) {
  const { error } = await supabase.rpc('admin_set_skill_provider_status', {
    p_provider_id: providerId,
    p_status: status,
    p_note: note,
  });
  if (error) throw error;
}

export async function adminListSkillReports(includeResolved = false) {
  const { data, error } = await supabase.rpc('admin_list_skill_reports', {
    p_include_resolved: includeResolved,
  });
  if (error) throw error;
  return (data ?? []) as AdminSkillReport[];
}

export async function adminResolveSkillReport(reportId: string) {
  const { error } = await supabase.rpc('admin_resolve_skill_report', { p_report_id: reportId });
  if (error) throw error;
}

/* ------------------------------------------------------------------ */
/* Display helpers                                                     */
/* ------------------------------------------------------------------ */

export const formatPrice = (p: { price_from: number | null; price_unit: string | null }) =>
  p.price_from == null
    ? 'Price on request'
    : `From ₹${p.price_from.toLocaleString('en-IN')}${p.price_unit ? ` ${p.price_unit}` : ''}`;

export const requestStatusLabel: Record<SkillRequestStatus, string> = {
  requested: 'Waiting for reply',
  quoted: 'Quote received',
  accepted: 'Accepted',
  declined: 'Declined',
  cancelled: 'Cancelled',
  done: 'Done',
};

export const requestStatusTone: Record<
  SkillRequestStatus,
  'neutral' | 'primary' | 'points' | 'success' | 'warning' | 'danger' | 'info'
> = {
  requested: 'warning',
  quoted: 'points',
  accepted: 'primary',
  declined: 'danger',
  cancelled: 'neutral',
  done: 'success',
};

/**
 * Supabase raises plain messages from the functions; show them as-is.
 * Timeouts and lost connections come through as technical text
 * ("AbortError: Aborted", "Network request failed"), so say that plainly.
 */
export const errorMessage = (error: unknown, fallback: string) => {
  const message =
    error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : '';
  if (/abort|network request failed|failed to fetch|timed? ?out/i.test(message)) {
    return 'The connection is slow or offline. Check it and try again.';
  }
  return message && message.length < 200 ? message : fallback;
};
