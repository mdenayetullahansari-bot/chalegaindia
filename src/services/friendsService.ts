/**
 * Friends and Shabash cheers. Needs
 * supabase/migrations/20261222160000_friends_and_shabash.sql. Entering a
 * friend's code makes you friends both ways; friends see each other's steps.
 */
import { supabase } from '@/lib/supabase';

export type Friend = {
  id: string;
  name: string;
  stepsToday: number;
  stepsWeek: number;
  streak: number;
  cheeredToday: boolean;
  cheeredMeToday: boolean;
};

export async function getMyFriendCode(): Promise<string> {
  const { data, error } = await supabase.rpc('get_my_friend_code');
  if (error) throw error;
  return String(data ?? '');
}

/** Returns the new friend's name. */
export async function addFriendByCode(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('add_friend_by_code', { p_code: code });
  if (error) throw error;
  return String(data ?? '');
}

export async function removeFriend(id: string): Promise<void> {
  const { error } = await supabase.rpc('remove_friend', { p_friend_id: id });
  if (error) throw error;
}

export async function listFriends(): Promise<Friend[]> {
  const { data, error } = await supabase.rpc('list_friends');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: String(r.friend_id),
    name: String(r.name ?? ''),
    stepsToday: Number(r.steps_today) || 0,
    stepsWeek: Number(r.steps_week) || 0,
    streak: Number(r.streak) || 0,
    cheeredToday: r.cheered_today === true,
    cheeredMeToday: r.cheered_me_today === true,
  }));
}

export async function sendShabash(id: string): Promise<void> {
  const { error } = await supabase.rpc('send_shabash', { p_friend_id: id });
  if (error) throw error;
}
