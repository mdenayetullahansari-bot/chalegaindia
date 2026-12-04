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
 */
import type { IconName, Tone } from '@/ui';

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

const hours = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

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

type Rule = (ctx: PlanContext) => PlanItem | PlanItem[] | null;

const bpIsCrisis = (bp: NonNullable<PlanContext['bp']>) =>
  bp.systolic >= BP.crisisSystolic || bp.diastolic >= BP.crisisDiastolic;

const bpCrisis: Rule = ({ bp }) =>
  bp && bp.ageDays <= RECENT.bpDays && bpIsCrisis(bp)
    ? {
        id: 'bp-crisis',
        priority: 'urgent',
        icon: 'alert-circle',
        tone: 'danger',
        title: 'Your last blood pressure was very high',
        reason: `${bp.systolic}/${bp.diastolic} mmHg. Sit quietly for 5 minutes and measure again. If it stays this high, or you have chest pain, breathlessness, weakness, or trouble seeing or speaking, call 112 or go to a hospital now.`,
        route: '/body-measurements',
      }
    : null;

const glucoseLow: Rule = ({ glucose }) =>
  glucose && glucose.ageHours <= RECENT.lowGlucoseHours && glucose.value < GLUCOSE.low
    ? {
        id: 'glucose-low',
        priority: 'urgent',
        icon: 'alert-circle',
        tone: 'danger',
        title: 'Your last blood sugar was low',
        reason: `${glucose.value} mg/dL. If you feel shaky, sweaty or confused, have something sugary now (half a glass of juice or 3 teaspoons of sugar in water) and check again in 15 minutes. Tell your doctor about low readings.`,
        route: '/body-measurements',
      }
    : null;

const glucoseVeryHigh: Rule = ({ glucose }) =>
  glucose && glucose.ageHours <= RECENT.highGlucoseHours && glucose.value >= GLUCOSE.veryHigh
    ? {
        id: 'glucose-very-high',
        priority: 'urgent',
        icon: 'alert-circle',
        tone: 'danger',
        title: 'Your last blood sugar was very high',
        reason: `${glucose.value} mg/dL. Contact your doctor today. Get help at once if you are vomiting, very drowsy or breathing fast.`,
        route: '/body-measurements',
      }
    : null;

const bpHigh: Rule = ({ bp }) =>
  bp &&
  bp.ageDays <= RECENT.reviewDays &&
  !(bp.ageDays <= RECENT.bpDays && bpIsCrisis(bp)) &&
  (bp.systolic >= BP.highSystolic || bp.diastolic >= BP.highDiastolic)
    ? {
        id: 'bp-high',
        priority: 'important',
        icon: 'pulse',
        tone: 'warning',
        title: 'Blood pressure above 140/90',
        reason: `Your last reading was ${bp.systolic}/${bp.diastolic} mmHg. One reading isn’t a diagnosis: measure again on a few days, seated and rested, and show the readings to a doctor.`,
        route: '/body-measurements',
      }
    : null;

const glucoseHigh: Rule = ({ glucose }) => {
  if (!glucose || glucose.ageHours > RECENT.reviewDays * 24) return null;
  if (glucose.ageHours <= RECENT.highGlucoseHours && glucose.value >= GLUCOSE.veryHigh) return null;
  const high =
    glucose.value >= GLUCOSE.highAny || (glucose.context === 'fasting' && glucose.value >= GLUCOSE.highFasting);
  if (!high) return null;
  const what = glucose.context === 'fasting' ? 'fasting' : glucose.context === 'after_meal' ? 'after-meal' : '';
  return {
    id: 'glucose-high',
    priority: 'important',
    icon: 'water',
    tone: 'warning',
    title: 'Blood sugar above the usual range',
    reason: `Your last ${what ? `${what} ` : ''}reading was ${glucose.value} mg/dL. Show your readings to a doctor; a blood test (like HbA1c) can tell what it means.`,
    route: '/body-measurements',
  };
};

