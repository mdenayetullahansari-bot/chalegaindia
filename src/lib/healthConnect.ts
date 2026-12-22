/**
 * Health Connect steps (launch item 3), Android only.
 *
 * Reads today's step total from Health Connect, which other apps (Google Fit,
 * Samsung Health, watches) write to. The app only asks to READ steps, and only
 * when the person taps "Connect Health Connect"; it never writes health data.
 *
 * react-native-health-connect looks up its native module with getEnforcing(),
 * which throws on builds that don't include it (older installed builds, web,
 * iOS). So the package is required lazily, only after checking the native
 * module is present, like loadNotifications() in medicineReminders.ts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, TurboModuleRegistry } from 'react-native';

type HealthConnectModule = typeof import('react-native-health-connect');

/** 'unavailable': this app build or phone can't use it. 'needs_update': Health Connect must be installed or updated. */
export type HealthConnectStatus = 'unavailable' | 'needs_update' | 'not_connected' | 'connected';

const CONNECTED_KEY = 'healthconnect.steps.v1';
const SDK_AVAILABLE = 3;
const SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED = 2;

let cached: HealthConnectModule | null | undefined;
let initialized = false;

function loadHealthConnect(): HealthConnectModule | null {
  if (cached !== undefined) return cached;
  cached = null;
  if (Platform.OS !== 'android') return cached;
  try {
    if (TurboModuleRegistry.get('HealthConnect')) {
      // Required lazily so the package is never evaluated without its native module.
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy load: the native module may be missing
      cached = require('react-native-health-connect') as HealthConnectModule;
    }
  } catch (e) {
    console.log('Health Connect unavailable:', e);
    cached = null;
  }
  return cached;
}

async function ready(HC: HealthConnectModule): Promise<'ok' | 'unavailable' | 'needs_update'> {
  const sdk = await HC.getSdkStatus();
  if (sdk === SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return 'needs_update';
  if (sdk !== SDK_AVAILABLE) return 'unavailable';
  if (!initialized) initialized = await HC.initialize();
  return initialized ? 'ok' : 'unavailable';
}

async function hasStepsPermission(HC: HealthConnectModule): Promise<boolean> {
  const granted = await HC.getGrantedPermissions();
  return granted.some(
    (p) => 'recordType' in p && p.recordType === 'Steps' && 'accessType' in p && p.accessType === 'read',
  );
}

async function hasBackgroundRead(HC: HealthConnectModule): Promise<boolean> {
  const granted = await HC.getGrantedPermissions();
  return granted.some((p) => 'recordType' in p && p.recordType === 'BackgroundAccessPermission');
}

/** Whether the person turned it on in Chalega (they can turn it off without revoking in Android). */
async function wantsSync(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(CONNECTED_KEY)) === 'on';
  } catch {
    return false;
  }
}

export async function getHealthConnectStatus(): Promise<HealthConnectStatus> {
  const HC = loadHealthConnect();
  if (!HC) return 'unavailable';
  try {
    const r = await ready(HC);
    if (r !== 'ok') return r;
    return (await wantsSync()) && (await hasStepsPermission(HC)) ? 'connected' : 'not_connected';
  } catch (e) {
    console.log('Health Connect status failed:', e);
    return 'unavailable';
  }
}

/** Call only from a button the person tapped. Shows Android's Health Connect permission screen. */
export async function connectHealthConnect(): Promise<HealthConnectStatus> {
  const HC = loadHealthConnect();
  if (!HC) return 'unavailable';
  const r = await ready(HC);
  if (r !== 'ok') return r;
  if (!(await hasStepsPermission(HC)) || !(await hasBackgroundRead(HC))) {
    // Background read lets Chalega upload steps every ~15 minutes with the app
    // closed. Phones that don't support it just don't grant it.
    await HC.requestPermission([
      { accessType: 'read', recordType: 'Steps' },
      { accessType: 'read', recordType: 'BackgroundAccessPermission' },
    ]);
  }
  if (!(await hasStepsPermission(HC))) return 'not_connected';
  await AsyncStorage.setItem(CONNECTED_KEY, 'on');
  return 'connected';
}

