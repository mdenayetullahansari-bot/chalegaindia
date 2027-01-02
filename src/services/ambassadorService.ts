/**
 * Ward Ambassadors. Walkers apply; admin approves up to `maxPerWard` per ward
 * (10 by default). Each ambassador's sign-up code is their referral code. Ambassadors
 * see their ward's walking and their earnings: a share of money they bring in
 * plus a monthly active-ward bonus. Never anything for recruiting.
 * Needs supabase/migrations/20261222280000_ward_ambassadors.sql.
 */
import { supabase } from '@/lib/supabase';

export type EarningKind = 'partner' | 'sponsor' | 'challenge' | 'event' | 'order' | 'bonus';
export const INCOME_KINDS: Exclude<EarningKind, 'bonus'>[] = ['partner', 'sponsor', 'challenge', 'event', 'order'];

export type Rates = {
  partnerPct: number;
  sponsorPct: number;
  challengePct: number;
  eventPct: number;
  orderPct: number;
  activeDays: number;
  tier1Walkers: number;
  tier1Bonus: number;
  tier2Walkers: number;
  tier2Bonus: number;
  maxPerWard: number;
};

export type Earning = {
  id?: string;
  month: string;
  kind: EarningKind;
  description: string;
  moneyIn: number;
  ratePct: number | null;
  amount: number;
  tds: number;
  status: 'pending' | 'paid' | 'cancelled';
  paymentRef: string;
};

export type WalkerView = {
  role: 'walker';
  ward: number | null;
  hasName: boolean;
  daysWalked30: number;
  wardTaken: boolean;
  wardCount: number;
  application: { status: 'pending' | 'approved' | 'rejected' | 'withdrawn'; createdAt: string } | null;
  rates: Rates;
};

export type AmbassadorView = {
  role: 'ambassador';
  status: 'active' | 'paused';
  ward: number;
  since: string;
  rates: Rates;
  /** Sign-up code: families who join with it are credited to this ambassador. */
  code: string;
  brought: Brought;
  wardCount: number;
  coAmbassadors: string[];
  activeWalkers: number;
  walkersThisMonth: number;
  walkersToday: number;
  members: number;
  newThisMonth: number;
  topWalkers: { name: string; days: number }[];
  pendingTotal: number;
  paidFy: number;
  earnings: Earning[];
};

export type Brought = { joined: number; joinedMonth: number; walkedMonth: number; active: number };

const num = (v: unknown) => Number(v) || 0;
const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function ratesFrom(r: unknown): Rates {
  const o = (r ?? {}) as Record<string, unknown>;
  return {
    partnerPct: num(o.partner_pct),
    sponsorPct: num(o.sponsor_pct),
    challengePct: num(o.challenge_pct),
    eventPct: num(o.event_pct),
    orderPct: num(o.order_pct),
    activeDays: num(o.active_days),
    tier1Walkers: num(o.tier1_walkers),
    tier1Bonus: num(o.tier1_bonus),
    tier2Walkers: num(o.tier2_walkers),
    tier2Bonus: num(o.tier2_bonus),
    maxPerWard: num(o.max_per_ward) || 10,
  };
}

function broughtFrom(b: unknown): Brought {
  const o = (b ?? {}) as Record<string, unknown>;
  return { joined: num(o.joined), joinedMonth: num(o.joined_month), walkedMonth: num(o.walked_month), active: num(o.active) };
}

function earningFrom(e: Record<string, unknown>): Earning {
  return {
    id: e.id ? str(e.id) : undefined,
    month: str(e.month),
    kind: (INCOME_KINDS as string[]).includes(str(e.kind)) ? (str(e.kind) as EarningKind) : 'bonus',
    description: str(e.description),
    moneyIn: num(e.money_in),
    ratePct: e.rate_pct == null ? null : num(e.rate_pct),
    amount: num(e.amount),
    tds: num(e.tds),
    status: e.status === 'paid' || e.status === 'cancelled' ? e.status : 'pending',
    paymentRef: str(e.payment_ref),
  };
}

