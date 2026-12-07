/**
 * Walk nudges: up to three short "time for a walk" reminders a day, at times
 * the person picks. Kept on this phone only, under the signed-in user's id.
 *
 * Why this shape (HeartSteps micro-randomised trial, Klasnja et al. 2019):
 * walking suggestions at user-chosen times raised steps in the next 30
 * minutes, the effect faded as people got used to them, and "stop sitting"
 * messages showed no effect. So: few nudges, chosen times, wording that
 * changes from day to day, and quiet once the goal is reached.
 *
 * How "quiet once the goal is reached" works: a local notification can't look
 * at today's steps when it fires. So nudges are scheduled one by one for the
 * next DAYS_AHEAD days. Home and Walk call keepWalkNudgesFresh(): once a day
 * it moves the window forward, and when today's goal is reached it skips
 * today's remaining nudges. If the app isn't opened for DAYS_AHEAD days the
 * nudges simply stop, which is also the polite thing to do.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { getStrings } from '@/lib/i18n';
import { localUserId } from '@/lib/localUser';
import { loadNotifications, type NotificationsModule } from '@/lib/medicineReminders';

/** The times a person can choose, "HH:MM" 24-hour. */
export const NUDGE_TIMES = ['08:00', '11:00', '13:00', '17:00', '19:00'] as const;
export const NUDGE_MAX = 3;
const DAYS_AHEAD = 14;

const CHANNEL_ID = 'walk-nudges';
const DATA_KIND = 'walk-nudge';
const storageKey = (userId: string) => `walkNudges.v1.${userId}`;

type Settings = {
  /** Chosen times from NUDGE_TIMES, sorted. Empty means off. */
  times: string[];
  /** Local date ("YYYY-MM-DD") whose remaining nudges are skipped. */
  quietOn: string | null;
  /** Local date the nudges were last scheduled, so Home and Walk do it once a day. */
  scheduledOn: string | null;
};

const OFF: Settings = { times: [], quietOn: null, scheduledOn: null };

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const isNudgeTime = (x: unknown): x is string => typeof x === 'string' && (NUDGE_TIMES as readonly string[]).includes(x);

async function readSettings(userId: string): Promise<Settings> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (!raw) return OFF;
    const parsed = JSON.parse(raw) as Partial<Settings> | null;
    const times = Array.isArray(parsed?.times) ? [...new Set(parsed.times.filter(isNudgeTime))].sort().slice(0, NUDGE_MAX) : [];
    const quietOn = typeof parsed?.quietOn === 'string' ? parsed.quietOn : null;
    const scheduledOn = typeof parsed?.scheduledOn === 'string' ? parsed.scheduledOn : null;
    return { times, quietOn, scheduledOn };
  } catch {
    return OFF;
  }
}

/** The chosen times, or null when nobody is signed in. */
export async function getWalkNudgeTimes(): Promise<string[] | null> {
  const userId = await localUserId();
  if (!userId) return null;
  return (await readSettings(userId)).times;
}

/** Saves the chosen times (at most NUDGE_MAX) and schedules them. Returns the saved times. */
export async function setWalkNudgeTimes(times: string[]): Promise<string[]> {
  const userId = await localUserId();
  if (!userId) throw new Error(getStrings().nudges.errSignedOut);
  const clean = [...new Set(times.filter(isNudgeTime))].sort().slice(0, NUDGE_MAX);
  const settings = { ...(await readSettings(userId)), times: clean, scheduledOn: dayKey(new Date()) };
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify(settings));
  await scheduleNudges(settings);
  return clean;
}

/**
 * Called by Home and Walk whenever they know today's steps. Cheap to call
 * often: it only reschedules when today's goal was just reached or once a day.
 */
export async function keepWalkNudgesFresh(goalReached: boolean): Promise<void> {
  try {
    const userId = await localUserId();
    if (!userId) return;
    const settings = await readSettings(userId);
    const today = dayKey(new Date());
    if (settings.times.length === 0) return;
    const quiet = goalReached && settings.quietOn !== today;
    if (!quiet && settings.scheduledOn === today) return;
    const next = { ...settings, quietOn: quiet ? today : settings.quietOn, scheduledOn: today };
    await AsyncStorage.setItem(storageKey(userId), JSON.stringify(next));
    await scheduleNudges(next);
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

/** Replaces this app's scheduled walk nudges. Does nothing without notification permission. */
async function scheduleNudges(settings: Settings): Promise<number> {
  const N = loadNotifications();
  if (!N) return 0;
  await cancelOurNudges(N);
  if (settings.times.length === 0) return 0;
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
    if (dayKey(day) === settings.quietOn && dayKey(day) === today) continue;
    // Days since 1970 in local time, so the wording changes each day and each time.
    const dayNumber = Math.floor((day.getTime() - day.getTimezoneOffset() * 60000) / 86400000);
    for (const [i, time] of settings.times.entries()) {
      const [hour, minute] = time.split(':').map(Number);
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute);
      if (at.getTime() <= now.getTime()) continue;
      const body = w.messages[(dayNumber * NUDGE_MAX + i) % w.messages.length];
      await N.scheduleNotificationAsync({
        content: { title: w.notifTitle, body, data: { kind: DATA_KIND } },
        trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL_ID },
      });
      count += 1;
    }
  }
  return count;
}

/** Schedules the saved nudges again, e.g. after notification permission was given. */
export async function syncWalkNudges(): Promise<number> {
  const userId = await localUserId();
  if (!userId) return 0;
  return scheduleNudges(await readSettings(userId));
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