const heartRate: Rule = ({ heartRate: hr }) =>
  hr && hr.ageDays <= RECENT.reviewDays && (hr.bpm > HEART_RATE.high || hr.bpm < HEART_RATE.low)
    ? {
        id: 'heart-rate',
        priority: 'important',
        icon: 'heart',
        tone: 'warning',
        title: `Resting heart rate ${hr.bpm} a minute`,
        reason:
          hr.bpm > HEART_RATE.high
            ? 'Most adults rest at 60–100. Measure again after sitting for 5 minutes. If it stays high, or you feel dizzy, faint or breathless, see a doctor.'
            : 'Most adults rest at 60–100; very fit people can be lower. If you feel dizzy, faint or tired, see a doctor.',
        route: '/body-measurements',
      }
    : null;

const moodSupport: Rule = ({ needsMoodSupport }) =>
  needsMoodSupport
    ? {
        id: 'mood-support',
        priority: 'important',
        icon: 'happy',
        tone: 'streak',
        title: 'You’ve had a few hard days',
        reason: 'Talking to someone you trust can help. Mood & journal has free support lines open all day and night.',
        route: '/mood-journal',
      }
    : null;

const appointments: Rule = ({ appointments: list, today, minuteOfDay }) => {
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
      title: `${a.showDetails && a.title ? a.title : 'Appointment'} ${a.date === today ? 'today' : 'tomorrow'} at ${clock12(a.time)}`,
      reason: 'Take your reports, prescriptions and medicine list with you.',
      route: '/health-reminders',
    }));
};

const checkups: Rule = ({ checkups: list, today }) => {
  const soon = addDays(today, 7);
  const due = list.filter((c) => c.nextDue <= soon).sort((a, b) => a.nextDue.localeCompare(b.nextDue));
  if (due.length === 0) return null;
  const first = due[0];
  const name = first.showName && first.name ? first.name : 'A regular check-up';
  const late = daysBetween(first.nextDue, today);
  const when = late > 0 ? `was due ${plural(late, 'day')} ago` : late === 0 ? 'is due today' : `is due in ${plural(-late, 'day')}`;
  return {
    id: 'checkup-due',
    priority: 'important',
    icon: 'clipboard',
    tone: 'info',
    title: due.length > 1 ? `${due.length} check-ups due soon` : `${name} ${when}`,
    reason: due.length > 1 ? `${name} ${when}. Book them and mark them done when finished.` : 'Book it and mark it done when finished.',
    route: '/health-reminders',
  };
};

const vaccines: Rule = ({ vaccinesOverdue }) =>
  vaccinesOverdue > 0
    ? {
        id: 'vaccines-overdue',
        priority: 'important',
        icon: 'shield-checkmark',
        tone: 'info',
        title: vaccinesOverdue === 1 ? 'A vaccine dose is overdue' : `${vaccinesOverdue} vaccine doses are overdue`,
        reason: 'Ask your doctor or a government health centre when to take it.',
        route: '/medical-records',
      }
    : null;

const medicines: Rule = ({ medicines: list, minuteOfDay }) => {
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
    title: `Medicines at ${clock12(next.t)}`,
    reason: names
      ? `${names}. ${upcoming.length > atNext.length ? `${plural(upcoming.length - atNext.length, 'more dose')} later today.` : 'Last dose for today.'}`
      : `${plural(upcoming.length, 'dose')} left today.`,
    route: '/medicines',
  };
};

const checkIn: Rule = ({ checkIn: c }) =>
  c
    ? {
        id: 'check-in',
        priority: 'routine',
        icon: 'checkmark-circle',
        tone: 'success',
        title: 'Daily check-in done',
        reason: 'Your mood, water, activity and sleep are in today’s score.',
        route: '/daily-health-checkin',
        done: true,
      }
    : {
        id: 'check-in',
        priority: 'routine',
        icon: 'clipboard',
        tone: 'primary',
        title: 'Do today’s check-in',
        reason: 'A minute on mood, water, activity and sleep. It fills in your health score.',
        route: '/daily-health-checkin',
      };

