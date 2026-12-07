/**
 * Daily plan rules engine (Milestone 6).
 *
 * Plain, fixed rules turn what the app already knows about the user today
 * (steps, check-in, readings, sleep log, mood, medicines, appointments,
 * check-ups, vaccines) into a short list of things to do. No AI, no network
 * calls, no paid APIs: the same input always gives the same plan.
 *
 * Safety
 * - The plan gives everyday suggestions and points to a doctor; it never
 *   diagnoses or changes treatment.
 * - Readings far outside the usual range come first ("urgent") and say when
 *   to get help now. Thresholds and their sources are next to each rule.
 * - A rule with missing data is skipped, never guessed.
 *
 * This file has no app imports (types only), so it can be tested on its own.
 * All text comes from the words passed in (en/bn/hi planAdvice).
 */
import type { Strings } from '@/lib/i18n/en';
import type { IconName, Tone } from '@/ui';

/** The plan's text in the person's language (t.planAdvice). */
export type PlanWords = Strings['planAdvice'];

/* Input ------------------------------------------------------------------ */

export type PlanRoute =
  | '/body-measurements'
  | '/daily-health-checkin'
  | '/walking'
  | '/sleep'
  | '/mood-journal'
  | '/breathing'
  | '/stretch-break'
  | '/medicines'
  | '/health-reminders'
  | '/medical-records';

export type GlucoseContext = 'fasting' | 'after_meal' | 'random';

export type PlanContext = {
  /** Today's date in Kolkata, "YYYY-MM-DD". */
  today: string;
  /** Minutes since midnight in Kolkata (0–1439). */
  minuteOfDay: number;
  steps: number;
  stepGoal: number;
  /** Today's daily check-in, or null if not done yet. */
  checkIn: { mood: string | null; water: number; activity: string | null; sleep: string | null } | null;
  /** From the health profile; null when there is no profile. */
  waterGoal: number | null;
  sleepGoalHours: number | null;
  activityLevel: 'sedentary' | 'light' | 'moderate' | 'active' | null;
  /** Latest blood pressure reading and how old it is. */
  bp: { systolic: number; diastolic: number; ageDays: number } | null;
  /** Latest blood sugar reading (mg/dL) and how old it is. */
  glucose: { value: number; context: GlucoseContext | null; ageHours: number } | null;
  /** Latest resting heart rate (beats a minute) and how old it is. */
  heartRate: { bpm: number; ageDays: number } | null;
  /** From the sleep log; null when the log is off or empty. */
  sleep: {
    /** Last night (woke up today), or null if not logged. */
    lastNightMinutes: number | null;
    /** Average over the last 7 days and how many nights that covers. */
    averageMinutes: number | null;
    nights: number;
    /** Usual wake-up time "HH:MM", or null. */
    typicalWake: string | null;
  } | null;
  /** Several recent "need care" moods (the mood journal's own rule). */
  needsMoodSupport: boolean;
  medicines: { name: string; showName: boolean; times: string[] }[];
  appointments: { title: string; showDetails: boolean; date: string; time: string }[];
  checkups: { name: string; showName: boolean; nextDue: string }[];
  vaccinesOverdue: number;
};

/* Output ----------------------------------------------------------------- */

/** urgent: act today; important: needs attention soon; routine: everyday habits. */
export type PlanPriority = 'urgent' | 'important' | 'routine';

export type PlanItem = {
  id: string;
  priority: PlanPriority;
  icon: IconName;
  tone: Tone;
  title: string;
  reason: string;
  route?: PlanRoute;
  /** Already done today; shown ticked at the end. */
  done?: boolean;
};

export const PLAN_LIMITS = { routine: 4, done: 3 } as const;

