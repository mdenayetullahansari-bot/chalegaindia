/**
 * Walk for a cause. Needs supabase/migrations/20261222150000_walk_for_a_cause.sql.
 * A sponsor pays a cause per kilometre walked by supporters, up to a budget.
 * Chalega never holds the money.
 */
import { supabase } from '@/lib/supabase';

export type CauseCampaign = {
  id: string;
  title: string;
  description: string;
  emoji: string;
  causePartner: string;
  sponsorName: string;
  rupeesPerKm: number;
  budgetRupees: number;
  startsOn: string;
  endsOn: string;
  active: boolean;
  supporters: number;
  totalKm: number;
  raisedRupees: number;
  joined: boolean;
  myKm: number;
};

export type CauseInput = Omit<CauseCampaign, 'id' | 'supporters' | 'totalKm' | 'raisedRupees' | 'joined' | 'myKm'>;

const text = (v: unknown) => (typeof v === 'string' ? v : '');

/** Open causes; with all = true (admins) every campaign. */
export async function listCauses(all = false): Promise<CauseCampaign[]> {
  const { data, error } = await supabase.rpc('list_cause_campaigns', { p_all: all });
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: text(r.id),
    title: text(r.title),
    description: text(r.description),
    emoji: text(r.emoji) || '💚',
    causePartner: text(r.cause_partner),
    sponsorName: text(r.sponsor_name),
    rupeesPerKm: Number(r.rupees_per_km) || 0,
    budgetRupees: Number(r.budget_rupees) || 0,
    startsOn: text(r.starts_on),
    endsOn: text(r.ends_on),
    active: r.active === true,
    supporters: Number(r.supporters) || 0,
    totalKm: Number(r.total_km) || 0,
    raisedRupees: Number(r.raised_rupees) || 0,
    joined: r.joined === true,
    myKm: Number(r.my_km) || 0,
  }));
}

export async function joinCause(id: string): Promise<void> {
  const { error } = await supabase.rpc('join_cause_campaign', { p_campaign_id: id });
  if (error) throw error;
}

export async function adminSaveCause(id: string | null, c: CauseInput): Promise<string> {
  const { data, error } = await supabase.rpc('admin_save_cause_campaign', {
    p_id: id,
    p_title: c.title,
    p_description: c.description,
    p_emoji: c.emoji,
    p_cause_partner: c.causePartner,
    p_sponsor_name: c.sponsorName,
    p_rupees_per_km: c.rupeesPerKm,
    p_budget_rupees: c.budgetRupees,
    p_starts_on: c.startsOn,
    p_ends_on: c.endsOn,
    p_active: c.active,
  });
  if (error) throw error;
  return text(data);
}

/** "₹12,500". */
export const rupees = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