const walking: Rule = ({ steps, stepGoal, minuteOfDay }) => {
  if (stepGoal <= 0) return null;
  if (steps >= stepGoal) {
    return {
      id: 'steps',
      priority: 'routine',
      icon: 'walk',
      tone: 'success',
      title: 'Step goal reached',
      reason: `${plural(steps, 'step')} today. Well done.`,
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
      title: 'Plan a morning walk',
      reason: `${plural(left, 'step')} short of today’s goal. A walk after you wake up is an easy start tomorrow.`,
      route: '/walking',
    };
  }
  const minutes = Math.max(5, Math.ceil(left / STEPS_PER_MINUTE / 5) * 5);
  return {
    id: 'steps',
    priority: 'routine',
    icon: 'walk',
    tone: 'primary',
    title: `Walk ${plural(left, 'more step')}`,
    reason: `About ${minutes} minutes of brisk walking. Split it into short walks if that’s easier.`,
    route: '/walking',
  };
};

const water: Rule = ({ checkIn: c, waterGoal }) => {
  const goal = waterGoal ?? DEFAULT_WATER_GLASSES;
  if (!c) return null; // The check-in item already asks for this.
  if (c.water >= goal) {
    return {
      id: 'water',
      priority: 'routine',
      icon: 'water',
      tone: 'success',
      title: 'Water goal reached',
      reason: `${plural(c.water, 'glass', 'glasses')} today.`,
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
    title: `Drink ${plural(left, 'more glass', 'more glasses')} of water`,
    reason: `Your goal is ${goal} a day. Keep a bottle nearby; more in hot weather or after a walk. Update it in your check-in.`,
    route: '/daily-health-checkin',
  };
};

const sleep: Rule = ({ sleep: s, checkIn: c, sleepGoalHours }) => {
  const shortLastNight = s?.lastNightMinutes != null && s.lastNightMinutes < SHORT_NIGHT_MINUTES;
  const shortOnAverage = !!s && s.nights >= 3 && s.averageMinutes != null && s.averageMinutes < SLEEP_MIN_MINUTES;
  const feltShort = c?.sleep === 'not-enough';
  if (!shortLastNight && !shortOnAverage && !feltShort) return null;
  const goalMinutes = Math.max(SLEEP_MIN_MINUTES, (sleepGoalHours ?? 0) * 60);
  const why = shortLastNight
    ? `You slept ${hours(s!.lastNightMinutes!)} last night.`
    : shortOnAverage
      ? `You’ve averaged ${hours(s!.averageMinutes!)} a night this week.`
      : 'You said you didn’t sleep enough.';
  const bedtime = s?.typicalWake ? hhmm(minutesOf(s.typicalWake) - goalMinutes - 15) : null;
  return {
    id: 'sleep',
    priority: 'routine',
    icon: 'moon',
    tone: 'info',
    title: bedtime ? `Aim to be in bed by ${clock12(bedtime)}` : 'Get to bed a little earlier tonight',
    reason: bedtime
      ? `${why} That gives you ${hours(goalMinutes)} before your usual ${clock12(s!.typicalWake!)} wake-up.`
      : `${why} Adults need 7 hours or more.`,
    route: '/sleep',
  };
};

const moveMore: Rule = ({ activityLevel, checkIn: c, minuteOfDay }) =>
  (activityLevel === 'sedentary' || c?.activity === 'not-yet') && minuteOfDay >= 10 * 60 && minuteOfDay < 21 * 60
    ? {
        id: 'stretch',
        priority: 'routine',
        icon: 'body',
        tone: 'streak',
        title: 'Take a stretch break',
        reason: 'Six gentle moves, about 3 minutes. Good after sitting for a long time.',
        route: '/stretch-break',
      }
    : null;

const breathe: Rule = ({ checkIn: c, needsMoodSupport }) =>
  c?.mood === 'care' && !needsMoodSupport
    ? {
        id: 'breathe',
        priority: 'routine',
        icon: 'leaf',
        tone: 'success',
        title: 'Try a short breathing exercise',
        reason: 'Slow breathing for a minute or two can help you feel calmer.',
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
export function buildDailyPlan(ctx: PlanContext): PlanItem[] {
  const items: PlanItem[] = [];
  for (const rule of RULES) {
    const out = rule(ctx);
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
