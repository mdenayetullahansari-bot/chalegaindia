/**
 * Community challenges (Milestone 7).
 *
 * Needs supabase/migrations/20261204120000_community_challenges.sql; only
 * used while FEATURES.communityChallenges is on. Every call is one of that
 * migration's functions: the app never reads the challenge tables directly.
 *
 * Challenges repeat each week or month. Progress comes from data the app
 * already saves (daily steps and health check-ins), so there is nothing extra
 * to log. Other people only ever appear as totals.
 */
import { supabase } from '@/lib/supabase';

export type ChallengeMetric = 'steps' | 'active_days' | 'checkin_days';

export type Challenge = {
  id: string;
  slug: string;
  title: string;
  description: string;
  metric: ChallengeMetric;
  target: number;
  cadence: 'weekly' | 'monthly';
  icon: string;
  periodStart: string;
  periodEnd: string;
  daysLeft: number;
  joined: boolean;
  myProgress: number;
  participants: number;
  finished: number;
  /** Null until at least 3 people joined. */
  communityProgress: number | null;
};

const METRICS: ChallengeMetric[] = ['steps', 'active_days', 'checkin_days'];

export async function listChallenges(): Promise<Challenge[]> {
  const { data, error } = await supabase.rpc('challenge_list');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? [])
    .filter((r) => METRICS.includes(r.metric as ChallengeMetric))
    .map((r) => ({
      id: String(r.challenge_id),
      slug: String(r.slug),
      title: String(r.title),
      description: String(r.description ?? ''),
      metric: r.metric as ChallengeMetric,
      target: Number(r.target) || 1,
      cadence: r.cadence === 'monthly' ? 'monthly' : 'weekly',
      icon: String(r.icon ?? 'trophy'),
      periodStart: String(r.period_start),
      periodEnd: String(r.period_end),
      daysLeft: Number(r.days_left) || 0,
      joined: r.joined === true,
      myProgress: Number(r.my_progress) || 0,
      participants: Number(r.participants) || 0,
      finished: Number(r.finished) || 0,
      communityProgress:
        r.community_progress === null || r.community_progress === undefined ? null : Number(r.community_progress),
    }));
}

export async function joinChallenge(id: string): Promise<void> {
  const { error } = await supabase.rpc('challenge_join', { p_challenge_id: id });
  if (error) throw error;
}

export async function leaveChallenge(id: string): Promise<void> {
  const { error } = await supabase.rpc('challenge_leave', { p_challenge_id: id });
  if (error) throw error;
}

/** "12,400 of 50,000 steps", "3 of 5 days". */
export function progressLabel(metric: ChallengeMetric, value: number, target: number): string {
  const n = (x: number) => Math.round(x).toLocaleString('en-IN');
  if (metric === 'steps') return `${n(value)} of ${n(target)} steps`;
  return `${n(value)} of ${n(target)} days`;
}

/** Combined progress in words, e.g. "1,20,000 steps together". */
export function communityLabel(metric: ChallengeMetric, value: number): string {
  const n = Math.round(value).toLocaleString('en-IN');
  if (metric === 'steps') return `${n} steps together`;
  if (metric === 'active_days') return `${n} active days together`;
  return `${n} check-ins together`;
}

export function daysLeftLabel(daysLeft: number): string {
  if (daysLeft <= 0) return 'Ends today';
  return `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`;
}
