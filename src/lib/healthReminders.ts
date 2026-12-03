/**
 * Appointment and check-up reminders (Milestone 5). Kept on this phone only,
 * like medicine reminders (see medicineReminders.ts for the shared setup).
 *
 * - Appointments: a one-off date and time. Optional reminders the evening
 *   before (7 pm) and a few hours before.
 * - Check-ups: something the user repeats every N months (a blood test, an
 *   eye check-up). One reminder at 9 am on the due date. "Done" moves the due
 *   date on by N months from the day it was done.
 * - The user chooses how often. The app does not recommend intervals; the
 *   screen says to ask a doctor.
 * - Notifications hide the details by default.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { NotificationsModule, currentUserId, loadNotifications } from '@/lib/medicineReminders';

export type Appointment = {
  id: string;
  /** e.g. "Dr Sen, cardiology". */
  title: string;
  /** Optional, e.g. "SSKM OPD". */
  place: string;
  /** Local date "YYYY-MM-DD". */
  date: string;
  /** Local time "HH:MM" (24-hour). */
  time: string;
  remindDayBefore: boolean;
  /** 0 means no same-day reminder. */
  remindHoursBefore: 0 | 1 | 2 | 3;
  showDetails: boolean;
  createdAt: string;
};

export type Checkup = {
  id: string;
  name: string;
  everyMonths: number;
  /** Local date "YYYY-MM-DD". */
  nextDue: string;
  lastDone: string | null;
  showName: boolean;
  createdAt: string;
};

export const CARE_LIMITS = {
  titleMax: 60,
  placeMax: 60,
  appointmentsMax: 30,
  checkupsMax: 12,
} as const;

export const CHECKUP_INTERVALS = [1, 3, 6, 12, 24] as const;
export const HOURS_BEFORE = [0, 1, 2, 3] as const;
export const CHECKUP_PRESETS = [
  'Blood pressure check',
  'Blood sugar test',
  'Cholesterol test',
  'Eye check-up',
  'Dental check-up',
  'Full body check-up',
];

const CHANNEL_ID = 'care-reminders';
const KIND_APPOINTMENT = 'appointment-reminder';
const KIND_CHECKUP = 'checkup-reminder';
const DAY_BEFORE_HOUR = 19;
const CHECKUP_HOUR = 9;
const appointmentsKey = (userId: string) => `appointments.v1.${userId}`;
const checkupsKey = (userId: string) => `checkups.v1.${userId}`;

/* Dates ---------------------------------------------------------------- */

const pad = (n: number) => String(n).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayIso(): string {
  return toIsoDate(new Date());
}

/** "5-1-2027", "05/01/2027" or "05.01.2027" -> "2027-01-05". Null if not a real date. */
export function parseDayMonthYear(input: string): string | null {
  const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(input.trim());
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return toIsoDate(date);
}

function isIsoDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/** Local Date for "YYYY-MM-DD" at hour:minute. */
export function localDateTime(iso: string, hour = 0, minute = 0): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, hour, minute);
}

/** "2027-01-05" -> "5 Jan 2027". */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Adds months, keeping the day where possible (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(y, m - 1 + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d, lastDay));
  return toIsoDate(target);
}

