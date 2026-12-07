/**
 * Walk nudges: up to three short "time for a walk" reminders a day, at times
 * the person picks, and an optional evening summary. Kept on this phone only,
 * under the signed-in user's id.
 *
 * Why this shape (HeartSteps micro-randomised trial, Klasnja et al. 2019):
 * walking suggestions at user-chosen times raised steps in the next 30
 * minutes, the effect faded as people got used to them, and "stop sitting"
 * messages showed no effect. So: few nudges, chosen times, wording that
 * changes from day to day, and quiet once the goal is reached.
 *
 * How it keeps up with the day: a local notification can't look at today's
 * steps when it fires. So everything is scheduled one by one for the next
 * DAYS_AHEAD days, and Home and Walk call keepWalkNudgesFresh() with today's
 * numbers. Once a day that moves the window forward; when today's goal is
 * reached it skips today's remaining nudges; and it rewrites today's evening
 * summary with the latest steps and streak it saw. If the app isn't opened
 * for DAYS_AHEAD days everything simply stops, which is also polite.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { getStrings } from '@/lib/i18n';
import { localUserId } from '@/lib/localUser';
import { loadNotifications, type NotificationsModule } from '@/lib/medicineReminders';

/** The times a person can choose, "HH:MM" 24-hour. */
export const NUDGE_TIMES = ['08:00', '11:00', '13:00', '17:00', '19:00'] as const;
export const NUDGE_MAX = 3;
/** Evening summary times. */
export const EVENING_TIMES = ['20:00', '21:00'] as const;
const DAYS_AHEAD = 14;
/** Today's evening summary is rewritten when steps change by at least this much. */
const STEP_CHANGE = 200;

const CHANNEL_ID = 'walk-nudges';
const DATA_KIND = 'walk-nudge';
const storageKey = (userId: string) => `walkNudges.v1.${userId}`;
const eveningId = (day: string) => `walk-evening-${day}`;

/** Today's numbers as Home or Walk last saw them. */
type DayNumbers = { date: string; steps: number; goal: number; streak: number };

type Settings = {
  /** Chosen times from NUDGE_TIMES, sorted. Empty means off. */
  times: string[];
  /** Evening summary time from EVENING_TIMES, or null when off. */
  evening: string | null;
  /** Local date ("YYYY-MM-DD") whose remaining nudges are skipped. */
  quietOn: string | null;
  /** Local date everything was last scheduled, so Home and Walk do it once a day. */
  scheduledOn: string | null;
  /** The numbers today's evening summary was written with. */
  today: DayNumbers | null;
};

export type WalkNudgeSettings = Pick<Settings, 'times' | 'evening'>;

const OFF: Settings = { times: [], evening: null, quietOn: null, scheduledOn: null, today: null };

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const isNudgeTime = (x: unknown): x is string => typeof x === 'string' && (NUDGE_TIMES as readonly string[]).includes(x);
const isEveningTime = (x: unknown): x is string => typeof x === 'string' && (EVENING_TIMES as readonly string[]).includes(x);

function isDayNumbers(x: unknown): x is DayNumbers {
  if (!x || typeof x !== 'object') return false;
  const d = x as Record<string, unknown>;
  return typeof d.date === 'string' && [d.steps, d.goal, d.streak].every((n) => typeof n === 'number' && Number.isFinite(n));
}

async function readSettings(userId: string): Promise<Settings> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (!raw) return OFF;
    const parsed = JSON.parse(raw) as Partial<Settings> | null;
    return {
      times: Array.isArray(parsed?.times) ? [...new Set(parsed.times.filter(isNudgeTime))].sort().slice(0, NUDGE_MAX) : [],
      evening: isEveningTime(parsed?.evening) ? parsed.evening : null,
      quietOn: typeof parsed?.quietOn === 'string' ? parsed.quietOn : null,
      scheduledOn: typeof parsed?.scheduledOn === 'string' ? parsed.scheduledOn : null,
      today: isDayNumbers(parsed?.today) ? parsed.today : null,
    };
  } catch {
    return OFF;
  }
}

async function saveSettings(userId: string, settings: Settings) {
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify(settings));
}

const isOff = (s: Settings) => s.times.length === 0 && s.evening === null;

/** The chosen nudge times and evening time, or null when nobody is signed in. */
export async function getWalkNudgeSettings(): Promise<WalkNudgeSettings | null> {
  const userId = await localUserId();
  if (!userId) return null;
  const { times, evening } = await readSettings(userId);
  return { times, evening };
}

/** Saves nudge times and/or the evening time, and schedules them. Returns what was saved. */
export async function setWalkNudgeSettings(change: Partial<WalkNudgeSettings>): Promise<WalkNudgeSettings> {
  const userId = await localUserId();
  if (!userId) throw new Error(getStrings().nudges.errSignedOut);
  const current = await readSettings(userId);
  const settings: Settings = {
    ...current,
    times: change.times ? [...new Set(change.times.filter(isNudgeTime))].sort().slice(0, NUDGE_MAX) : current.times,
    evening: change.evening === undefined ? current.evening : isEveningTime(change.evening) ? change.evening : null,
    scheduledOn: dayKey(new Date()),
  };
  await saveSettings(userId, settings);
  await scheduleAll(settings);
  return { times: settings.times, evening: settings.evening };
}

/**
 * Called by Home and Walk whenever they know today's numbers. Cheap to call
 * often: it reschedules everything only once a day or when today's goal was
 * just reached, and otherwise only rewrites today's evening summary when the
 * numbers changed enough to matter.
 */
