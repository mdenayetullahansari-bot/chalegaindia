/**
 * Medicine reminders (Milestone 5). Kept on this phone only.
 *
 * - The medicine list is saved in AsyncStorage under the signed-in user's id,
 *   so two accounts on one phone never see each other's list. Nothing is sent
 *   to the server. It is not backed up and does not move to a new phone.
 * - Reminders are local daily notifications (expo-notifications). They keep
 *   working offline and after a restart (RECEIVE_BOOT_COMPLETED).
 * - By default the notification does not name the medicine, so nothing
 *   private shows on the lock screen. (Android lets only the user change a
 *   channel's lock-screen visibility, so this default is what protects it.)
 * - On time: expo-notifications uses an exact alarm when Android allows
 *   "Alarms & reminders" (SCHEDULE_EXACT_ALARM, declared in app.json; on by
 *   default on Android 12-13, off by default on 14+). Without it Android may
 *   deliver a reminder up to about an hour late.
 * - The app gives no dosing advice and does not check interactions.
 *
 * expo-notifications needs its native module in the app binary. It is
 * required lazily, only after `notificationsAvailable()` confirms the module,
 * so older builds (and OTA updates on them) never crash.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

import { getStrings } from '@/lib/i18n';
import type { Strings } from '@/lib/i18n/en';
import { localUserId } from '@/lib/localUser';

export type NotificationsModule = typeof import('expo-notifications');

export type Medicine = {
  id: string;
  name: string;
  /** Free text from the user, e.g. "1 tablet" or "5 ml". Optional. */
  dose: string;
  /** Daily times as "HH:MM" (24-hour), 1 to 4, sorted. */
  times: string[];
  /** Show the medicine name in the notification (and on the lock screen). */
  showName: boolean;
  createdAt: string;
};

export const MEDICINE_LIMITS = {
  nameMax: 60,
  doseMax: 40,
  timesMax: 4,
  medicinesMax: 20,
} as const;

const CHANNEL_ID = 'medicine-reminders';
const DATA_KIND = 'medicine-reminder';
const storageKey = (userId: string) => `medicines.v1.${userId}`;

/* Native module ------------------------------------------------------- */

let cached: NotificationsModule | null | undefined;

/** The expo-notifications module, or null when this app build doesn't include it. */
export function loadNotifications(): NotificationsModule | null {
  if (cached !== undefined) return cached;
  cached = null;
  if (Platform.OS === 'web') return cached;
  try {
    if (requireOptionalNativeModule('ExpoNotificationScheduler')) {
      // Required lazily so expo-notifications is never evaluated without its native module.
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy load: the native module may be missing
      const N = require('expo-notifications') as NotificationsModule;
      N.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
      cached = N;
    }
  } catch (e) {
    console.log('Medicine reminders unavailable:', e);
    cached = null;
  }
  return cached;
}

export const notificationsAvailable = () => loadNotifications() !== null;

/* Time helpers --------------------------------------------------------- */

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** "8:5" is not accepted; "8:05" and "08:05" are. Returns "HH:MM" or null. */
export function normaliseTime(input: string): string | null {
  const m = TIME.exec(input.trim());
  if (!m) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

/** "08:00" -> "8:00 am", "20:30" -> "8:30 pm". */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h < 12 ? 'am' : 'pm';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/* Storage -------------------------------------------------------------- */

/** Works offline too: see localUser.ts. */
export async function currentUserId(): Promise<string | null> {
  return localUserId();
}

function isMedicine(x: unknown): x is Medicine {
  if (!x || typeof x !== 'object') return false;
  const m = x as Record<string, unknown>;
  return (
    typeof m.id === 'string' &&
    typeof m.name === 'string' &&
    typeof m.dose === 'string' &&
    Array.isArray(m.times) &&
    m.times.every((t) => typeof t === 'string' && normaliseTime(t) === t) &&
    typeof m.showName === 'boolean'
  );
}

/** Returns null when nobody is signed in. */
export async function listMyMedicines(): Promise<Medicine[] | null> {
  const userId = await currentUserId();
  if (!userId) return null;
  const raw = await AsyncStorage.getItem(storageKey(userId));
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isMedicine) : [];
  } catch {
    return [];
  }
}

async function saveMyMedicines(list: Medicine[]): Promise<void> {
  const userId = await currentUserId();
  if (!userId) throw new Error(getStrings().medicines.errSignedOut);
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify(list));
}

export type MedicineInput = Pick<Medicine, 'name' | 'dose' | 'times' | 'showName'>;

/** Words for messages; a screen passes its own so they follow the app language. */
type MedicineWords = Strings['medicines'];

