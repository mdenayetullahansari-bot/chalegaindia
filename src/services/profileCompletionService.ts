/**
 * Finish your profile: ward, age, gender and notifications, then 50 points.
 * Needs supabase/migrations/20261222230000_profile_completion.sql.
 */
import { supabase } from '@/lib/supabase';

export type Gender = 'women' | 'men';

export type ProfileCompletion = {
  name: string | null;
  ward: boolean;
  wardNumber: number | null;
  age: number | null;
  gender: Gender | null;
  notifications: boolean;
  claimed: boolean;
};

export const doneCount = (c: ProfileCompletion) =>
  [c.name !== null, c.ward, c.age !== null, c.gender !== null, c.notifications].filter(Boolean).length;

export const PROFILE_STEPS = 5;

export async function getProfileCompletion(): Promise<ProfileCompletion | null> {
  const { data, error } = await supabase.rpc('get_my_profile_completion');
  if (error) throw error;
  if (!data) return null;
  const r = data as Record<string, unknown>;
  const gender = r.gender === 'women' || r.gender === 'men' ? r.gender : null;
  return {
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : null,
    ward: r.ward === true,
    wardNumber: r.ward_number == null ? null : Number(r.ward_number),
    age: typeof r.age === 'number' ? r.age : null,
    gender,
    notifications: r.notifications === true,
    claimed: r.claimed === true,
  };
}

/** Saves age and/or gender on the signed-in profile. */
export async function saveAgeGender(patch: { age?: number; gender?: Gender; full_name?: string }): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('not signed in');
  const { error } = await supabase.from('profiles').update(patch).eq('id', user.id);
  if (error) throw error;
}

export async function claimProfileBonus(): Promise<number> {
  const { data, error } = await supabase.rpc('claim_profile_complete_bonus');
  if (error) throw error;
  return Number(data) || 0;
}