export async function keepWalkNudgesFresh(numbers: { steps: number; goal: number; streak: number }): Promise<void> {
  try {
    const userId = await localUserId();
    if (!userId) return;
    const settings = await readSettings(userId);
    if (isOff(settings)) return;
    const today = dayKey(new Date());
    const goal = numbers.goal > 0 ? numbers.goal : 1;
    const steps = Math.max(0, Math.floor(numbers.steps));
    const nowNumbers: DayNumbers = { date: today, steps, goal, streak: Math.max(0, numbers.streak) };
    const reached = steps >= goal;

    const quiet = reached && settings.times.length > 0 && settings.quietOn !== today;
    if (quiet || settings.scheduledOn !== today) {
      const next: Settings = { ...settings, quietOn: quiet ? today : settings.quietOn, scheduledOn: today, today: nowNumbers };
      await saveSettings(userId, next);
      await scheduleAll(next);
      return;
    }

    const before = settings.today;
    const changed =
      !before ||
      before.date !== today ||
      before.goal !== goal ||
      before.streak !== nowNumbers.streak ||
      (before.steps >= before.goal) !== reached ||
      Math.abs(before.steps - steps) >= STEP_CHANGE;
    if (!changed || settings.evening === null) return;
    const next: Settings = { ...settings, today: nowNumbers };
    await saveSettings(userId, next);
    await scheduleTodayEvening(next);
  } catch (e) {
    console.log('Could not refresh walk nudges:', e);
  }
}

async function ensureChannel(N: NotificationsModule) {
  if (Platform.OS !== 'android') return;
  const w = getStrings().nudges;
  await N.setNotificationChannelAsync(CHANNEL_ID, {
    name: w.channelName,
    description: w.channelDescription,
    importance: N.AndroidImportance.DEFAULT,
  });
}

async function cancelOurNudges(N: NotificationsModule) {
  const scheduled = await N.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((r) => r.content.data?.kind === DATA_KIND)
      .map((r) => N.cancelScheduledNotificationAsync(r.identifier)),
  );
}

const at = (day: Date, hhmm: string) => {
  const [hour, minute] = hhmm.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute);
};

const fmt = (n: number) => n.toLocaleString('en-IN');

/** The evening summary for one day: today's uses the latest numbers, later days a plain prompt. */
function eveningBody(day: string, numbers: DayNumbers | null): string {
  const w = getStrings().nudges;
  if (!numbers || numbers.date !== day) return w.eveningGeneric;
  if (numbers.steps >= numbers.goal) return w.eveningDone(fmt(numbers.steps), numbers.streak);
  return w.eveningSoFar(fmt(numbers.steps), fmt(numbers.goal));
}

/** Rewrites only today's evening summary (same identifier, so it replaces the old one). */
async function scheduleTodayEvening(settings: Settings): Promise<void> {
  const N = loadNotifications();
  if (!N || !settings.evening) return;
  const now = new Date();
  const today = dayKey(now);
  const when = at(now, settings.evening);
  await N.cancelScheduledNotificationAsync(eveningId(today)).catch(() => undefined);
  if (when.getTime() <= now.getTime()) return;
  const p = await N.getPermissionsAsync();
  if (!p.granted) return;
  await ensureChannel(N);
  await N.scheduleNotificationAsync({
    identifier: eveningId(today),
    content: { title: getStrings().nudges.eveningTitle, body: eveningBody(today, settings.today), data: { kind: DATA_KIND } },
    trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL_ID },
  });
}

/** Replaces this app's scheduled walk nudges and evening summaries. Does nothing without permission. */
async function scheduleAll(settings: Settings): Promise<number> {
  const N = loadNotifications();
  if (!N) return 0;
  await cancelOurNudges(N);
  if (isOff(settings)) return 0;
  const p = await N.getPermissionsAsync();
  if (!p.granted) return 0;
  await ensureChannel(N);
  // Text is fixed when scheduled: in the app language at that moment.
  const w = getStrings().nudges;
  const now = new Date();
  const today = dayKey(now);
  let count = 0;
  for (let d = 0; d < DAYS_AHEAD; d += 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
    const key = dayKey(day);
    // Days since 1970 in local time, so the wording changes each day and each time.
    const dayNumber = Math.floor((day.getTime() - day.getTimezoneOffset() * 60000) / 86400000);
    if (!(key === today && settings.quietOn === today)) {
      for (const [i, time] of settings.times.entries()) {
        const when = at(day, time);
        if (when.getTime() <= now.getTime()) continue;
        const body = w.messages[(dayNumber * NUDGE_MAX + i) % w.messages.length];
        await N.scheduleNotificationAsync({
          content: { title: w.notifTitle, body, data: { kind: DATA_KIND } },
          trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL_ID },
        });
        count += 1;
      }
    }
    if (settings.evening) {
      const when = at(day, settings.evening);
      if (when.getTime() > now.getTime()) {
        await N.scheduleNotificationAsync({
          identifier: eveningId(key),
          content: { title: w.eveningTitle, body: eveningBody(key, settings.today), data: { kind: DATA_KIND } },
          trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL_ID },
        });
        count += 1;
      }
    }
  }
  return count;
}

/** Schedules the saved nudges again, e.g. after notification permission was given. */
export async function syncWalkNudges(): Promise<number> {
  const userId = await localUserId();
  if (!userId) return 0;
  return scheduleAll(await readSettings(userId));
}

/** Called on sign-out so the next person on this phone gets no nudges. */
export async function cancelAllWalkNudges(): Promise<void> {
  const N = loadNotifications();
  if (!N) return;
  try {
    await cancelOurNudges(N);
  } catch (e) {
    console.log('Could not cancel walk nudges:', e);
  }
}

/** Called after sign-in, on app start and after a language change. */
export async function restoreWalkNudges(): Promise<void> {
  if (!loadNotifications()) return;
  try {
    await syncWalkNudges();
  } catch (e) {
    console.log('Could not restore walk nudges:', e);
  }
}
