/**
 * Chalega fitness check: a 6-minute walk, scored by steps per minute
 * (cadence). About 100 steps a minute is moderate-intensity walking for adults
 * (Tudor-Locke et al., Br J Sports Med 2018); 120+ is vigorous for most.
 * WHO advises 150 minutes of moderate activity a week, about 22 a day.
 *
 * The plan joins the result with the person's own recent walking (planGoal):
 * the step goal is capped for gentle and steady walkers so it stays reachable,
 * and each level gets daily minutes at a target pace.
 */
import type { GoalPlan } from '@/lib/goalPlan';

export const CHECK_SECONDS = 6 * 60;
/** Shortest walk that still gives a result, if the person stops early. */
export const MIN_CHECK_SECONDS = 2 * 60;

export type FitnessLevel = 'gentle' | 'steady' | 'active' | 'brisk' | 'strong';
export const LEVELS: FitnessLevel[] = ['gentle', 'steady', 'active', 'brisk', 'strong'];

export function cadenceOf(steps: number, seconds: number): number {
  return Math.round((steps * 60) / Math.max(seconds, 1));
}

export function levelFor(cadence: number): FitnessLevel {
  if (cadence >= 120) return 'strong';
  if (cadence >= 100) return 'brisk';
  if (cadence >= 90) return 'active';
  if (cadence >= 70) return 'steady';
  return 'gentle';
}

export type FitnessPlan = {
  level: FitnessLevel;
  cadence: number;
  /** Daily step goal to set now. */
  goal: number;
  /** Minutes a day at the target pace, in short walks of at least 10 minutes. */
  minutesPerDay: number;
  /** Steps a minute to aim for during those minutes. */
  targetCadence: number;
  /** Date to do the check again, 4 weeks on (YYYY-MM-DD). */
  retestOn: string;
};

const CAP: Record<FitnessLevel, number | null> = { gentle: 4000, steady: 6000, active: null, brisk: null, strong: null };
const MINUTES: Record<FitnessLevel, number> = { gentle: 10, steady: 15, active: 20, brisk: 22, strong: 30 };

export function planFromCheck(cadence: number, recent: GoalPlan, today = new Date()): FitnessPlan {
  const level = levelFor(cadence);
  const cap = CAP[level];
  const goal = Math.max(1000, Math.min(50000, cap === null ? recent.goal : Math.min(recent.goal, cap)));
  const targetCadence = level === 'strong' ? 120 : level === 'brisk' || level === 'active' ? 100 : Math.min(100, Math.round((cadence + 10) / 5) * 5);
  const retest = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 28);
  const retestOn = `${retest.getFullYear()}-${String(retest.getMonth() + 1).padStart(2, '0')}-${String(retest.getDate()).padStart(2, '0')}`;
  return { level, cadence, goal, minutesPerDay: MINUTES[level], targetCadence, retestOn };
}
