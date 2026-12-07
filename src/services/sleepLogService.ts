/**
 * Sleep log (Milestone 3). Kept on this phone only.
 *
 * Rules
 * - Saved in AsyncStorage under the signed-in user's id, so two accounts on
 *   one phone never see each other's log. Nothing is uploaded; it is not
 *   backed up and does not move to a new phone. About a year is kept.
 * - One entry per night, keyed by the Kolkata date the user woke up.
 * - Times are entered as Kolkata clock times. A bedtime later on the clock
 *   than the wake time is taken as the evening before (23:00 → 07:00);
 *   otherwise both are on the wake-up day (01:00 → 07:00).
 * - Sleep quality is not stored: the screen shows the daily check-in's
 *   answer (daily_health_checkins.sleep, read only) for each night.
 * - No targets or scores. The screen shows the general guideline for adults
 *   with its source.
 *
 * Only used while FEATURES.sleepLog is on.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { getStrings } from '@/lib/i18n';
import type { Strings } from '@/lib/i18n/en';
import { localUserId } from '@/lib/localUser';
import { supabase } from '@/lib/supabase';
import { SignedOutError } from '@/services/healthProfileService';

export type SleepEntry = {
  id: number;
  /** Kolkata date the user woke up, "YYYY-MM-DD". */
  woke_on: string;
  bedtime: string;
  wake_time: string;
};

/** From the daily check-in: 'good' | 'okay' | 'not-enough'. */
export type CheckInSleep = string;

export type SleepNight = SleepEntry & {
  minutes: number;
  /** The daily check-in's answer for that day, if any. */
  quality: CheckInSleep | null;
};

export const SLEEP_LIMITS = { minMinutes: 60, maxMinutes: 16 * 60, historyDays: 30 } as const;

const IST = '+05:30';
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/* Dates and times ------------------------------------------------------ */

/** A date in Kolkata as YYYY-MM-DD (today by default). */
export const kolkataDate = (d: Date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

/** "HH:MM" Kolkata clock time of an instant. */
export const kolkataClock = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(
    new Date(iso),
  );

/** "YYYY-MM-DD" shifted by whole days (calendar arithmetic, no time zone). */
export function shiftDate(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Instants for a night that ended on wokeOn. Returns null for a bad time. */
export function nightInstants(wokeOn: string, bed: string, wake: string): { bedtime: string; wake_time: string } | null {
  if (!TIME.test(bed) || !TIME.test(wake)) return null;
  const bedDay = minutesOf(bed) > minutesOf(wake) ? shiftDate(wokeOn, -1) : wokeOn;
  return {
    bedtime: new Date(`${bedDay}T${bed}:00${IST}`).toISOString(),
    wake_time: new Date(`${wokeOn}T${wake}:00${IST}`).toISOString(),
  };
}

export const minutesBetween = (fromIso: string, toIso: string) =>
  Math.round((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60000);

/** 452 -> "7 h 32 min", 420 -> "7 h". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Words for messages; pass the screen's own so they follow the app language. */
type SleepWords = Strings['sleep'];

/** Problem with a night before saving, or null. */
export function validateNight(
  wokeOn: string,
  bed: string,
  wake: string,
  w: SleepWords = getStrings().sleep,
): string | null {
  if (!TIME.test(bed)) return w.errBedFormat;
  if (!TIME.test(wake)) return w.errWakeFormat;
  const t = nightInstants(wokeOn, bed, wake);
  if (!t) return w.errCheck;
  const minutes = minutesBetween(t.bedtime, t.wake_time);
  if (minutes < SLEEP_LIMITS.minMinutes) return w.errShort;
  if (minutes > SLEEP_LIMITS.maxMinutes) return w.errLong;
  if (new Date(t.wake_time).getTime() > Date.now() + 10 * 60000) return w.errFuture;
  return null;
}

/* Data ----------------------------------------------------------------- */

const storageKey = (userId: string) => `sleep.v1.${userId}`;
/** Older nights are dropped when saving, so the phone keeps about a year. */
const KEEP_DAYS = 400;

async function requireUserId(): Promise<string> {
  // Works offline too: see localUser.ts.
  const id = await localUserId();
  if (!id) throw new SignedOutError();
  return id;
}

function isEntry(x: unknown): x is SleepEntry {
  if (!x || typeof x !== 'object') return false;
  const e = x as Record<string, unknown>;
  return (
    typeof e.id === 'number' &&
    typeof e.woke_on === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(e.woke_on) &&
    typeof e.bedtime === 'string' &&
    typeof e.wake_time === 'string' &&
    !Number.isNaN(new Date(e.bedtime).getTime()) &&
    !Number.isNaN(new Date(e.wake_time).getTime())
  );
}

async function readAll(userId: string): Promise<SleepEntry[]> {
  const raw = await AsyncStorage.getItem(storageKey(userId));
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
  } catch {
    return [];
  }
}

async function writeAll(userId: string, entries: SleepEntry[]): Promise<void> {
  const oldest = shiftDate(kolkataDate(), -KEEP_DAYS);
  const kept = entries.filter((e) => e.woke_on >= oldest).sort((a, b) => b.woke_on.localeCompare(a.woke_on));
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify(kept));
}

/** The last `days` nights (newest first), with the check-in's sleep answer for each. */
export async function listMySleep(days: number = SLEEP_LIMITS.historyDays): Promise<SleepNight[]> {
  const userId = await requireUserId();
  const from = shiftDate(kolkataDate(), -(days - 1));
  const entries = (await readAll(userId)).filter((e) => e.woke_on >= from);
  // The check-in answer is extra information; the log still works offline or without it.
  const quality = new Map<string, string>();
  try {
    const { data, error } = await supabase
      .from('daily_health_checkins')
      .select('checkin_date, sleep')
      .eq('user_id', userId)
      .gte('checkin_date', from);
    if (!error) for (const c of data ?? []) quality.set(String(c.checkin_date), String(c.sleep));
  } catch (e) {
    console.log('Sleep: check-in answers unavailable:', e);
  }
  return entries
    .sort((a, b) => b.woke_on.localeCompare(a.woke_on))
    .map((e) => ({ ...e, minutes: minutesBetween(e.bedtime, e.wake_time), quality: quality.get(e.woke_on) ?? null }));
}

/** Saves the night that ended on wokeOn, replacing an earlier entry for that night. */
export async function saveNight(wokeOn: string, bed: string, wake: string): Promise<SleepEntry> {
  const problem = validateNight(wokeOn, bed, wake);
  if (problem) throw new SleepInputError(problem);
  const userId = await requireUserId();
  const times = nightInstants(wokeOn, bed, wake)!;
  const all = await readAll(userId);
  const existing = all.find((e) => e.woke_on === wokeOn);
  const entry: SleepEntry = { id: existing?.id ?? Date.now(), woke_on: wokeOn, ...times };
  await writeAll(userId, [...all.filter((e) => e.woke_on !== wokeOn), entry]);
  return entry;
}

export async function deleteNight(id: number): Promise<void> {
  const userId = await requireUserId();
  const all = await readAll(userId);
  await writeAll(
    userId,
    all.filter((e) => e.id !== id),
  );
}

/** Removes this user's whole sleep log from the phone. */
export async function deleteAllMySleep(): Promise<void> {
  const userId = await requireUserId();
  await AsyncStorage.removeItem(storageKey(userId));
}

export class SleepInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SleepInputError';
  }
}

