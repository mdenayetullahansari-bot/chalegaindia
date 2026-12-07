/**
 * Walking milestones worth a share card: a 7, 30 or 100-day walking streak
 * and the first 10,000-step day. (A finished fitness programme has its own
 * share card on the session screen, see fitness-session.tsx.)
 *
 * Each walking milestone is offered once per phone (remembered in
 * AsyncStorage), and only when the person taps a share button does anything
 * leave the app. Steps and streaks only: never health data.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const STREAK_MILESTONES = [7, 30, 100] as const;
export type StreakMilestone = (typeof STREAK_MILESTONES)[number];
export const BIG_DAY_STEPS = 10000;

export type Milestone =
  | { kind: 'streak'; days: StreakMilestone }
  | { kind: 'bigDay'; steps: number };

export const milestoneId = (m: Milestone): string =>
  m.kind === 'streak' ? `streak-${m.days}` : 'big-day';

/** The walking milestones reached now, biggest first. */
export function walkMilestones(streakDays: number, stepsByDate: Map<string, number>): Milestone[] {
  const found: Milestone[] = [];
  for (const days of [...STREAK_MILESTONES].reverse()) {
    if (streakDays >= days) found.push({ kind: 'streak', days });
  }
  const best = Math.max(0, ...stepsByDate.values());
  if (best >= BIG_DAY_STEPS) found.push({ kind: 'bigDay', steps: best });
  return found;
}

const SEEN_KEY = 'chalega_milestones_seen';

async function readSeen(): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(SEEN_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

/**
 * The milestone to offer now, or null. When a long streak is reached the
 * smaller streak milestones count as seen too, so a 35-day streak offers the
 * 30-day card once, not the 7-day card afterwards.
 */
export async function nextMilestone(candidates: Milestone[]): Promise<Milestone | null> {
  const seen = await readSeen();
  return candidates.find((m) => !seen.has(milestoneId(m))) ?? null;
}

/** Don't offer this milestone (and smaller streaks) again on this phone. */
export async function markMilestoneSeen(m: Milestone): Promise<void> {
  const seen = await readSeen();
  seen.add(milestoneId(m));
  if (m.kind === 'streak') {
    for (const days of STREAK_MILESTONES) if (days <= m.days) seen.add(`streak-${days}`);
  }
  try {
    await AsyncStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
  } catch (e) {
    console.log('Could not save milestone:', e);
  }
}