/* Helpers ---------------------------------------------------------------- */

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** "21:30" → "9:30 pm". */
export function clock12(hhmm: string): string {
  const total = ((minutesOf(hhmm) % 1440) + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  const suffix = h < 12 ? 'am' : 'pm';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

const hhmm = (minutes: number) => {
  const t = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

const hours = (w: PlanWords, minutes: number) => w.duration(Math.floor(minutes / 60), Math.round(minutes % 60));

/** "21:30" → the clock time in the person's language. */
const clockIn = (w: PlanWords, hhmm: string) => {
  const total = ((minutesOf(hhmm) % 1440) + 1440) % 1440;
  return w.clock(Math.floor(total / 60), total % 60);
};

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

/* Thresholds ------------------------------------------------------------- */

/**
 * Blood pressure (mmHg).
 * - 180/120 or more: "hypertensive crisis" in the American Heart Association
 *   guidance; with symptoms it is an emergency.
 * - 140/90 or more: high blood pressure in the ISH 2020 guideline and the
 *   Indian guidelines on hypertension (IGH-IV, 2019).
 */
export const BP = { crisisSystolic: 180, crisisDiastolic: 120, highSystolic: 140, highDiastolic: 90 } as const;

/**
 * Blood sugar (mg/dL), American Diabetes Association Standards of Care.
 * - Below 70: low (hypoglycaemia alert value); the "15–15 rule" treats it.
 * - Fasting 126 or more, or any 200 or more: above the range used to diagnose
 *   diabetes (one reading alone is not a diagnosis).
 * - 300 or more: call the doctor the same day (ADA sick-day guidance).
 */
export const GLUCOSE = { low: 70, highFasting: 126, highAny: 200, veryHigh: 300 } as const;

/** Resting heart rate (beats a minute). 60–100 is the usual adult range (AHA); alert outside 50–100. */
export const HEART_RATE = { low: 50, high: 100 } as const;

/** Readings older than this are not used for "act now" rules. */
const RECENT = { bpDays: 2, lowGlucoseHours: 12, highGlucoseHours: 24, reviewDays: 30 } as const;

/** Adults should sleep 7 hours or more (AASM/SRS 2015). */
const SLEEP_MIN_MINUTES = 7 * 60;
const SHORT_NIGHT_MINUTES = 6 * 60;
const DEFAULT_WATER_GLASSES = 8;
/** Brisk walking is roughly 100 steps a minute. */
const STEPS_PER_MINUTE = 100;

/* Rules ------------------------------------------------------------------ */

type Rule = (ctx: PlanContext, w: PlanWords) => PlanItem | PlanItem[] | null;

const bpIsCrisis = (bp: NonNullable<PlanContext['bp']>) =>
  bp.systolic >= BP.crisisSystolic || bp.diastolic >= BP.crisisDiastolic;

const bpCrisis: Rule = ({ bp }, w) =>
  bp && bp.ageDays <= RECENT.bpDays && bpIsCrisis(bp)
    ? {
        id: 'bp-crisis',
        priority: 'urgent',
        icon: 'alert-circle',
        tone: 'danger',
        title: w.bpCrisisTitle,
        reason: w.bpCrisisReason(bp.systolic, bp.diastolic),
        route: '/body-measurements',
      }
    : null;

const glucoseLow: Rule = ({ glucose }, w) =>
  glucose && glucose.ageHours <= RECENT.lowGlucoseHours && glucose.value < GLUCOSE.low
    ? {
        id: 'glucose-low',
        priority: 'urgent',
        icon: 'alert-circle',
        tone: 'danger',
        title: w.glucoseLowTitle,
        reason: w.glucoseLowReason(glucose.value),
        route: '/body-measurements',
      }
    : null;

const glucoseVeryHigh: Rule = ({ glucose }, w) =>
  glucose && glucose.ageHours <= RECENT.highGlucoseHours && glucose.value >= GLUCOSE.veryHigh
    ? {
        id: 'glucose-very-high',
        priority: 'urgent',
        icon: 'alert-circle',
        tone: 'danger',
        title: w.glucoseVeryHighTitle,
        reason: w.glucoseVeryHighReason(glucose.value),
        route: '/body-measurements',
      }
    : null;

const bpHigh: Rule = ({ bp }, w) =>
  bp &&
  bp.ageDays <= RECENT.reviewDays &&
  !(bp.ageDays <= RECENT.bpDays && bpIsCrisis(bp)) &&
  (bp.systolic >= BP.highSystolic || bp.diastolic >= BP.highDiastolic)
    ? {
        id: 'bp-high',
        priority: 'important',
        icon: 'pulse',
        tone: 'warning',
        title: w.bpHighTitle,
        reason: w.bpHighReason(bp.systolic, bp.diastolic),
        route: '/body-measurements',
      }
    : null;

const glucoseHigh: Rule = ({ glucose }, w) => {
  if (!glucose || glucose.ageHours > RECENT.reviewDays * 24) return null;
  if (glucose.ageHours <= RECENT.highGlucoseHours && glucose.value >= GLUCOSE.veryHigh) return null;
  const high =
    glucose.value >= GLUCOSE.highAny || (glucose.context === 'fasting' && glucose.value >= GLUCOSE.highFasting);
  if (!high) return null;
  const when = glucose.context === 'fasting' || glucose.context === 'after_meal' ? glucose.context : null;
  return {
    id: 'glucose-high',
    priority: 'important',
    icon: 'water',
    tone: 'warning',
    title: w.glucoseHighTitle,
    reason: w.glucoseHighReason(glucose.value, when),
    route: '/body-measurements',
  };
};

const heartRate: Rule = ({ heartRate: hr }, w) =>
  hr && hr.ageDays <= RECENT.reviewDays && (hr.bpm > HEART_RATE.high || hr.bpm < HEART_RATE.low)
    ? {
        id: 'heart-rate',
        priority: 'important',
        icon: 'heart',
        tone: 'warning',
        title: w.heartRateTitle(hr.bpm),
        reason: hr.bpm > HEART_RATE.high ? w.heartRateHighReason : w.heartRateLowReason,
        route: '/body-measurements',
      }
    : null;

const moodSupport: Rule = ({ needsMoodSupport }, w) =>
  needsMoodSupport
    ? {
        id: 'mood-support',
        priority: 'important',
        icon: 'happy',
        tone: 'streak',
        title: w.moodTitle,
        reason: w.moodReason,
        route: '/mood-journal',
      }
    : null;

const appointments: Rule = ({ appointments: list, today, minuteOfDay }, w) => {
  const tomorrow = addDays(today, 1);
  return list
    .filter((a) => (a.date === today && minutesOf(a.time) >= minuteOfDay - 60) || a.date === tomorrow)
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
    .slice(0, 2)
    .map<PlanItem>((a) => ({
      id: `appointment-${a.date}-${a.time}`,
      priority: 'important',
      icon: 'calendar',
      tone: 'primary',
      title: w.appointmentTitle(a.showDetails && a.title ? a.title : null, a.date === today, clockIn(w, a.time)),
      reason: w.appointmentReason,
      route: '/health-reminders',
    }));
};

const checkups: Rule = ({ checkups: list, today }, w) => {
  const soon = addDays(today, 7);
  const due = list.filter((c) => c.nextDue <= soon).sort((a, b) => a.nextDue.localeCompare(b.nextDue));
  if (due.length === 0) return null;
  const first = due[0];
  const name = first.showName && first.name ? first.name : w.checkupName;
  const late = daysBetween(first.nextDue, today);
  const when = w.checkupWhen(late);
  return {
    id: 'checkup-due',
    priority: 'important',
    icon: 'clipboard',
    tone: 'info',
    title: due.length > 1 ? w.checkupManyTitle(due.length) : w.checkupOneTitle(name, when),
    reason: due.length > 1 ? w.checkupManyReason(name, when) : w.checkupOneReason,
    route: '/health-reminders',
  };
};

const vaccines: Rule = ({ vaccinesOverdue }, w) =>
  vaccinesOverdue > 0
    ? {
        id: 'vaccines-overdue',
        priority: 'important',
        icon: 'shield-checkmark',
        tone: 'info',
        title: w.vaccineTitle(vaccinesOverdue),
        reason: w.vaccineReason,
        route: '/medical-records',
      }
    : null;

const medicines: Rule = ({ medicines: list, minuteOfDay }, w) => {
  const upcoming = list
    .flatMap((m) => m.times.map((t) => ({ m, t, at: minutesOf(t) })))
    .filter((x) => x.at >= minuteOfDay)
    .sort((a, b) => a.at - b.at);
  if (upcoming.length === 0) return null;
  const next = upcoming[0];
  const atNext = upcoming.filter((x) => x.at === next.at);
  const names = atNext.every((x) => x.m.showName) ? atNext.map((x) => x.m.name).join(', ') : null;
  return {
    id: 'medicines',
    priority: 'routine',
    icon: 'medkit',
    tone: 'info',
    title: w.medicinesTitle(clockIn(w, next.t)),
    reason: names
      ? w.medicinesNamedReason(names, upcoming.length - atNext.length)
      : w.medicinesLeftReason(upcoming.length),
    route: '/medicines',
  };
};

const checkIn: Rule = ({ checkIn: c }, w) =>
  c
    ? {
        id: 'check-in',
        priority: 'routine',
        icon: 'checkmark-circle',
        tone: 'success',
        title: w.checkInDoneTitle,
        reason: w.checkInDoneReason,
        route: '/daily-health-checkin',
        done: true,
      }
    : {
        id: 'check-in',
        priority: 'routine',
        icon: 'clipboard',
        tone: 'primary',
        title: w.checkInTitle,
        reason: w.checkInReason,
        route: '/daily-health-checkin',
      };

const walking: Rule = ({ steps, stepGoal, minuteOfDay }, w) => {
  if (stepGoal <= 0) return null;
  if (steps >= stepGoal) {
    return {
      id: 'steps',
      priority: 'routine',
      icon: 'walk',
      tone: 'success',
      title: w.stepsDoneTitle,
      reason: w.stepsDoneReason(steps),
      route: '/walking',
      done: true,
    };
  }
  const left = stepGoal - steps;
  // Late in the evening a long walk isn't practical; plan for the morning.
  if (minuteOfDay >= 21 * 60) {
    return {
      id: 'steps',
      priority: 'routine',
      icon: 'walk',
      tone: 'primary',
      title: w.morningWalkTitle,
      reason: w.morningWalkReason(left),
      route: '/walking',
    };
  }
  const minutes = Math.max(5, Math.ceil(left / STEPS_PER_MINUTE / 5) * 5);
  return {
    id: 'steps',
    priority: 'routine',
    icon: 'walk',
    tone: 'primary',
    title: w.walkTitle(left),
    reason: w.walkReason(minutes),
    route: '/walking',
  };
};

const water: Rule = ({ checkIn: c, waterGoal }, w) => {
  const goal = waterGoal ?? DEFAULT_WATER_GLASSES;
  if (!c) return null; // The check-in item already asks for this.
  if (c.water >= goal) {
    return {
      id: 'water',
      priority: 'routine',
      icon: 'water',
      tone: 'success',
      title: w.waterDoneTitle,
      reason: w.waterDoneReason(c.water),
      route: '/daily-health-checkin',
      done: true,
    };
  }
  const left = goal - c.water;
  return {
    id: 'water',
    priority: 'routine',
    icon: 'water',
    tone: 'info',
    title: w.waterTitle(left),
    reason: w.waterReason(goal),
    route: '/daily-health-checkin',
  };
};

const sleep: Rule = ({ sleep: s, checkIn: c, sleepGoalHours }, w) => {
  const shortLastNight = s?.lastNightMinutes != null && s.lastNightMinutes < SHORT_NIGHT_MINUTES;
  const shortOnAverage = !!s && s.nights >= 3 && s.averageMinutes != null && s.averageMinutes < SLEEP_MIN_MINUTES;
  const feltShort = c?.sleep === 'not-enough';
  if (!shortLastNight && !shortOnAverage && !feltShort) return null;
  const goalMinutes = Math.max(SLEEP_MIN_MINUTES, (sleepGoalHours ?? 0) * 60);
  const why = shortLastNight
    ? w.sleepLastNight(hours(w, s!.lastNightMinutes!))
    : shortOnAverage
      ? w.sleepAverage(hours(w, s!.averageMinutes!))
      : w.sleepFelt;
  const bedtime = s?.typicalWake ? hhmm(minutesOf(s.typicalWake) - goalMinutes - 15) : null;
  return {
    id: 'sleep',
    priority: 'routine',
    icon: 'moon',
    tone: 'info',
    title: bedtime ? w.sleepBedTitle(clockIn(w, bedtime)) : w.sleepEarlierTitle,
    reason: bedtime
      ? w.sleepBedReason(why, hours(w, goalMinutes), clockIn(w, s!.typicalWake!))
      : w.sleepAdultReason(why),
    route: '/sleep',
  };
};

const moveMore: Rule = ({ activityLevel, checkIn: c, minuteOfDay }, w) =>
  (activityLevel === 'sedentary' || c?.activity === 'not-yet') && minuteOfDay >= 10 * 60 && minuteOfDay < 21 * 60
    ? {
        id: 'stretch',
        priority: 'routine',
        icon: 'body',
        tone: 'streak',
        title: w.stretchTitle,
        reason: w.stretchReason,
        route: '/stretch-break',
      }
    : null;

const breathe: Rule = ({ checkIn: c, needsMoodSupport }, w) =>
  c?.mood === 'care' && !needsMoodSupport
    ? {
        id: 'breathe',
        priority: 'routine',
        icon: 'leaf',
        tone: 'success',
        title: w.breatheTitle,
        reason: w.breatheReason,
        route: '/breathing',
      }
    : null;

/** All rules, in order of importance within each priority. */
export const RULES: Rule[] = [
  bpCrisis,
  glucoseLow,
  glucoseVeryHigh,
  bpHigh,
  glucoseHigh,
  heartRate,
  moodSupport,
  appointments,
  checkups,
  vaccines,
  medicines,
  checkIn,
  walking,
  water,
  sleep,
  breathe,
  moveMore,
];

const RANK: Record<PlanPriority, number> = { urgent: 0, important: 1, routine: 2 };

/**
 * Today's plan: every urgent and important item, then up to
 * PLAN_LIMITS.routine everyday items, then up to PLAN_LIMITS.done ticked ones.
 */
export function buildDailyPlan(ctx: PlanContext, words: PlanWords): PlanItem[] {
  const items: PlanItem[] = [];
  for (const rule of RULES) {
    const out = rule(ctx, words);
    if (Array.isArray(out)) items.push(...out);
    else if (out) items.push(out);
  }
  const todo = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done).slice(0, PLAN_LIMITS.done);
  const sorted = todo
    .map((item, index) => ({ item, index }))
    .sort((a, b) => RANK[a.item.priority] - RANK[b.item.priority] || a.index - b.index)
    .map((x) => x.item);
  const urgentAndImportant = sorted.filter((i) => i.priority !== 'routine');
  const routine = sorted.filter((i) => i.priority === 'routine').slice(0, PLAN_LIMITS.routine);
  return [...urgentAndImportant, ...routine, ...done];
}
