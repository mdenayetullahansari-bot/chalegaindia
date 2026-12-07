/**
 * Family Health Circle (Milestone 7).
 *
 * Needs supabase/migrations/20261204100000_family_health_circle.sql; only
 * used while FEATURES.familyCircle is on. Every call is one of that
 * migration's functions: the app never reads the circle tables directly.
 *
 * Members see each other's steps today, step goal, walking streak and
 * whether today's check-in is done, only while that person's sharing is on.
 */
import { inviteLink } from '@/lib/invite';
import { supabase } from '@/lib/supabase';

export type MyCircle = {
  circleId: string;
  name: string;
  isOwner: boolean;
  /** Only for the owner. */
  inviteCode: string | null;
  memberCount: number;
  mySharing: boolean;
};

export type CircleMember = {
  userId: string;
  name: string;
  isOwner: boolean;
  isMe: boolean;
  sharing: boolean;
  /** Null when this member doesn't share. */
  stepsToday: number | null;
  stepGoal: number | null;
  streakDays: number | null;
  checkedInToday: boolean | null;
};

export const FAMILY_LIMITS = { nameMin: 2, nameMax: 40, codeLength: 8, members: 12 } as const;

const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function getMyCircle(): Promise<MyCircle | null> {
  const { data, error } = await supabase.rpc('family_get_my_circle');
  if (error) throw error;
  const row = (data as Record<string, unknown>[] | null)?.[0];
  if (!row) return null;
  return {
    circleId: String(row.circle_id),
    name: String(row.name),
    isOwner: row.is_owner === true,
    inviteCode: (row.invite_code as string | null) ?? null,
    memberCount: Number(row.member_count) || 0,
    mySharing: row.my_sharing === true,
  };
}

export async function listMembers(): Promise<CircleMember[]> {
  const { data, error } = await supabase.rpc('family_list_members');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    userId: String(r.user_id),
    name: String(r.name),
    isOwner: r.is_owner === true,
    isMe: r.is_me === true,
    sharing: r.sharing === true,
    stepsToday: numOrNull(r.steps_today),
    stepGoal: numOrNull(r.step_goal),
    streakDays: numOrNull(r.streak_days),
    checkedInToday: r.checked_in_today === null || r.checked_in_today === undefined ? null : r.checked_in_today === true,
  }));
}

export async function createCircle(name: string): Promise<{ id: string; code: string }> {
  const { data, error } = await supabase.rpc('family_create_circle', { p_name: name.trim() });
  if (error) throw error;
  const r = data as { id: string; code: string };
  return { id: String(r.id), code: String(r.code) };
}

/** Returns the circle's name, or throws with a message to show. */
export async function joinWithCode(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('family_join_with_code', { p_code: code.trim() });
  if (error) throw error;
  const r = data as { ok: boolean; name?: string; message?: string };
  if (!r.ok) throw new Error(r.message ?? 'That code didn’t work.');
  return r.name ?? 'the circle';
}

export async function setSharing(sharing: boolean): Promise<void> {
  const { error } = await supabase.rpc('family_set_sharing', { p_sharing: sharing });
  if (error) throw error;
}

export async function leaveCircle(): Promise<void> {
  const { error } = await supabase.rpc('family_leave_circle');
  if (error) throw error;
}

export async function removeMember(userId: string): Promise<void> {
  const { error } = await supabase.rpc('family_remove_member', { p_user_id: userId });
  if (error) throw error;
}

export async function newInviteCode(): Promise<string> {
  const { data, error } = await supabase.rpc('family_new_invite_code');
  if (error) throw error;
  return String(data);
}

/** Text for the share sheet when inviting someone. */
export const inviteText = (circleName: string, code: string) =>
  `Join our family health circle "${circleName}" on Chalega Kolkata so we can cheer each other on.

` +
  `Tap to join: ${inviteLink({ family: code })}

` +
  `Or open Chalega Kolkata → More → Family Health Circle and enter the code ${code}.`;