export function validateMedicine(input: MedicineInput, w: MedicineWords = getStrings().medicines): string | null {
  const name = input.name.trim();
  if (!name) return w.errName;
  if (name.length > MEDICINE_LIMITS.nameMax) return w.errNameLong(MEDICINE_LIMITS.nameMax);
  if (input.dose.trim().length > MEDICINE_LIMITS.doseMax) return w.errDoseLong(MEDICINE_LIMITS.doseMax);
  if (input.times.length === 0) return w.errNoTime;
  if (input.times.length > MEDICINE_LIMITS.timesMax) return w.errTooManyTimes(MEDICINE_LIMITS.timesMax);
  if (input.times.some((t) => normaliseTime(t) !== t)) return w.errBadTime;
  return null;
}

export async function addMedicine(input: MedicineInput): Promise<Medicine[]> {
  const problem = validateMedicine(input);
  if (problem) throw new Error(problem);
  const list = (await listMyMedicines()) ?? [];
  if (list.length >= MEDICINE_LIMITS.medicinesMax) {
    throw new Error(getStrings().medicines.errFull(MEDICINE_LIMITS.medicinesMax));
  }
  const medicine: Medicine = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: input.name.trim(),
    dose: input.dose.trim(),
    times: [...new Set(input.times)].sort(),
    showName: input.showName,
    createdAt: new Date().toISOString(),
  };
  const next = [...list, medicine];
  await saveMyMedicines(next);
  await syncMedicineReminders(next);
  return next;
}

export async function deleteMedicine(id: string): Promise<Medicine[]> {
  const list = (await listMyMedicines()) ?? [];
  const next = list.filter((m) => m.id !== id);
  await saveMyMedicines(next);
  await syncMedicineReminders(next);
  return next;
}

/* Permission ----------------------------------------------------------- */

export type ReminderPermission = 'granted' | 'undetermined' | 'denied' | 'unavailable';

export async function getReminderPermission(): Promise<ReminderPermission> {
  const N = loadNotifications();
  if (!N) return 'unavailable';
  const p = await N.getPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestReminderPermission(): Promise<ReminderPermission> {
  const N = loadNotifications();
  if (!N) return 'unavailable';
  await ensureChannel(N);
  const p = await N.requestPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

/* Scheduling ----------------------------------------------------------- */

async function ensureChannel(N: NotificationsModule) {
  if (Platform.OS !== 'android') return;
  await N.setNotificationChannelAsync(CHANNEL_ID, {
    name: getStrings().medicines.channelName,
    description: getStrings().medicines.channelDescription,
    importance: N.AndroidImportance.HIGH,
  });
}

async function cancelOurReminders(N: NotificationsModule) {
  const scheduled = await N.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((r) => r.content.data?.kind === DATA_KIND)
      .map((r) => N.cancelScheduledNotificationAsync(r.identifier)),
  );
}

/**
 * Replaces this app's scheduled medicine reminders with one daily reminder
 * per medicine and time. Does nothing when notifications are unavailable or
 * not allowed (the list is still saved).
 */
export async function syncMedicineReminders(list: Medicine[]): Promise<number> {
  const N = loadNotifications();
  if (!N) return 0;
  await cancelOurReminders(N);
  const p = await N.getPermissionsAsync();
  if (!p.granted) return 0;
  await ensureChannel(N);
  // Text is fixed when scheduled: in the app language at that moment.
  const w = getStrings().medicines;
  let count = 0;
  for (const m of list) {
    for (const t of m.times) {
      const [hour, minute] = t.split(':').map(Number);
      const what = m.dose ? `${m.name}, ${m.dose}` : m.name;
      await N.scheduleNotificationAsync({
        content: {
          title: w.notifTitle,
          body: m.showName ? w.notifNamed(what) : w.notifHidden,
          data: { kind: DATA_KIND, medicineId: m.id },
        },
        trigger: { type: N.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: CHANNEL_ID },
      });
      count += 1;
    }
  }
  return count;
}

/** Called on sign-out so the next person on this phone gets no reminders. */
export async function cancelAllMedicineReminders(): Promise<void> {
  const N = loadNotifications();
  if (!N) return;
  try {
    await cancelOurReminders(N);
  } catch (e) {
    console.log('Could not cancel medicine reminders:', e);
  }
}

/** Called after sign-in: schedules the signed-in user's saved reminders again. */
export async function restoreMedicineReminders(): Promise<void> {
  if (!loadNotifications()) return;
  try {
    const list = await listMyMedicines();
    if (list) await syncMedicineReminders(list);
  } catch (e) {
    console.log('Could not restore medicine reminders:', e);
  }
}