/** Whole days from today to the date (negative when past). */
export function daysUntil(iso: string): number {
  const today = localDateTime(todayIso());
  return Math.round((localDateTime(iso).getTime() - today.getTime()) / 86_400_000);
}

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function formatClock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m)} ${h < 12 ? 'am' : 'pm'}`;
}

export function appointmentStart(a: Pick<Appointment, 'date' | 'time'>): Date {
  const [h, m] = a.time.split(':').map(Number);
  return localDateTime(a.date, h, m);
}

/* Storage -------------------------------------------------------------- */

function isAppointment(x: unknown): x is Appointment {
  if (!x || typeof x !== 'object') return false;
  const a = x as Record<string, unknown>;
  return (
    typeof a.id === 'string' &&
    typeof a.title === 'string' &&
    typeof a.place === 'string' &&
    isIsoDate(a.date) &&
    typeof a.time === 'string' &&
    TIME.test(a.time) &&
    typeof a.remindDayBefore === 'boolean' &&
    (HOURS_BEFORE as readonly unknown[]).includes(a.remindHoursBefore) &&
    typeof a.showDetails === 'boolean'
  );
}

function isCheckup(x: unknown): x is Checkup {
  if (!x || typeof x !== 'object') return false;
  const c = x as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    typeof c.name === 'string' &&
    (CHECKUP_INTERVALS as readonly unknown[]).includes(c.everyMonths) &&
    isIsoDate(c.nextDue) &&
    (c.lastDone === null || isIsoDate(c.lastDone)) &&
    typeof c.showName === 'boolean'
  );
}

async function readList<T>(key: string, guard: (x: unknown) => x is T): Promise<T[]> {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(guard) : [];
  } catch {
    return [];
  }
}

export type CareLists = { appointments: Appointment[]; checkups: Checkup[] };

/** Returns null when nobody is signed in. Appointments by date, check-ups by due date. */
export async function listMyCare(): Promise<CareLists | null> {
  const userId = await currentUserId();
  if (!userId) return null;
  const [appointments, checkups] = await Promise.all([
    readList(appointmentsKey(userId), isAppointment),
    readList(checkupsKey(userId), isCheckup),
  ]);
  return {
    appointments: appointments.sort((a, b) => appointmentStart(a).getTime() - appointmentStart(b).getTime()),
    checkups: checkups.sort((a, b) => a.nextDue.localeCompare(b.nextDue)),
  };
}

async function saveMyCare(lists: CareLists): Promise<CareLists> {
  const userId = await currentUserId();
  if (!userId) throw new Error('Sign in to save reminders.');
  await AsyncStorage.multiSet([
    [appointmentsKey(userId), JSON.stringify(lists.appointments)],
    [checkupsKey(userId), JSON.stringify(lists.checkups)],
  ]);
  await syncCareReminders(lists);
  return (await listMyCare()) ?? lists;
}

async function current(): Promise<CareLists> {
  return (await listMyCare()) ?? { appointments: [], checkups: [] };
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/* Appointments --------------------------------------------------------- */

export type AppointmentInput = Pick<
  Appointment,
  'title' | 'place' | 'date' | 'time' | 'remindDayBefore' | 'remindHoursBefore' | 'showDetails'
>;

export function validateAppointment(input: AppointmentInput): string | null {
  const title = input.title.trim();
  if (!title) return 'Enter who or what the appointment is for.';
  if (title.length > CARE_LIMITS.titleMax) return `Keep it under ${CARE_LIMITS.titleMax} characters.`;
  if (input.place.trim().length > CARE_LIMITS.placeMax) return `Keep the place under ${CARE_LIMITS.placeMax} characters.`;
  if (!isIsoDate(input.date)) return 'Enter the date as DD-MM-YYYY.';
  if (!TIME.test(input.time)) return 'Enter the time as HH:MM, 24-hour.';
  if (appointmentStart(input).getTime() <= Date.now()) return 'Choose a date and time in the future.';
  return null;
}

export async function addAppointment(input: AppointmentInput): Promise<CareLists> {
  const problem = validateAppointment(input);
  if (problem) throw new Error(problem);
  const lists = await current();
  if (lists.appointments.length >= CARE_LIMITS.appointmentsMax) {
    throw new Error(`You can keep up to ${CARE_LIMITS.appointmentsMax} appointments. Remove a past one first.`);
  }
  const appointment: Appointment = {
    ...input,
    id: newId(),
    title: input.title.trim(),
    place: input.place.trim(),
    createdAt: new Date().toISOString(),
  };
  return saveMyCare({ ...lists, appointments: [...lists.appointments, appointment] });
}

export async function deleteAppointment(id: string): Promise<CareLists> {
  const lists = await current();
  return saveMyCare({ ...lists, appointments: lists.appointments.filter((a) => a.id !== id) });
}

/* Check-ups ------------------------------------------------------------ */

export type CheckupInput = Pick<Checkup, 'name' | 'everyMonths' | 'nextDue' | 'showName'>;

export function validateCheckup(input: CheckupInput): string | null {
  const name = input.name.trim();
  if (!name) return 'Enter the check-up name.';
  if (name.length > CARE_LIMITS.titleMax) return `Keep the name under ${CARE_LIMITS.titleMax} characters.`;
  if (!(CHECKUP_INTERVALS as readonly number[]).includes(input.everyMonths)) return 'Choose how often.';
  if (!isIsoDate(input.nextDue)) return 'Enter the next due date as DD-MM-YYYY.';
  if (daysUntil(input.nextDue) < 0) return 'The next due date can’t be in the past.';
  return null;
}

export async function addCheckup(input: CheckupInput): Promise<CareLists> {
  const problem = validateCheckup(input);
  if (problem) throw new Error(problem);
  const lists = await current();
  if (lists.checkups.length >= CARE_LIMITS.checkupsMax) {
    throw new Error(`You can keep up to ${CARE_LIMITS.checkupsMax} check-ups.`);
  }
  const checkup: Checkup = {
    ...input,
    id: newId(),
    name: input.name.trim(),
    lastDone: null,
    createdAt: new Date().toISOString(),
  };
  return saveMyCare({ ...lists, checkups: [...lists.checkups, checkup] });
}

/** Records the check-up as done today; the next one is due everyMonths from today. */
export async function markCheckupDone(id: string): Promise<CareLists> {
  const lists = await current();
  const today = todayIso();
  return saveMyCare({
    ...lists,
    checkups: lists.checkups.map((c) =>
      c.id === id ? { ...c, lastDone: today, nextDue: addMonths(today, c.everyMonths) } : c,
    ),
  });
}

export async function deleteCheckup(id: string): Promise<CareLists> {
  const lists = await current();
  return saveMyCare({ ...lists, checkups: lists.checkups.filter((c) => c.id !== id) });
}

/* Scheduling ----------------------------------------------------------- */

async function ensureChannel(N: NotificationsModule) {
  if (Platform.OS !== 'android') return;
  await N.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Appointments and check-ups',
    description: 'Reminders for appointments and regular check-ups you added.',
    importance: N.AndroidImportance.HIGH,
  });
}

async function cancelCare(N: NotificationsModule) {
  const scheduled = await N.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((r) => r.content.data?.kind === KIND_APPOINTMENT || r.content.data?.kind === KIND_CHECKUP)
      .map((r) => N.cancelScheduledNotificationAsync(r.identifier)),
  );
}

type Planned = { when: Date; title: string; body: string; kind: string; itemId: string };

/** The reminders that should exist now: only ones in the future. */
export function plannedCareReminders(lists: CareLists, now = new Date()): Planned[] {
  const out: Planned[] = [];
  const soon = now.getTime() + 30_000;
  for (const a of lists.appointments) {
    const start = appointmentStart(a);
    const what = a.showDetails ? `${a.title}${a.place ? ` at ${a.place}` : ''}` : 'You have an appointment';
    const clock = formatClock(a.time);
    if (a.remindDayBefore) {
      const when = localDateTime(a.date, DAY_BEFORE_HOUR);
      when.setDate(when.getDate() - 1);
      if (when.getTime() > soon) {
        out.push({ when, title: 'Appointment tomorrow', body: `${what} tomorrow at ${clock}.`, kind: KIND_APPOINTMENT, itemId: a.id });
      }
    }
    if (a.remindHoursBefore > 0) {
      const when = new Date(start.getTime() - a.remindHoursBefore * 3_600_000);
      if (when.getTime() > soon) {
        out.push({ when, title: 'Appointment today', body: `${what} at ${clock}.`, kind: KIND_APPOINTMENT, itemId: a.id });
      }
    }
  }
  for (const c of lists.checkups) {
    const when = localDateTime(c.nextDue, CHECKUP_HOUR);
    if (when.getTime() > soon) {
      out.push({
        when,
        title: 'Check-up due',
        body: c.showName ? `Your ${c.name} is due today.` : 'A check-up is due today. Open the app to see which one.',
        kind: KIND_CHECKUP,
        itemId: c.id,
      });
    }
  }
  return out;
}

/**
 * Replaces this app's appointment and check-up reminders. Does nothing when
 * notifications are unavailable or not allowed (the lists are still saved).
 */
export async function syncCareReminders(lists: CareLists): Promise<number> {
  const N = loadNotifications();
  if (!N) return 0;
  await cancelCare(N);
  const p = await N.getPermissionsAsync();
  if (!p.granted) return 0;
  await ensureChannel(N);
  const planned = plannedCareReminders(lists);
  for (const r of planned) {
    await N.scheduleNotificationAsync({
      content: { title: r.title, body: r.body, data: { kind: r.kind, itemId: r.itemId } },
      trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: r.when, channelId: CHANNEL_ID },
    });
  }
  return planned.length;
}

export async function cancelAllCareReminders(): Promise<void> {
  const N = loadNotifications();
  if (!N) return;
  try {
    await cancelCare(N);
  } catch (e) {
    console.log('Could not cancel care reminders:', e);
  }
}

export async function restoreCareReminders(): Promise<void> {
  if (!loadNotifications()) return;
  try {
    const lists = await listMyCare();
    if (lists) await syncCareReminders(lists);
  } catch (e) {
    console.log('Could not restore care reminders:', e);
  }
}
