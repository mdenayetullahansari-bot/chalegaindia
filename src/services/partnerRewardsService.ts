/**
 * Local partner rewards: Chalega Points buy offers from Kolkata shops.
 *
 * Needs supabase/migrations/20261222110000_partner_rewards.sql. Redeeming
 * gives a code (CK-XXXXXX) that the walker shows at the shop and marks as
 * used there. Each walker can redeem each offer once.
 */
import { supabase } from '@/lib/supabase';

export type PartnerCode = {
  code: string;
  rewardId: string;
  title: string;
  emoji: string;
  partnerName: string;
  partnerArea: string;
  terms: string;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
};

export type PartnerOffer = {
  id: string;
  emoji: string;
  title: string;
  description: string;
  partnerName: string;
  partnerArea: string;
  cost: number;
  stock: number | null;
  validUntil: string | null;
  terms: string;
  active: boolean;
  redeemed: number;
  used: number;
};

export type PartnerOfferInput = {
  title: string;
  description: string;
  partnerName: string;
  partnerArea: string;
  cost: number;
  stock: number | null;
  validUntil: string | null;
  terms: string;
  emoji: string;
  active: boolean;
};

const text = (v: unknown) => (typeof v === 'string' ? v : '');

export async function redeemPartnerReward(rewardId: string): Promise<{ code: string; alreadyRedeemed: boolean }> {
  const { data, error } = await supabase.rpc('redeem_partner_reward', { p_reward_id: rewardId });
  if (error) throw error;
  const r = (data ?? {}) as Record<string, unknown>;
  return { code: text(r.code), alreadyRedeemed: r.already_redeemed === true };
}

export async function listMyPartnerCodes(): Promise<PartnerCode[]> {
  const { data, error } = await supabase.rpc('get_my_partner_codes');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    code: text(r.code),
    rewardId: text(r.reward_id),
    title: text(r.title),
    emoji: text(r.emoji) || '🎁',
    partnerName: text(r.partner_name),
    partnerArea: text(r.partner_area),
    terms: text(r.terms),
    createdAt: text(r.created_at),
    expiresAt: text(r.expires_at),
    usedAt: r.used_at ? text(r.used_at) : null,
  }));
}

/** Tapped in front of the shopkeeper. A code works once. */
export async function markPartnerCodeUsed(code: string): Promise<void> {
  const { error } = await supabase.rpc('use_my_partner_code', { p_code: code });
  if (error) throw error;
}

export async function adminListPartnerOffers(): Promise<PartnerOffer[]> {
  const { data, error } = await supabase.rpc('admin_list_partner_rewards');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: text(r.id),
    emoji: text(r.emoji) || '🎁',
    title: text(r.title),
    description: text(r.description),
    partnerName: text(r.partner_name),
    partnerArea: text(r.partner_area),
    cost: Number(r.cost) || 0,
    stock: r.stock === null || r.stock === undefined ? null : Number(r.stock),
    validUntil: r.valid_until ? text(r.valid_until) : null,
    terms: text(r.terms),
    active: r.active === true,
    redeemed: Number(r.redeemed) || 0,
    used: Number(r.used) || 0,
  }));
}

export async function adminSavePartnerOffer(id: string | null, o: PartnerOfferInput): Promise<string> {
  const { data, error } = await supabase.rpc('admin_save_partner_reward', {
    p_id: id,
    p_title: o.title,
    p_description: o.description,
    p_partner_name: o.partnerName,
    p_partner_area: o.partnerArea,
    p_cost: o.cost,
    p_stock: o.stock,
    p_valid_until: o.validUntil,
    p_terms: o.terms,
    p_emoji: o.emoji,
    p_active: o.active,
  });
  if (error) throw error;
  return text(data);
}