/** Short message for the user. */
export function sleepErrorMessage(error: unknown, w: SleepWords = getStrings().sleep): string {
  if (error instanceof SignedOutError) return w.errSignedOut;
  if (error instanceof SleepInputError) return error.message;
  return w.errGeneric;
}

/* Summary -------------------------------------------------------------- */

export type SleepSummary = {
  nights: number;
  averageMinutes: number | null;
  /** Average bedtime and wake-up time as "HH:MM". */
  typicalBedtime: string | null;
  typicalWake: string | null;
  /** Nights of 7 hours or more. */
  sevenPlus: number;
};

/**
 * Average clock time. For bedtimes, times after noon count as the evening
 * before, so 23:30 and 00:30 average to 00:00.
 */
function averageClock(times: string[], eveningWraps: boolean): string | null {
  if (times.length === 0) return null;
  const shifted = times.map((t) => {
    const m = minutesOf(t);
    return eveningWraps && m >= 12 * 60 ? m - 24 * 60 : m;
  });
  let avg = Math.round(shifted.reduce((a, b) => a + b, 0) / shifted.length);
  if (avg < 0) avg += 24 * 60;
  return `${String(Math.floor(avg / 60)).padStart(2, '0')}:${String(avg % 60).padStart(2, '0')}`;
}

/** Summary of nights whose wake-up date is within the last `days` days. */
export function summarise(nights: SleepNight[], days: number): SleepSummary {
  const from = shiftDate(kolkataDate(), -(days - 1));
  const recent = nights.filter((n) => n.woke_on >= from);
  return {
    nights: recent.length,
    averageMinutes: recent.length ? Math.round(recent.reduce((a, n) => a + n.minutes, 0) / recent.length) : null,
    typicalBedtime: averageClock(recent.map((n) => kolkataClock(n.bedtime)), true),
    typicalWake: averageClock(recent.map((n) => kolkataClock(n.wake_time)), false),
    sevenPlus: recent.filter((n) => n.minutes >= 7 * 60).length,
  };
}

/** General guideline shown on the history screen, with its source. */
export const SLEEP_GUIDELINE = {
  text: 'Adults aged 18 to 60 should sleep 7 or more hours a night on a regular basis.',
  source:
    'Watson NF et al. Recommended Amount of Sleep for a Healthy Adult: a joint consensus statement of the American Academy of Sleep Medicine and Sleep Research Society. Sleep. 2015;38(6):843–844.',
  url: 'https://doi.org/10.5665/sleep.4716',
} as const;
