/**
 * Pay It Forward: donations fund essentials baskets for verified neighbours
 * in need. Functions are defined in
 * supabase/migrations/20261202110000_pay_it_forward.sql.
 */
import { supabase } from '@/lib/supabase';

const n = (v: unknown) => Number(v) || 0;

export type PifCategory = 'bpl' | 'disability' | 'widow' | 'orphanage';

export const CATEGORY_LABEL: Record<PifCategory, string> = {
  bpl: 'BPL households',
  disability: 'People with disabilities',
  widow: 'Widows',
  orphanage: 'Orphanages',
};

export const DOC_TYPES: { value: string; label: string; category: PifCategory | null }[] = [
  { value: 'ration_aay', label: 'Ration card: Antyodaya (AAY)', category: 'bpl' },
  { value: 'ration_phh', label: 'Ration card: Priority household (PHH)', category: 'bpl' },
  { value: 'udid', label: 'UDID disability card', category: 'disability' },
  { value: 'widow_pension', label: 'Widow pension card', category: 'widow' },
  { value: 'orphanage_registration', label: 'Children’s home registration', category: 'orphanage' },
  { value: 'other', label: 'Other official document', category: null },
];

export type PifSummary = {
  total_donated: number;
  total_given: number;
  committed: number;
  balance: number;
  baskets_delivered: number;
  donors: number;
  bpl: number;
  disability: number;
  widow: number;
  orphanage: number;
  households_supported: number;
};

export type PifMonth = { month: string; donated: number; given: number };

export type PifDelivery = {
  delivered_at: string;
  ward_id: number | null;
  category: PifCategory;
  basket_name: string;
  value: number;
};

export type PifBasket = { id: string; name: string; name_bn: string; contents: string; value: number; emoji: string };

export type PifBeneficiary = {
  id: string;
  label: string;
  category: PifCategory;
  ward_id: number | null;
  area: string | null;
  contact_phone: string | null;
  members: number;
  doc_type: string;
  doc_last4: string | null;
  status: 'active' | 'paused' | 'removed';
  notes: string | null;
  verified_at: string;
  next_review_at: string;
  delivered_this_month: number;
  last_delivered_at: string | null;
};

export type PifDistribution = {
  id: string;
  beneficiary_label: string;
  category: PifCategory;
  ward_id: number | null;
  area: string | null;
  contact_phone: string | null;
  basket_name: string;
  value: number;
  status: 'planned' | 'delivered' | 'cancelled';
  delivery_code: string;
  planned_for: string;
  delivered_at: string | null;
  created_at: string;
};

export type PifDonation = {
  id: string;
  amount: number;
  source: string;
  reference: string | null;
  note: string | null;
  status: string;
  created_at: string;
};

/* Public ------------------------------------------------------------ */

export async function getPifSummary(): Promise<PifSummary> {
  const { data, error } = await supabase.rpc('get_pif_summary');
  if (error) throw error;
  const r = ((data ?? [])[0] ?? {}) as Record<string, unknown>;
  return {
    total_donated: n(r.total_donated),
    total_given: n(r.total_given),
    committed: n(r.committed),
    balance: n(r.balance),
    baskets_delivered: n(r.baskets_delivered),
    donors: n(r.donors),
    bpl: n(r.bpl),
    disability: n(r.disability),
    widow: n(r.widow),
    orphanage: n(r.orphanage),
    households_supported: n(r.households_supported),
  };
}

export async function getPifMonthly(): Promise<PifMonth[]> {
  const { data, error } = await supabase.rpc('get_pif_monthly');
  if (error) throw error;
  return ((data ?? []) as PifMonth[]).map((m) => ({ ...m, donated: n(m.donated), given: n(m.given) }));
}

export async function listPifRecentDeliveries(limit = 20): Promise<PifDelivery[]> {
  const { data, error } = await supabase.rpc('list_pif_recent_deliveries', { p_limit: limit });
  if (error) throw error;
  return ((data ?? []) as PifDelivery[]).map((d) => ({ ...d, value: n(d.value) }));
}

