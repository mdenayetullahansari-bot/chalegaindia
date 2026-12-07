/**
 * Weekly report (Milestone 6): this week compared with the week before.
 *
 * "This week" is the last 7 days including today; "last week" is the 7 days
 * before that. Pure functions only, so the comparison can be tested without
 * the app. A metric with no data in a week shows "—" and no comparison.
 *
 * A change only counts as better or worse when it is bigger than the small
 * thresholds below, so day-to-day noise reads as "about the same".
 *
 * Text comes from the words passed in (en/bn/hi `report`); types only.
 */
import type { Strings } from '@/lib/i18n/en';

export type ReportWords = Strings['report'];
type MetricKey = keyof ReportWords['labels'];

export type WeekData = {
  /** Steps for each of the 7 days (0 when none). */
  steps: number[];
  stepGoal: number;
  checkIns: { mood: string; water: number; sleep: string; score: number | null }[];
  /** Sleep log nights in the week, in minutes. */
  sleepMinutes: number[];
  /** Blood pressure readings in the week. */
  bp: { systolic: number; diastolic: number }[];
};

export type Trend = 'better' | 'worse' | 'same';

export type ReportRow = {
  id: string;
  label: string;
  /** This week's value, formatted, or "—". */
  value: string;
  /** Last week's value, formatted, or null when there was none. */
  previous: string | null;
  /** Null when either week has no data. */
  trend: Trend | null;
};

/** How big a change must be to count (in each metric's own unit). */
export const REPORT_THRESHOLDS = {
  stepsPercent: 10,
  days: 1,
  score: 3,
  water: 0.5,
  sleepMinutes: 15,
  systolic: 5,
} as const;

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const fmtInt = (n: number) => Math.round(n).toLocaleString('en-IN');
const fmtHours = (w: ReportWords, minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m === 60 ? w.duration(h + 1, 0) : w.duration(h, m);
};

/** Row id → its words. Ids are stable (used as React keys). */
const ID_KEY: Record<string, MetricKey> = {
  steps: 'steps',
  'goal-days': 'goalDays',
  'check-ins': 'checkIns',
  score: 'score',
  water: 'water',
  mood: 'mood',
  sleep: 'sleep',
  bp: 'bp',
};

/** higherIsBetter: compare cur and prev against a threshold. */
function trendOf(cur: number | null, prev: number | null, threshold: number, higherIsBetter = true): Trend | null {
  if (cur === null || prev === null) return null;
  const diff = cur - prev;
  if (Math.abs(diff) < threshold) return 'same';
  return diff > 0 === higherIsBetter ? 'better' : 'worse';
}

function stepsTrend(cur: number, prev: number): Trend | null {
  if (prev === 0 && cur === 0) return null;
  if (prev === 0) return 'better';
  const pct = ((cur - prev) / prev) * 100;
  if (Math.abs(pct) < REPORT_THRESHOLDS.stepsPercent) return 'same';
  return pct > 0 ? 'better' : 'worse';
}

const hasSteps = (w: WeekData) => w.steps.some((s) => s > 0);

