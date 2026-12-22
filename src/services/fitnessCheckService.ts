/** Saves and lists Chalega fitness checks. Needs 20261222210000_fitness_checks.sql. */
import { supabase } from '@/lib/supabase';
import { LEVELS, type FitnessLevel } from '@/lib/fitnessPlan';

export type FitnessCheck = {
  id: string;
  steps: number;
  durationS: number;
  cadence: number;
  level: FitnessLevel;
  goalSet: number | null;
  createdAt: string;
};

/** Saves the check and, when goalSet is given, makes it the daily step goal. */
export async function saveFitnessCheck(steps: number, durationS: number, goalSet: number | null): Promise<void> {
  const { error } = await supabase.rpc('save_fitness_check', { p_steps: steps, p_duration_s: durationS, p_goal_set: goalSet });
  if (error) throw error;
}

export async function listMyFitnessChecks(): Promise<FitnessCheck[]> {
  const { data, error } = await supabase.rpc('get_my_fitness_checks');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: String(r.id),
    steps: Number(r.steps) || 0,
    durationS: Number(r.duration_s) || 0,
    cadence: Number(r.cadence) || 0,
    level: LEVELS.includes(r.level as FitnessLevel) ? (r.level as FitnessLevel) : 'gentle',
    goalSet: r.goal_set == null ? null : Number(r.goal_set),
    createdAt: String(r.created_at ?? ''),
  }));
}

/** Age and recent daily steps, for the plan. */
export async function loadPlanInputs(): Promise<{ age: number | null; recent: number[] }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { age: null, recent: [] };
  const start = new Date();
  start.setDate(start.getDate() - 14);
  const key = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
  const [{ data: rows }, { data: profile }] = await Promise.all([
    supabase.from('daily_steps').select('steps').eq('user_id', user.id).gte('step_date', key),
    supabase.from('profiles').select('age').eq('id', user.id).maybeSingle(),
  ]);
  return {
    age: typeof profile?.age === 'number' ? profile.age : null,
    recent: (rows ?? []).map((r) => Number(r.steps) || 0),
  };
}
