/**
 * Fair Score: the ward leaderboard that is fair to every age.
 *
 * Needs supabase/migrations/20261222100000_ward_fair_scores.sql. With no
 * ward set, the board covers all of Kolkata. The score
 * is the last 7 days' average daily steps as a percentage of the healthy
 * target for the walker's age (9,000 / 8,000 / 7,000 / 6,000).
 */
import { supabase } from '@/lib/supabase';

export type FairScoreRow = {
  rank: number;
  name: string;
  /** '18–30', '31–50', '51–70', '71+' or 'Open'. */
  ageGroup: string;
  averageSteps: number;
  targetSteps: number;
  score: number;
  isMe: boolean;
  /** True when the caller has no ward set, so the board covers all of Kolkata. */
  isCitywide: boolean;
};

export async function listWardFairScores(): Promise<FairScoreRow[]> {
  const { data, error } = await supabase.rpc('get_ward_fair_scores');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    rank: Number(r.rank) || 0,
    name: String(r.display_name ?? ''),
    ageGroup: String(r.age_group ?? 'Open'),
    averageSteps: Number(r.average_steps) || 0,
    targetSteps: Number(r.target_steps) || 8000,
    score: Number(r.score) || 0,
    isMe: r.is_me === true,
    isCitywide: r.is_citywide === true,
  }));
}
