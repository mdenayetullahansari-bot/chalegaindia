import { supabase } from '@/lib/supabase';

/**
 * Health profile and body measurements.
 *
 * Tables: public.health_profiles (one row per user) and
 * public.body_measurements (many rows per user), from
 * supabase/migrations/20261203090000_health_profile_and_measurements.sql.
 * Row Level Security limits both to the signed-in user. New measurements
 * are accepted only while health-data consent is given.
 *
 * The limits below mirror the database CHECK constraints so the app can
 * explain a problem before the database rejects it.
 */

/** Bump when the consent text on the Health profile screen changes. */
export const HEALTH_CONSENT_VERSION = '2026-12-v1';

export const HEALTH_LIMITS = {
  heightCm: { min: 50, max: 250 },
  targetWeightKg: { min: 20, max: 300 },
  waterGoalGlasses: { min: 1, max: 20 },
  sleepGoalHours: { min: 3, max: 14 },
  weightKg: { min: 20, max: 300 },
  waistCm: { min: 30, max: 250 },
  systolic: { min: 60, max: 260 },
  diastolic: { min: 30, max: 160 },
  restingHeartRate: { min: 25, max: 250 },
  glucoseMgDl: { min: 20, max: 600 },
  noteLength: 500,
} as const;

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active';
export type GoalType = 'lose_weight' | 'maintain' | 'gain_weight' | 'general_health';
export type GlucoseContext = 'fasting' | 'after_meal' | 'random';

export type HealthProfile = {
  user_id: string;
  date_of_birth: string | null;
  height_cm: number | null;
  activity_level: ActivityLevel | null;
  goal_type: GoalType | null;
  target_weight_kg: number | null;
  water_goal_glasses: number;
  sleep_goal_hours: number;
  health_data_consent_at: string | null;
  consent_version: string | null;
  created_at: string;
  updated_at: string;
};

export type HealthProfileFields = Pick<
  HealthProfile,
  | 'date_of_birth'
  | 'height_cm'
  | 'activity_level'
  | 'goal_type'
  | 'target_weight_kg'
  | 'water_goal_glasses'
  | 'sleep_goal_hours'
>;

export type BodyMeasurement = {
  id: number;
  measured_at: string;
  weight_kg: number | null;
  waist_cm: number | null;
  systolic_bp: number | null;
  diastolic_bp: number | null;
  resting_heart_rate: number | null;
  blood_glucose_mg_dl: number | null;
  glucose_context: GlucoseContext | null;
  note: string | null;
};

export type NewBodyMeasurement = Omit<BodyMeasurement, 'id' | 'measured_at'>;

const PROFILE_COLUMNS =
  'user_id, date_of_birth, height_cm, activity_level, goal_type, target_weight_kg, water_goal_glasses, sleep_goal_hours, health_data_consent_at, consent_version, created_at, updated_at';

const MEASUREMENT_COLUMNS =
  'id, measured_at, weight_kg, waist_cm, systolic_bp, diastolic_bp, resting_heart_rate, blood_glucose_mg_dl, glucose_context, note';

/** Postgres numeric can arrive as a string; make it a number (or null). */
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const toProfile = (row: Record<string, unknown>): HealthProfile => ({
  user_id: String(row.user_id),
  date_of_birth: (row.date_of_birth as string | null) ?? null,
  height_cm: num(row.height_cm),
  activity_level: (row.activity_level as ActivityLevel | null) ?? null,
  goal_type: (row.goal_type as GoalType | null) ?? null,
  target_weight_kg: num(row.target_weight_kg),
  water_goal_glasses: num(row.water_goal_glasses) ?? 8,
  sleep_goal_hours: num(row.sleep_goal_hours) ?? 8,
  health_data_consent_at: (row.health_data_consent_at as string | null) ?? null,
  consent_version: (row.consent_version as string | null) ?? null,
  created_at: String(row.created_at),
  updated_at: String(row.updated_at),
});

const toMeasurement = (row: Record<string, unknown>): BodyMeasurement => ({
  id: Number(row.id),
  measured_at: String(row.measured_at),
  weight_kg: num(row.weight_kg),
  waist_cm: num(row.waist_cm),
  systolic_bp: num(row.systolic_bp),
  diastolic_bp: num(row.diastolic_bp),
  resting_heart_rate: num(row.resting_heart_rate),
  blood_glucose_mg_dl: num(row.blood_glucose_mg_dl),
  glucose_context: (row.glucose_context as GlucoseContext | null) ?? null,
  note: (row.note as string | null) ?? null,
});

