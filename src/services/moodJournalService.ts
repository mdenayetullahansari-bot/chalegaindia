/**
 * Mood trend and emotional journal (Milestone 3). The journal is kept on this
 * phone only.
 *
 * Rules
 * - Mood is not stored again: the trend reads the daily check-in's answer
 *   (daily_health_checkins.mood, read only, own rows under RLS).
 * - Journal entries are saved in AsyncStorage under the signed-in user's id,
 *   so two accounts on one phone never see each other's journal. Nothing is
 *   uploaded; it is not backed up and does not move to a new phone.
 * - Feelings are chosen from a fixed list (up to three per entry). Counts
 *   only; no scores, labels or diagnosis.
 * - The support card is rules-based: it appears when several recent check-ins
 *   say "Need a little care". It always offers the same free helpline.
 *
 * Only used while FEATURES.moodJournal is on.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { localUserId } from '@/lib/localUser';
import { supabase } from '@/lib/supabase';
import { SignedOutError } from '@/services/healthProfileService';
import { kolkataDate, shiftDate } from '@/services/sleepLogService';

export { kolkataDate, shiftDate };

/* Mood (from the daily check-in) ----------------------------------------- */

/** Labels match the options in daily-health-checkin.tsx. */
export const MOODS: Record<string, { label: string; emoji: string; level: number }> = {
  great: { label: 'Great', emoji: '😄', level: 4 },
  good: { label: 'Good', emoji: '🙂', level: 3 },
  okay: { label: 'Okay', emoji: '😐', level: 2 },
  care: { label: 'Needed care', emoji: '💙', level: 1 },
};
export const MOOD_ORDER = ['great', 'good', 'okay', 'care'] as const;

export type MoodDay = { date: string; mood: string };

export const MOOD_DAYS = 30;

/** Check-in moods for the last `days` days (Kolkata dates), newest first. */
export async function listMyMoods(days: number = MOOD_DAYS): Promise<MoodDay[]> {
  const userId = await requireUserId();
  const from = shiftDate(kolkataDate(), -(days - 1));
  const { data, error } = await supabase
    .from('daily_health_checkins')
    .select('checkin_date, mood')
    .eq('user_id', userId)
    .gte('checkin_date', from)
    .order('checkin_date', { ascending: false });
  if (error) throw error;
  return (data ?? [])
    .map((r) => ({ date: String(r.checkin_date), mood: String(r.mood) }))
    .filter((r) => r.mood in MOODS);
}

/** How many days had each mood. */
export function moodCounts(days: MoodDay[]): Record<string, number> {
  const counts: Record<string, number> = { great: 0, good: 0, okay: 0, care: 0 };
  for (const d of days) counts[d.mood] = (counts[d.mood] ?? 0) + 1;
  return counts;
}

/** Days in the last 7 whose check-in said "Need a little care". */
export function recentCareDays(days: MoodDay[], today: string = kolkataDate()): number {
  const from = shiftDate(today, -6);
  return days.filter((d) => d.date >= from && d.mood === 'care').length;
}

/** Show the support card when at least this many of the last 7 days needed care. */
export const CARE_DAYS_FOR_SUPPORT = 3;

/**
 * Tele-MANAS: the Government of India's free, 24-hour mental health helpline
 * (National Tele Mental Health Programme, Ministry of Health and Family Welfare).
 */
export const HELPLINE = {
  name: 'Tele-MANAS',
  number: '14416',
  altNumber: '1-800-891-4416',
  description: 'Free, confidential support from trained counsellors, 24 hours a day, in many Indian languages.',
  url: 'https://telemanas.mohfw.gov.in/',
} as const;

/* Journal ---------------------------------------------------------------- */

export const FEELINGS = [
  'Calm',
  'Happy',
  'Grateful',
  'Hopeful',
  'Proud',
  'Tired',
  'Stressed',
  'Anxious',
  'Sad',
  'Lonely',
  'Angry',
  'Overwhelmed',
] as const;
export type Feeling = (typeof FEELINGS)[number];

export const JOURNAL_LIMITS = { textMax: 2000, feelingsMax: 3, entriesMax: 1000 } as const;

export type JournalEntry = {
  id: string;
  /** Kolkata date the entry is about, "YYYY-MM-DD". */
  date: string;
  feelings: Feeling[];
  text: string;
  createdAt: string;
  updatedAt: string;
};

export type JournalInput = Pick<JournalEntry, 'feelings' | 'text'>;

const storageKey = (userId: string) => `journal.v1.${userId}`;

async function requireUserId(): Promise<string> {
  // Works offline too: see localUser.ts.
  const id = await localUserId();
  if (!id) throw new SignedOutError();
  return id;
}

