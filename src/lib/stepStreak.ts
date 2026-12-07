/**
 * The walking streak: days in a row with steps, with one rest day a week.
 *
 * - Today counts once it has steps; until then it doesn't break the streak
 *   (so the morning doesn't show 0).
 * - A single day without steps is a rest day: it doesn't add to the streak
 *   but doesn't end it, as long as no other rest day was used in the 7 days
 *   before it. Two missed days in a row always end the streak.
 *
 * Why: an all-or-nothing streak makes one missed day feel like failure, and
 * people often give up then. A small allowance keeps the habit going.
 *
 * Same rule as public.chalega_step_streak (family circle), see
 * supabase/migrations/20261207100000_streak_rest_day.sql. Home, Walk and the
 * Health tab all use this function.
 */

export const REST_DAY_GAP = 7;
const LOOK_BACK_DAYS = 366;

export type StepStreak = {
  days: number;
  /** Rest days the streak used, newest first, as "YYYY-MM-DD". */
  restDays: string[];
  /** True when a rest day was used in the last 7 days (so a miss now ends the streak). */
  restUsedRecently: boolean;
};

const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** `todayKey` is the local "YYYY-MM-DD" for today; `stepsByDate` maps dates to step totals. */
export function stepStreak(stepsByDate: Map<string, number>, todayKey: string): StepStreak {
  let days = 0;
  const restDays: string[] = [];
  let pending: { key: string; offset: number } | null = null;
  let lastRestOffset: number | null = null;
  const cursor = new Date(`${todayKey}T00:00:00`);

  for (let offset = 0; offset < LOOK_BACK_DAYS; offset += 1) {
    const key = dateKey(cursor);
    cursor.setDate(cursor.getDate() - 1);
    if ((stepsByDate.get(key) ?? 0) > 0) {
      days += 1;
      if (pending) {
        restDays.push(pending.key);
        pending = null;
      }
      continue;
    }
    if (offset === 0) continue;
    if (!pending && (lastRestOffset === null || offset - lastRestOffset >= REST_DAY_GAP)) {
      pending = { key, offset };
      lastRestOffset = offset;
      continue;
    }
    break;
  }

  const lastConfirmed = restDays.length > 0 ? restDays[0] : null;
  const recentLimit = new Date(`${todayKey}T00:00:00`);
  recentLimit.setDate(recentLimit.getDate() - (REST_DAY_GAP - 1));
  return {
    days,
    restDays,
    restUsedRecently: lastConfirmed !== null && lastConfirmed >= dateKey(recentLimit),
  };
}

/** For rows straight from daily_steps. */
export function stepStreakFromRows(rows: { step_date: string; steps: number | null }[], todayKey: string): StepStreak {
  const map = new Map<string, number>();
  for (const row of rows) map.set(row.step_date, Math.max(0, Number(row.steps) || 0));
  return stepStreak(map, todayKey);
}
