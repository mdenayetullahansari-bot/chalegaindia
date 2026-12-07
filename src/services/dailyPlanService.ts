/**
 * Collects what the daily plan rules (src/lib/health/rules.ts) need.
 *
 * The Health tab already has today's steps, step goal and check-in; this
 * adds the rest from existing sources, all read-only:
 * - health profile and body measurements (Supabase, only after consent)
 * - sleep log, medicines, appointments, check-ups, medical records (phone)
 * - recent check-in moods (Supabase)
 *
 * Each source is optional: if one fails (offline, no consent, feature off,
 * old app build) its rules are simply skipped. Nothing here writes data.
 */
import { FEATURES } from '@/lib/features';
import { listMyCare } from '@/lib/healthReminders';
import { listMyMedicines } from '@/lib/medicineReminders';
import { buildDailyPlan, PlanContext, PlanItem, PlanWords } from '@/lib/health/rules';
import { getMyHealthProfile, listMyMeasurements } from '@/services/healthProfileService';
import { getMyRecords, vaccinesDue } from '@/services/medicalRecordsService';
import { CARE_DAYS_FOR_SUPPORT, listMyMoods, recentCareDays } from '@/services/moodJournalService';
import { kolkataClock, kolkataDate, listMySleep, summarise } from '@/services/sleepLogService';

export type PlanBase = Pick<PlanContext, 'steps' | 'stepGoal' | 'checkIn'>;

/** Resolves to the value, or null when the source fails or is switched off. */
async function optional<T>(on: boolean, label: string, load: () => Promise<T>): Promise<T | null> {
  if (!on) return null;
  try {
    return await load();
  } catch (e) {
    console.log(`Daily plan: ${label} unavailable:`, e);
    return null;
  }
}

const minutesSinceMidnight = (now: Date) => {
  const [h, m] = kolkataClock(now.toISOString()).split(':').map(Number);
  return h * 60 + m;
};

/** Everything except what the Health tab passes in. */
export async function loadPlanContext(base: PlanBase, now: Date = new Date()): Promise<PlanContext> {
  const today = kolkataDate(now);
  const [profile, readings, nights, moods, medicines, care, records] = await Promise.all([
    optional(true, 'health profile', getMyHealthProfile),
    optional(true, 'measurements', () => listMyMeasurements(30)),
    optional(FEATURES.sleepLog, 'sleep log', () => listMySleep(7)),
    optional(FEATURES.moodJournal, 'moods', () => listMyMoods(7)),
    optional(FEATURES.medicineReminders, 'medicines', listMyMedicines),
    optional(FEATURES.careReminders, 'care reminders', listMyCare),
    optional(FEATURES.medicalRecords, 'medical records', getMyRecords),
  ]);

  // Readings come newest first; take the latest of each kind.
  const ageMs = (iso: string) => Math.max(0, now.getTime() - new Date(iso).getTime());
  const bpReading = readings?.find((r) => r.systolic_bp != null && r.diastolic_bp != null);
  const sugarReading = readings?.find((r) => r.blood_glucose_mg_dl != null);
  const hrReading = readings?.find((r) => r.resting_heart_rate != null);

  const week = nights ? summarise(nights, 7) : null;
  const lastNight = nights?.find((n) => n.woke_on === today) ?? null;

  return {
    ...base,
    today,
    minuteOfDay: minutesSinceMidnight(now),
    waterGoal: profile?.water_goal_glasses ?? null,
    sleepGoalHours: profile?.sleep_goal_hours ?? null,
    activityLevel: profile?.activity_level ?? null,
    bp: bpReading
      ? { systolic: bpReading.systolic_bp!, diastolic: bpReading.diastolic_bp!, ageDays: ageMs(bpReading.measured_at) / 86400000 }
      : null,
    glucose: sugarReading
      ? {
          value: sugarReading.blood_glucose_mg_dl!,
          context: sugarReading.glucose_context,
          ageHours: ageMs(sugarReading.measured_at) / 3600000,
        }
      : null,
    heartRate: hrReading ? { bpm: hrReading.resting_heart_rate!, ageDays: ageMs(hrReading.measured_at) / 86400000 } : null,
    sleep:
      week && week.nights > 0
        ? {
            lastNightMinutes: lastNight?.minutes ?? null,
            averageMinutes: week.averageMinutes,
            nights: week.nights,
            typicalWake: week.typicalWake,
          }
        : null,
    needsMoodSupport: moods ? recentCareDays(moods, today) >= CARE_DAYS_FOR_SUPPORT : false,
    medicines: (medicines ?? []).map((m) => ({ name: m.name, showName: m.showName, times: m.times })),
    appointments: (care?.appointments ?? []).map((a) => ({
      title: a.title,
      showDetails: a.showDetails,
      date: a.date,
      time: a.time,
    })),
    checkups: (care?.checkups ?? []).map((c) => ({ name: c.name, showName: c.showName, nextDue: c.nextDue })),
    vaccinesOverdue: records ? vaccinesDue(records.vaccinations, today).overdue.length : 0,
  };
}

/** Today's plan for the signed-in user, in the given words (t.planAdvice). */
export async function loadDailyPlan(base: PlanBase, words: PlanWords, now: Date = new Date()): Promise<PlanItem[]> {
  return buildDailyPlan(await loadPlanContext(base, now), words);
}
