/**
 * "Find my daily goal": a step goal from the person's own recent walking and
 * the healthy target for their age.
 *
 * Targets match the Fair Score (Lancet Public Health 2022 meta-analysis:
 * the benefit levels off at 8,000-10,000 steps a day under 60 and
 * 6,000-8,000 at 60 and over). The goal starts about 1,000 steps above the
 * person's recent average, rounded to 500, and rises by 500 a week until it
 * reaches the target.
 */

export function healthyTarget(age: number | null): number {
  if (age === null) return 8000;
  if (age <= 30) return 9000;
  if (age <= 50) return 8000;
  if (age <= 70) return 7000;
  return 6000;
}

const roundTo500 = (n: number) => Math.max(1000, Math.round(n / 500) * 500);

export type GoalPlan = {
  /** Average steps on days with any steps, or null with fewer than 3 such days. */
  average: number | null;
  target: number;
  /** The goal to set now. */
  goal: number;
  /** Week by week, starting with this week, ending at the target. At most 8 weeks. */
  weeks: number[];
};

export function planGoal(recentDailySteps: number[], age: number | null): GoalPlan {
  const target = healthyTarget(age);
  const walked = recentDailySteps.filter((s) => s > 0);
  const average = walked.length >= 3 ? Math.round(walked.reduce((a, b) => a + b, 0) / walked.length) : null;
  const start = average === null ? 4000 : average >= target ? roundTo500(average) : Math.min(target, roundTo500(average + 1000));
  const weeks = [start];
  while (weeks.length < 8 && weeks[weeks.length - 1] < target) {
    weeks.push(Math.min(target, weeks[weeks.length - 1] + 500));
  }
  return { average, target, goal: start, weeks };
}
