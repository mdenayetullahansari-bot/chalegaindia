/**
 * Daily health score, shared by the Health tab (explore.tsx) and the
 * Daily Health Check-in screen (daily-health-checkin.tsx).
 *
 * The formula is the one both screens used before; do not change the
 * numbers here without also deciding what happens to scores already saved
 * in daily_health_checkins.health_score.
 *
 *   Walking       30 points  (steps / goal, capped at the goal)
 *   Hydration     20 points  (glasses / 8, capped at 8)
 *   Mood          15 points
 *   Activity      15 points
 *   Sleep         10 points
 *   Streak         5 points  (1 point per streak day, up to 5)
 *   Check-in       5 points  (only when checkInCompleted is true)
 *
 *   Total = 100 (capped)
 *
 * The Health tab passes whether today's check-in is done. The check-in
 * screen always passes true, because it is scoring the check-in it saves.
 */

export const HEALTH_SCORE_MAX = {
  walking: 30,
  hydration: 20,
  mood: 15,
  activity: 15,
  sleep: 10,
  streak: 5,
  checkIn: 5,
} as const;

export type HealthScoreInput = {
  steps: number;
  goal: number;
  streak: number;
  mood: string | null | undefined;
  water: number;
  activity: string | null | undefined;
  sleep: string | null | undefined;
  checkInCompleted: boolean;
};

export type HealthScoreBreakdown = {
  walking: number;
  hydration: number;
  mood: number;
  activity: number;
  sleep: number;
  streak: number;
  checkIn: number;
  total: number;
};

const WATER_GLASSES_TARGET = 8;

const MOOD_POINTS: Record<string, number> = {
  great: 15,
  good: 13,
  okay: 9,
  care: 6,
};

const ACTIVITY_POINTS: Record<string, number> = {
  walked: 15,
  movement: 11,
  'not-yet': 3,
};

const SLEEP_POINTS: Record<string, number> = {
  good: 10,
  okay: 7,
  'not-enough': 4,
};

const pointsFor = (
  table: Record<string, number>,
  value: string | null | undefined,
): number =>
  value != null && Object.prototype.hasOwnProperty.call(table, value)
    ? table[value]
    : 0;

export function getHealthScoreBreakdown(
  input: HealthScoreInput,
): HealthScoreBreakdown {
  const stepProgress =
    input.goal > 0 ? Math.min(input.steps / input.goal, 1) : 0;

  const waterProgress = Math.min(input.water / WATER_GLASSES_TARGET, 1);

  const walking = Math.round(stepProgress * HEALTH_SCORE_MAX.walking);
  const hydration = Math.round(waterProgress * HEALTH_SCORE_MAX.hydration);
  const mood = pointsFor(MOOD_POINTS, input.mood);
  const activity = pointsFor(ACTIVITY_POINTS, input.activity);
  const sleep = pointsFor(SLEEP_POINTS, input.sleep);
  const streak = Math.min(input.streak, HEALTH_SCORE_MAX.streak);
  const checkIn = input.checkInCompleted ? HEALTH_SCORE_MAX.checkIn : 0;

  const total = Math.min(
    100,
    walking + hydration + mood + activity + sleep + streak + checkIn,
  );

  return { walking, hydration, mood, activity, sleep, streak, checkIn, total };
}

export function calculateHealthScore(input: HealthScoreInput): number {
  return getHealthScoreBreakdown(input).total;
}
