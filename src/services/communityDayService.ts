/**
 * Monthly Community Day: one Sunday a month when the whole city walks.
 * Needs supabase/migrations/20261222200000_community_day.sql.
 */
import { supabase } from '@/lib/supabase';

export const COMMUNITY_DAY_STEPS = 5000;

export type CommunityDay = {
  day: string;
  title: string;
  meetTime: string;
  meetNote: string;
  isToday: boolean;
  canClaim: boolean;
  claimedPoints: number | null;
  mySteps: number;
  cityWalkers: number;
  citySteps: number;
  maidans: string[];
};

export type AdminCommunityDay = {
  day: string;
  title: string;
  meetTime: string;
  meetNote: string;
  remindedAt: string | null;
  claims: number;
};

export type CommunityBonus = { total: number; doubled: number; walk: number; maidan: number };

const text = (v: unknown) => (typeof v === 'string' ? v : '');

export async function listCommunityDays(): Promise<CommunityDay[]> {
  const { data, error } = await supabase.rpc('get_community_days');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    day: text(r.day),
    title: text(r.title),
    meetTime: text(r.meet_time),
    meetNote: text(r.meet_note),
    isToday: r.is_today === true,
    canClaim: r.can_claim === true,
    claimedPoints: r.claimed_points == null ? null : Number(r.claimed_points),
    mySteps: Number(r.my_steps) || 0,
    cityWalkers: Number(r.city_walkers) || 0,
    citySteps: Number(r.city_steps) || 0,
    maidans: Array.isArray(r.maidans) ? (r.maidans as unknown[]).map(String) : [],
  }));
}

export async function claimCommunityDayBonus(day: string): Promise<CommunityBonus> {
  const { data, error } = await supabase.rpc('claim_community_day_bonus', { p_day: day });
  if (error) throw error;
  const r = (data ?? {}) as Record<string, unknown>;
  return { total: Number(r.total) || 0, doubled: Number(r.doubled) || 0, walk: Number(r.walk) || 0, maidan: Number(r.maidan) || 0 };
}

/** Days until `day` (YYYY-MM-DD) in Kolkata; 0 today, negative if past. */
export function daysUntil(day: string, now = new Date()): number {
  const today = new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  return Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** "Sun 24 Jan" for a YYYY-MM-DD date. */
export function shortDate(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export async function adminListCommunityDays(): Promise<AdminCommunityDay[]> {
  const { data, error } = await supabase.rpc('admin_list_community_days');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    day: text(r.day),
    title: text(r.title),
    meetTime: text(r.meet_time),
    meetNote: text(r.meet_note),
    remindedAt: r.reminded_at ? text(r.reminded_at) : null,
    claims: Number(r.claims) || 0,
  }));
}

export async function adminSaveCommunityDay(input: { day: string; title: string; meetTime: string; meetNote: string }): Promise<void> {
  const { error } = await supabase.rpc('admin_save_community_day', {
    p_day: input.day,
    p_title: input.title,
    p_meet_time: input.meetTime,
    p_meet_note: input.meetNote,
  });
  if (error) throw error;
}

export async function adminDeleteCommunityDay(day: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_community_day', { p_day: day });
  if (error) throw error;
}

/** Returns how many phones the reminder went to. */
export async function adminSendCommunityDayReminder(day: string): Promise<number> {
  const { data, error } = await supabase.rpc('admin_send_community_day_reminder', { p_day: day });
  if (error) throw error;
  return Number(data) || 0;
}