/** Whether steps can be read while Chalega is closed (Health Connect connected and background read granted). */
export async function canReadStepsInBackground(): Promise<boolean> {
  const HC = loadHealthConnect();
  if (!HC) return false;
  try {
    if (!(await wantsSync())) return false;
    if ((await ready(HC)) !== 'ok') return false;
    return (await hasStepsPermission(HC)) && (await hasBackgroundRead(HC));
  } catch (e) {
    console.log('Health Connect background check failed:', e);
    return false;
  }
}

/** Call only from a button the person tapped: asks for background read if it is missing. */
export async function requestBackgroundStepReads(): Promise<boolean> {
  const HC = loadHealthConnect();
  if (!HC) return false;
  try {
    if ((await ready(HC)) !== 'ok') return false;
    if (!(await hasBackgroundRead(HC))) {
      await HC.requestPermission([
        { accessType: 'read', recordType: 'Steps' },
        { accessType: 'read', recordType: 'BackgroundAccessPermission' },
      ]);
    }
    return (await hasStepsPermission(HC)) && (await hasBackgroundRead(HC));
  } catch (e) {
    console.log('Health Connect background request failed:', e);
    return false;
  }
}

/** Stops reading in Chalega. Android's own permission stays until the person removes it in Health Connect. */
export async function disconnectHealthConnect(): Promise<void> {
  await AsyncStorage.removeItem(CONNECTED_KEY);
}

export function openHealthConnectApp(): void {
  try {
    loadHealthConnect()?.openHealthConnectSettings();
  } catch (e) {
    console.log('Could not open Health Connect:', e);
  }
}

/**
 * Today's steps (local midnight until now) from Health Connect, or null when
 * not connected or the read fails. Health Connect removes duplicates between
 * apps itself when aggregating.
 */
export async function readTodayStepsFromHealthConnect(): Promise<number | null> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return readStepsBetween(start, new Date());
}

/**
 * Yesterday's whole-day total (local midnight to midnight), or null when not
 * connected or the read fails. Lets the app save steps walked after the last
 * time it was opened yesterday, so challenges and competitions still count them.
 */
export async function readYesterdayStepsFromHealthConnect(): Promise<number | null> {
  const end = new Date();
  end.setHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setDate(start.getDate() - 1);
  return readStepsBetween(start, end);
}

export async function readStepsBetween(start: Date, end: Date): Promise<number | null> {
  const HC = loadHealthConnect();
  if (!HC) return null;
  try {
    if (!(await wantsSync())) return null;
    if ((await ready(HC)) !== 'ok') return null;
    if (!(await hasStepsPermission(HC))) return null;
    const result = await HC.aggregateRecord({
      recordType: 'Steps',
      timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end.toISOString() },
    });
    const total = Number(result.COUNT_TOTAL);
    return Number.isFinite(total) && total >= 0 ? Math.floor(total) : null;
  } catch (e) {
    console.log('Health Connect read failed:', e);
    return null;
  }
}

/**
 * The apps that wrote today's steps into Health Connect (Android package
 * names, e.g. a watch's phone app), or null when not connected or the read
 * fails. Used by "Connect your watch" to show where steps come from.
 */
export async function readTodayStepSources(): Promise<string[] | null> {
  const HC = loadHealthConnect();
  if (!HC) return null;
  try {
    if (!(await wantsSync())) return null;
    if ((await ready(HC)) !== 'ok') return null;
    if (!(await hasStepsPermission(HC))) return null;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const result = await HC.aggregateRecord({
      recordType: 'Steps',
      timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: new Date().toISOString() },
    });
    return Array.isArray(result.dataOrigins) ? result.dataOrigins.filter((x) => typeof x === 'string') : [];
  } catch (e) {
    console.log('Health Connect sources read failed:', e);
    return null;
  }
}

/** Friendly names for the phone apps of common watches and step counters. */
const KNOWN_SOURCES: Record<string, string> = {
  'com.sec.android.app.shealth': 'Samsung Health',
  'com.garmin.android.apps.connectmobile': 'Garmin Connect',
  'com.fitbit.FitbitMobile': 'Fitbit',
  'com.google.android.apps.fitness': 'Google Fit',
  'com.google.android.apps.healthdata': 'Health Connect',
  'com.xiaomi.wearable': 'Mi Fitness',
  'com.huami.watch.hmwatchmanager': 'Zepp (Amazfit)',
};

/** "com.sec.android.app.shealth" -> "Samsung Health"; unknown names are shown as they are. */
export function stepSourceName(packageName: string): string {
  return KNOWN_SOURCES[packageName] ?? packageName;
}