export class SignedOutError extends Error {
  constructor() {
    super('Please sign in to use your health profile.');
    this.name = 'SignedOutError';
  }
}

async function requireUserId(): Promise<string> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error && error.name !== 'AuthSessionMissingError') throw error;
  if (!user) throw new SignedOutError();
  return user.id;
}

/** Turn a database error into a short message for the user. */
export function healthDataErrorMessage(error: unknown): string {
  if (error instanceof SignedOutError) return error.message;
  const e = error as { code?: string; message?: string } | null;
  if (e?.code === '42501') {
    return 'Saving is not allowed. Please give consent on the Health profile screen first.';
  }
  if (e?.code === '23514') {
    return 'One of the values is outside the allowed range. Please check and try again.';
  }
  if (e?.code === 'P0001' && e.message) return e.message;
  if (e instanceof Error && e.name === 'NothingChangedError') return e.message;
  return 'Something went wrong. Check your connection and try again.';
}

class NothingChangedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NothingChangedError';
  }
}

/* ---------------------------------------------------------------- */
/* Health profile                                                   */
/* ---------------------------------------------------------------- */

/** The user's health profile, or null if they have never saved one. */
export async function getMyHealthProfile(): Promise<HealthProfile | null> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('health_profiles')
    .select(PROFILE_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data ? toProfile(data as Record<string, unknown>) : null;
}

/** Record consent (creates the profile row if needed). */
export async function giveHealthConsent(): Promise<HealthProfile> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('health_profiles')
    .upsert(
      {
        user_id: userId,
        health_data_consent_at: new Date().toISOString(),
        consent_version: HEALTH_CONSENT_VERSION,
      },
      { onConflict: 'user_id' },
    )
    .select(PROFILE_COLUMNS)
    .single();
  if (error) throw error;
  return toProfile(data as Record<string, unknown>);
}

/** Save the profile details. Needs consent and an existing row. */
export async function saveMyHealthProfile(fields: HealthProfileFields): Promise<HealthProfile> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('health_profiles')
    .update(fields)
    .eq('user_id', userId)
    .not('health_data_consent_at', 'is', null)
    .select(PROFILE_COLUMNS);
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new NothingChangedError('Your profile was not saved. Please give consent first.');
  }
  return toProfile(data[0] as Record<string, unknown>);
}

/**
 * Withdraw consent. Saved details and readings stay (the user can delete
 * them), but no new readings can be added.
 */
export async function withdrawHealthConsent(): Promise<HealthProfile> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('health_profiles')
    .update({ health_data_consent_at: null, consent_version: null })
    .eq('user_id', userId)
    .select(PROFILE_COLUMNS);
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new NothingChangedError('There was no consent to withdraw.');
  }
  return toProfile(data[0] as Record<string, unknown>);
}

/** Delete every body measurement and the health profile row. */
export async function deleteAllMyHealthData(): Promise<void> {
  const userId = await requireUserId();
  const measurements = await supabase.from('body_measurements').delete().eq('user_id', userId);
  if (measurements.error) throw measurements.error;
  const profile = await supabase.from('health_profiles').delete().eq('user_id', userId);
  if (profile.error) throw profile.error;
}

/* ---------------------------------------------------------------- */
/* Body measurements                                                */
/* ---------------------------------------------------------------- */

/** Most recent readings first. */
export async function listMyMeasurements(limit = 60): Promise<BodyMeasurement[]> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('body_measurements')
    .select(MEASUREMENT_COLUMNS)
    .eq('user_id', userId)
    .order('measured_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((r) => toMeasurement(r as Record<string, unknown>));
}

/** The most recent reading that has a weight, or null. */
export async function getMyLatestWeight(): Promise<BodyMeasurement | null> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('body_measurements')
    .select(MEASUREMENT_COLUMNS)
    .eq('user_id', userId)
    .not('weight_kg', 'is', null)
    .order('measured_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? toMeasurement(data as Record<string, unknown>) : null;
}

/** Add a reading with the current time. Needs consent (enforced by RLS). */
export async function addMyMeasurement(reading: NewBodyMeasurement): Promise<BodyMeasurement> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('body_measurements')
    .insert({ ...reading, user_id: userId })
    .select(MEASUREMENT_COLUMNS)
    .single();
  if (error) throw error;
  return toMeasurement(data as Record<string, unknown>);
}

/** Delete one reading; errors if nothing was deleted. */
export async function deleteMyMeasurement(id: number): Promise<void> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('body_measurements')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new NothingChangedError('This reading could not be deleted. It may already be gone.');
  }
}
