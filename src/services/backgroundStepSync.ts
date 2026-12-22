/**
 * Background step sync (Android). About every 15 minutes, even with Chalega
 * closed, Android's WorkManager wakes this task: it reads today's and
 * yesterday's steps from Health Connect and uploads the higher totals, so the
 * family circle, ward tables and challenges stay current without opening the
 * app. Android decides the exact timing and may delay it to save battery.
 *
 * Needs Health Connect connected with the background read permission
 * (READ_HEALTH_DATA_IN_BACKGROUND). Imported from app/_layout so the task is
 * defined before Android starts it.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import {
  canReadStepsInBackground,
  readTodayStepsFromHealthConnect,
  readYesterdayStepsFromHealthConnect,
} from '@/lib/healthConnect';
import { syncStepsForDate } from '@/services/dailyStepsService';

export const STEP_SYNC_TASK = 'chalega-step-sync';
const LAST_RUN_KEY = 'steps.backgroundSync.lastRun.v1';
const MINUTES = 15;

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Reads Health Connect and uploads today's and yesterday's totals. Returns false when it can't read. */
export async function syncStepsFromHealthConnectNow(): Promise<boolean> {
  if (!(await canReadStepsInBackground())) return false;
  const today = await readTodayStepsFromHealthConnect();
  if (today === null) return false;
  const now = new Date();
  await syncStepsForDate(dateKey(now), today);
  const yesterday = await readYesterdayStepsFromHealthConnect();
  if (yesterday !== null && yesterday > 0) {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    await syncStepsForDate(dateKey(y), yesterday).catch(() => undefined);
  }
  await AsyncStorage.setItem(LAST_RUN_KEY, String(Date.now())).catch(() => undefined);
  return true;
}

if (Platform.OS === 'android' && !TaskManager.isTaskDefined(STEP_SYNC_TASK)) {
  TaskManager.defineTask(STEP_SYNC_TASK, async () => {
    try {
      return (await syncStepsFromHealthConnectNow())
        ? BackgroundTask.BackgroundTaskResult.Success
        : BackgroundTask.BackgroundTaskResult.Failed;
    } catch (e) {
      console.warn('[STEP_SYNC] Background sync failed:', e);
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

/**
 * Registers the background task once Health Connect allows background reads.
 * Safe to call on every Home visit: does nothing when already registered.
 * Returns whether background sync is on.
 */
export async function ensureBackgroundStepSync(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    if (!(await canReadStepsInBackground())) return false;
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return false;
    if (!(await TaskManager.isTaskRegisteredAsync(STEP_SYNC_TASK))) {
      await BackgroundTask.registerTaskAsync(STEP_SYNC_TASK, { minimumInterval: MINUTES });
    }
    return true;
  } catch (e) {
    console.warn('[STEP_SYNC] Could not register background sync:', e);
    return false;
  }
}

/** When the background task last uploaded steps (ms), or null. */
export async function lastBackgroundSync(): Promise<number | null> {
  try {
    const v = await AsyncStorage.getItem(LAST_RUN_KEY);
    return v ? Number(v) : null;
  } catch {
    return null;
  }
}