export async function listPifBaskets(): Promise<PifBasket[]> {
  const { data, error } = await supabase.rpc('list_pif_baskets');
  if (error) throw error;
  return ((data ?? []) as PifBasket[]).map((b) => ({ ...b, value: n(b.value) }));
}

export async function getMyPifImpact(): Promise<{ total: number; donations: number }> {
  const { data, error } = await supabase.rpc('get_my_pif_impact');
  if (error) throw error;
  const r = ((data ?? [])[0] ?? {}) as Record<string, unknown>;
  return { total: n(r.total), donations: n(r.donations) };
}

/* Admin ------------------------------------------------------------- */

export async function adminRecordPifDonation(amount: number, reference: string, note: string) {
  const { error } = await supabase.rpc('admin_record_pif_donation', {
    p_amount: amount,
    p_reference: reference,
    p_note: note,
  });
  if (error) throw error;
}

export async function adminListPifDonations(): Promise<PifDonation[]> {
  const { data, error } = await supabase.rpc('admin_list_pif_donations', { p_limit: 100 });
  if (error) throw error;
  return ((data ?? []) as PifDonation[]).map((d) => ({ ...d, amount: n(d.amount) }));
}

export async function adminSavePifBeneficiary(input: {
  id: string | null;
  label: string;
  category: PifCategory;
  wardId: number | null;
  area: string;
  contact: string;
  members: number;
  docType: string;
  docNumber: string;
  notes: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('admin_save_pif_beneficiary', {
    p_id: input.id,
    p_label: input.label,
    p_category: input.category,
    p_ward_id: input.wardId,
    p_area: input.area,
    p_contact: input.contact,
    p_members: input.members,
    p_doc_type: input.docType,
    p_doc_number: input.docNumber,
    p_notes: input.notes,
  });
  if (error) throw error;
  return String(data);
}

export async function adminListPifBeneficiaries(): Promise<PifBeneficiary[]> {
  const { data, error } = await supabase.rpc('admin_list_pif_beneficiaries', { p_include_removed: false });
  if (error) throw error;
  return (data ?? []) as PifBeneficiary[];
}

export async function adminSetPifBeneficiaryStatus(id: string, status: 'active' | 'paused' | 'removed') {
  const { error } = await supabase.rpc('admin_set_pif_beneficiary_status', { p_id: id, p_status: status });
  if (error) throw error;
}

export async function adminCreatePifDistribution(beneficiaryId: string, basketId: string, plannedFor: string): Promise<string> {
  const { data, error } = await supabase.rpc('admin_create_pif_distribution', {
    p_beneficiary_id: beneficiaryId,
    p_basket_id: basketId,
    p_planned_for: plannedFor,
  });
  if (error) throw error;
  return String(data);
}

export async function adminListPifDistributions(status: string | null): Promise<PifDistribution[]> {
  const { data, error } = await supabase.rpc('admin_list_pif_distributions', { p_status: status });
  if (error) throw error;
  return ((data ?? []) as PifDistribution[]).map((d) => ({ ...d, value: n(d.value) }));
}

export async function confirmPifDelivery(distributionId: string, code: string) {
  const { data, error } = await supabase.rpc('confirm_pif_delivery', {
    p_distribution_id: distributionId,
    p_code: code,
  });
  if (error) throw error;
  // A wrong code comes back as { ok: false, message } (not an error) so the
  // server can count wrong attempts.
  const result = (data ?? {}) as { ok?: boolean; message?: string };
  if (!result.ok) throw new Error(result.message || 'That code does not match.');
}

export async function adminCancelPifDistribution(distributionId: string) {
  const { error } = await supabase.rpc('admin_cancel_pif_distribution', { p_distribution_id: distributionId });
  if (error) throw error;
}

/* Helpers ----------------------------------------------------------- */

export const inr = (v: number) => `₹${Math.round(v).toLocaleString('en-IN')}`;

/** Today's date in Kolkata as YYYY-MM-DD (for planned_for). */
export const kolkataToday = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return parts;
};