export function compareWeeks(cur: WeekData, prev: WeekData, w: ReportWords): ReportRow[] {
  const rows: ReportRow[] = [];

  // Steps: daily average.
  const curSteps = cur.steps.reduce((a, b) => a + b, 0) / 7;
  const prevSteps = prev.steps.reduce((a, b) => a + b, 0) / 7;
  rows.push({
    id: 'steps',
    label: w.labels.steps,
    value: hasSteps(cur) ? fmtInt(curSteps) : '—',
    previous: hasSteps(prev) ? fmtInt(prevSteps) : null,
    trend: hasSteps(cur) || hasSteps(prev) ? stepsTrend(curSteps, prevSteps) : null,
  });

  // Step goal days.
  const goalDays = (w: WeekData) => (w.stepGoal > 0 ? w.steps.filter((s) => s >= w.stepGoal).length : 0);
  rows.push({
    id: 'goal-days',
    label: w.labels.goalDays,
    value: w.ofDays(goalDays(cur)),
    previous: w.ofDays(goalDays(prev)),
    trend: hasSteps(cur) || hasSteps(prev) ? trendOf(goalDays(cur), goalDays(prev), REPORT_THRESHOLDS.days) : null,
  });

  // Check-ins.
  rows.push({
    id: 'check-ins',
    label: w.labels.checkIns,
    value: w.ofDays(cur.checkIns.length),
    previous: w.ofDays(prev.checkIns.length),
    trend:
      cur.checkIns.length || prev.checkIns.length
        ? trendOf(cur.checkIns.length, prev.checkIns.length, REPORT_THRESHOLDS.days)
        : null,
  });

  // Average health score (saved with each check-in).
  const score = (w: WeekData) => avg(w.checkIns.map((c) => c.score).filter((s): s is number => typeof s === 'number'));
  const cs = score(cur);
  const ps = score(prev);
  rows.push({
    id: 'score',
    label: w.labels.score,
    value: cs === null ? '—' : fmtInt(cs),
    previous: ps === null ? null : fmtInt(ps),
    trend: trendOf(cs, ps, REPORT_THRESHOLDS.score),
  });

  // Water: average glasses on check-in days.
  const water = (w: WeekData) => avg(w.checkIns.map((c) => c.water));
  const cw = water(cur);
  const pw = water(prev);
  const fmtWater = (n: number) => w.glasses(Math.round(n * 10) / 10);
  rows.push({
    id: 'water',
    label: w.labels.water,
    value: cw === null ? '—' : fmtWater(cw),
    previous: pw === null ? null : fmtWater(pw),
    trend: trendOf(cw, pw, REPORT_THRESHOLDS.water),
  });

  // Good mood days (great or good), only compared when both weeks have check-ins.
  const goodMood = (w: WeekData) => w.checkIns.filter((c) => c.mood === 'great' || c.mood === 'good').length;
  rows.push({
    id: 'mood',
    label: w.labels.mood,
    value: cur.checkIns.length ? w.ofN(goodMood(cur), cur.checkIns.length) : '—',
    previous: prev.checkIns.length ? w.ofN(goodMood(prev), prev.checkIns.length) : null,
    trend:
      cur.checkIns.length && prev.checkIns.length
        ? trendOf(goodMood(cur) / cur.checkIns.length, goodMood(prev) / prev.checkIns.length, 0.15)
        : null,
  });

  // Sleep from the sleep log (average per logged night).
  const cSleep = avg(cur.sleepMinutes);
  const pSleep = avg(prev.sleepMinutes);
  if (cSleep !== null || pSleep !== null) {
    rows.push({
      id: 'sleep',
      label: w.labels.sleep,
      value: cSleep === null ? '—' : fmtHours(w, cSleep),
      previous: pSleep === null ? null : fmtHours(w, pSleep),
      trend: trendOf(cSleep, pSleep, REPORT_THRESHOLDS.sleepMinutes),
    });
  }

  // Blood pressure (average of readings); lower is better here.
  if (cur.bp.length || prev.bp.length) {
    const bpAvg = (w: WeekData) =>
      w.bp.length
        ? { s: avg(w.bp.map((r) => r.systolic))!, d: avg(w.bp.map((r) => r.diastolic))! }
        : null;
    const cb = bpAvg(cur);
    const pb = bpAvg(prev);
    const fmtBp = (b: { s: number; d: number }) => `${Math.round(b.s)}/${Math.round(b.d)}`;
    rows.push({
      id: 'bp',
      label: w.labels.bp,
      value: cb ? fmtBp(cb) : '—',
      previous: pb ? fmtBp(pb) : null,
      trend: trendOf(cb?.s ?? null, pb?.s ?? null, REPORT_THRESHOLDS.systolic, false),
    });
  }

  return rows;
}

/** One line for the top of the report. */
export function headline(rows: ReportRow[], w: ReportWords): string {
  const better = rows.filter((r) => r.trend === 'better');
  const worse = rows.filter((r) => r.trend === 'worse');
  if (better.length === 0 && worse.length === 0) {
    return rows.some((r) => r.trend === 'same') ? w.steady : w.noData;
  }
  const names = (rs: ReportRow[]) =>
    rs
      .slice(0, 2)
      .map((r) => (ID_KEY[r.id] ? w.inline[ID_KEY[r.id]] : r.label))
      .join(w.join);
  if (worse.length === 0) return w.better(names(better));
  if (better.length === 0) return w.worse(names(worse));
  return w.mixed(names(better), names(worse));
}

/** Plain-text report for sharing. Contains only the numbers shown on screen. */
export function reportText(rows: ReportRow[], range: string, w: ReportWords): string {
  const lines = rows
    .filter((r) => r.value !== '—')
    .map((r) => {
      const was = r.previous
        ? w.lastWeek(r.previous, r.trend && r.trend !== 'same' ? w.trendNow[r.trend] : null)
        : '';
      return `• ${r.label}: ${r.value}${was}`;
    });
  return [w.shareTitle(range), headline(rows, w), ...lines].join('\n');
}