export async function getMyAmbassador(): Promise<WalkerView | AmbassadorView> {
  const { data, error } = await supabase.rpc('get_my_ambassador');
  if (error) throw error;
  const r = (data ?? {}) as Record<string, unknown>;
  if (r.role === 'ambassador') {
    return {
      role: 'ambassador',
      status: r.status === 'paused' ? 'paused' : 'active',
      ward: num(r.ward),
      since: str(r.since),
      rates: ratesFrom(r.rates),
      code: str(r.code),
      brought: broughtFrom(r.brought),
      wardCount: num(r.ward_count),
      coAmbassadors: Array.isArray(r.co_ambassadors) ? (r.co_ambassadors as unknown[]).map(str).filter(Boolean) : [],
      activeWalkers: num(r.active_walkers),
      walkersThisMonth: num(r.walkers_this_month),
      walkersToday: num(r.walkers_today),
      members: num(r.members),
      newThisMonth: num(r.new_this_month),
      topWalkers: (Array.isArray(r.top_walkers) ? (r.top_walkers as Record<string, unknown>[]) : []).map((t) => ({
        name: str(t.name),
        days: num(t.days),
      })),
      pendingTotal: num(r.pending_total),
      paidFy: num(r.paid_fy),
      earnings: (Array.isArray(r.earnings) ? (r.earnings as Record<string, unknown>[]) : []).map(earningFrom),
    };
  }
  const app = r.application as Record<string, unknown> | null;
  return {
    role: 'walker',
    ward: r.ward == null ? null : num(r.ward),
    hasName: r.has_name === true,
    daysWalked30: num(r.days_walked_30),
    wardTaken: r.ward_taken === true,
    wardCount: num(r.ward_count),
    application: app
      ? {
          status: (['pending', 'approved', 'rejected', 'withdrawn'] as const).includes(app.status as 'pending')
            ? (app.status as 'pending')
            : 'pending',
          createdAt: str(app.created_at),
        }
      : null,
    rates: ratesFrom(r.rates),
  };
}

export async function applyToBeAmbassador(why: string, community: string, phone: string): Promise<void> {
  const { error } = await supabase.rpc('apply_to_be_ambassador', { p_why: why, p_community: community, p_phone: phone });
  if (error) throw error;
}

export async function withdrawMyApplication(): Promise<void> {
  const { error } = await supabase.rpc('withdraw_my_ambassador_application');
  if (error) throw error;
}

// ---------- Admin ----------

export type Application = {
  id: string;
  name: string;
  ward: number;
  why: string;
  community: string;
  phone: string;
  createdAt: string;
  daysWalked30: number;
  wardTaken: boolean;
  wardCount: number;
};

export type AdminAmbassador = {
  userId: string;
  name: string;
  ward: number;
  status: 'active' | 'paused';
  panOnFile: boolean;
  phone: string;
  since: string;
  code: string;
  wardCount: number;
  brought: Brought;
  activeWalkers: number;
  pendingTotal: number;
  pending: Earning[];
};

export async function adminListApplications(): Promise<Application[]> {
  const { data, error } = await supabase.rpc('admin_list_ambassador_applications');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((a) => ({
    id: str(a.id),
    name: str(a.name),
    ward: num(a.ward),
    why: str(a.why),
    community: str(a.community),
    phone: str(a.phone),
    createdAt: str(a.created_at),
    daysWalked30: num(a.days_walked_30),
    wardTaken: a.ward_taken === true,
    wardCount: num(a.ward_count),
  }));
}

export async function adminDecideApplication(id: string, approve: boolean): Promise<void> {
  const { error } = await supabase.rpc('admin_decide_ambassador_application', { p_id: id, p_approve: approve });
  if (error) throw error;
}

export async function adminListAmbassadors(): Promise<{ rates: Rates; ambassadors: AdminAmbassador[] }> {
  const { data, error } = await supabase.rpc('admin_list_ambassadors');
  if (error) throw error;
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    rates: ratesFrom(r.rates),
    ambassadors: (Array.isArray(r.ambassadors) ? (r.ambassadors as Record<string, unknown>[]) : []).map((a) => ({
      userId: str(a.user_id),
      name: str(a.name),
      ward: num(a.ward),
      status: a.status === 'paused' ? 'paused' : 'active',
      panOnFile: a.pan_on_file === true,
      phone: str(a.phone),
      since: str(a.since),
      code: str(a.code),
      wardCount: num(a.ward_count),
      brought: broughtFrom(a.brought),
      activeWalkers: num(a.active_walkers),
      pendingTotal: num(a.pending_total),
      pending: (Array.isArray(a.pending) ? (a.pending as Record<string, unknown>[]) : []).map(earningFrom),
    })),
  };
}