const isFeeling = (x: unknown): x is Feeling => typeof x === 'string' && (FEELINGS as readonly string[]).includes(x);

function isEntry(x: unknown): x is JournalEntry {
  if (!x || typeof x !== 'object') return false;
  const e = x as Record<string, unknown>;
  return (
    typeof e.id === 'string' &&
    typeof e.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
    Array.isArray(e.feelings) &&
    e.feelings.every(isFeeling) &&
    typeof e.text === 'string' &&
    typeof e.createdAt === 'string' &&
    typeof e.updatedAt === 'string'
  );
}

/** Newest first: by date, then by when it was written. */
const newestFirst = (a: JournalEntry, b: JournalEntry) =>
  b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

async function readAll(userId: string): Promise<JournalEntry[]> {
  const raw = await AsyncStorage.getItem(storageKey(userId));
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isEntry).sort(newestFirst) : [];
  } catch {
    return [];
  }
}

async function writeAll(userId: string, entries: JournalEntry[]): Promise<void> {
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify([...entries].sort(newestFirst)));
}

/** Problem with an entry before saving, or null. */
export function validateEntry(input: JournalInput): string | null {
  const text = input.text.trim();
  if (!text && input.feelings.length === 0) return 'Write something or choose a feeling.';
  if (text.length > JOURNAL_LIMITS.textMax) return `Keep it under ${JOURNAL_LIMITS.textMax} characters.`;
  if (input.feelings.length > JOURNAL_LIMITS.feelingsMax) return `Choose up to ${JOURNAL_LIMITS.feelingsMax} feelings.`;
  if (!input.feelings.every(isFeeling)) return 'One of the feelings is not valid.';
  return null;
}

/** All of this user's journal entries, newest first. */
export async function listMyJournal(): Promise<JournalEntry[]> {
  return readAll(await requireUserId());
}

/** Adds an entry for today. Returns the new list. */
export async function addEntry(input: JournalInput): Promise<JournalEntry[]> {
  const problem = validateEntry(input);
  if (problem) throw new JournalInputError(problem);
  const userId = await requireUserId();
  const all = await readAll(userId);
  if (all.length >= JOURNAL_LIMITS.entriesMax) {
    throw new JournalInputError(
      `Your journal has ${JOURNAL_LIMITS.entriesMax} entries, the most this phone keeps. Delete some older ones to add more.`,
    );
  }
  const now = new Date().toISOString();
  const entry: JournalEntry = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    date: kolkataDate(),
    feelings: [...new Set(input.feelings)],
    text: input.text.trim(),
    createdAt: now,
    updatedAt: now,
  };
  const next = [entry, ...all];
  await writeAll(userId, next);
  return next.sort(newestFirst);
}

/** Changes an entry's text and feelings; its date stays. Returns the new list. */
export async function updateEntry(id: string, input: JournalInput): Promise<JournalEntry[]> {
  const problem = validateEntry(input);
  if (problem) throw new JournalInputError(problem);
  const userId = await requireUserId();
  const all = await readAll(userId);
  if (!all.some((e) => e.id === id)) throw new JournalInputError('That entry was deleted.');
  const next = all.map((e) =>
    e.id === id
      ? { ...e, feelings: [...new Set(input.feelings)], text: input.text.trim(), updatedAt: new Date().toISOString() }
      : e,
  );
  await writeAll(userId, next);
  return next;
}

export async function deleteEntry(id: string): Promise<JournalEntry[]> {
  const userId = await requireUserId();
  const next = (await readAll(userId)).filter((e) => e.id !== id);
  await writeAll(userId, next);
  return next;
}

/** Removes this user's whole journal from the phone. */
export async function deleteAllMyJournal(): Promise<void> {
  const userId = await requireUserId();
  await AsyncStorage.removeItem(storageKey(userId));
}

/** Feelings chosen in entries dated within the last `days` days, most frequent first. */
export function feelingCounts(entries: JournalEntry[], days: number, today: string = kolkataDate()) {
  const from = shiftDate(today, -(days - 1));
  const counts = new Map<Feeling, number>();
  for (const e of entries) {
    if (e.date < from) continue;
    for (const f of e.feelings) counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([feeling, count]) => ({ feeling, count }))
    .sort((a, b) => b.count - a.count || FEELINGS.indexOf(a.feeling) - FEELINGS.indexOf(b.feeling));
}

export class JournalInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JournalInputError';
  }
}

/** Short message for the user. */
export function journalErrorMessage(error: unknown): string {
  if (error instanceof SignedOutError) return 'Please sign in to use your journal.';
  if (error instanceof JournalInputError) return error.message;
  return 'Something went wrong saving on this phone. Please try again.';
}