export async function adminSetAmbassador(userId: string, status: 'active' | 'paused' | 'ended', panOnFile: boolean | null): Promise<void> {
  const { error } = await supabase.rpc('admin_set_ambassador', { p_user: userId, p_status: status, p_pan_on_file: panOnFile });
  if (error) throw error;
}

export async function adminRecordIncome(userId: string, kind: Exclude<EarningKind, 'bonus'>, moneyIn: number, description: string): Promise<number> {
  const { data, error } = await supabase.rpc('admin_record_ambassador_income', {
    p_user: userId,
    p_kind: kind,
    p_money_in: moneyIn,
    p_description: description,
  });
  if (error) throw error;
  return num((data as Record<string, unknown> | null)?.amount);
}

/** `month` = any date in a finished month (YYYY-MM-DD). */
export async function adminComputeBonuses(month: string): Promise<{ added: number; total: number }> {
  const { data, error } = await supabase.rpc('admin_compute_ambassador_bonuses', { p_month: month });
  if (error) throw error;
  const r = (data ?? {}) as Record<string, unknown>;
  return { added: num(r.added), total: num(r.total) };
}

export async function adminMarkPaid(id: string, paymentRef: string): Promise<{ amount: number; tds: number; net: number }> {
  const { data, error } = await supabase.rpc('admin_mark_ambassador_paid', { p_id: id, p_payment_ref: paymentRef });
  if (error) throw error;
  const r = (data ?? {}) as Record<string, unknown>;
  return { amount: num(r.amount), tds: num(r.tds), net: num(r.net) };
}

export async function adminCancelEarning(id: string): Promise<void> {
  const { error } = await supabase.rpc('admin_cancel_ambassador_earning', { p_id: id });
  if (error) throw error;
}

export async function adminSaveRates(r: Rates): Promise<void> {
  const { error } = await supabase.rpc('admin_save_ambassador_rates', {
    p_partner: r.partnerPct,
    p_sponsor: r.sponsorPct,
    p_challenge: r.challengePct,
    p_event: r.eventPct,
    p_order: r.orderPct,
    p_active_days: r.activeDays,
    p_tier1_walkers: r.tier1Walkers,
    p_tier1_bonus: r.tier1Bonus,
    p_tier2_walkers: r.tier2Walkers,
    p_tier2_bonus: r.tier2Bonus,
    p_max_per_ward: r.maxPerWard,
  });
  if (error) throw error;
}

/** First day of last month, YYYY-MM-DD. */
export function lastMonthStart(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

// ---------- Ward walk (set by the ambassador, seen by the ward) ----------

export type WardAmbassador = {
  ward: number;
  name: string;
  since: string;
  isMe: boolean;
  /** ISO weekdays, 1 = Monday … 7 = Sunday. */
  days: number[];
  time: string;
  place: string;
  note: string;
};

function wardAmbassadorFrom(r: Record<string, unknown>): WardAmbassador {
  return {
    ward: Number(r.ward) || 0,
    name: typeof r.name === 'string' ? r.name : '',
    since: typeof r.since === 'string' ? r.since : '',
    isMe: r.is_me === true,
    days: Array.isArray(r.days) ? (r.days as unknown[]).map(Number).filter((d) => d >= 1 && d <= 7) : [],
    time: typeof r.time === 'string' ? r.time : '',
    place: typeof r.place === 'string' ? r.place : '',
    note: typeof r.note === 'string' ? r.note : '',
  };
}

/** You, if you are one of your ward's ambassadors, or else its longest-serving one. */
export async function getMyWardAmbassador(): Promise<WardAmbassador | null> {
  return (await getWardAmbassadors())[0] ?? null;
}

/** Every active ambassador in your ward, you first. */
export async function getWardAmbassadors(): Promise<WardAmbassador[]> {
  const { data, error } = await supabase.rpc('get_my_ward_ambassador');
  if (error) throw error;
  if (!data || typeof data !== 'object') return [];
  const r = data as Record<string, unknown>;
  const list = Array.isArray(r.ambassadors) ? (r.ambassadors as Record<string, unknown>[]) : [r];
  return list.map(wardAmbassadorFrom);
}

export async function setMyAmbassadorWalk(days: number[], time: string, place: string, note: string): Promise<void> {
  const { error } = await supabase.rpc('set_my_ambassador_walk', { p_days: days, p_time: time, p_place: place, p_note: note });
  if (error) throw error;
}
