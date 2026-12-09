/**
 * App lock for private health screens (Milestone 4: secure access controls).
 *
 * - When the signed-in user turns it on, Medical records, Medical documents
 *   and the Mood & journal screen ask for the phone's own fingerprint, face
 *   or screen lock (PIN, pattern or password) before showing anything.
 * - The app never sees or stores a PIN or fingerprint: Android/iOS check it
 *   (expo-local-authentication) and only report success or failure.
 * - Once unlocked, those screens stay open until the app goes to the
 *   background or UNLOCK_MINUTES pass, whichever is first.
 * - The setting is saved on this phone per user (AsyncStorage).
 * - It needs the native module in the app binary; on builds without it the
 *   lock can't be turned on and nothing is locked.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

import { getStrings } from '@/lib/i18n';
import { currentUserId } from '@/lib/medicineReminders';

type LocalAuth = typeof import('expo-local-authentication');

const UNLOCK_MINUTES = 5;
const storageKey = (userId: string) => `applock.v1.${userId}`;

let cached: LocalAuth | null | undefined;

/** expo-local-authentication, or null when this app build doesn't include it. */
function loadLocalAuth(): LocalAuth | null {
  if (cached !== undefined) return cached;
  cached = null;
  if (Platform.OS === 'web') return cached;
  try {
    if (requireOptionalNativeModule('ExpoLocalAuthentication')) {
      // Required lazily so the package is never evaluated without its native module.
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy load: the native module may be missing
      cached = require('expo-local-authentication') as LocalAuth;
    }
  } catch (e) {
    console.log('App lock unavailable:', e);
    cached = null;
  }
  return cached;
}

export const appLockAvailable = () => loadLocalAuth() !== null;

/* Unlocked state (memory only) ------------------------------------------ */

let unlockedUntil = 0;
let unlockedFor: string | null = null;

/*
 * Some actions open another screen on purpose: the camera, the photo picker
 * and the phone's own PIN screen during unlock. Android counts that as the
 * app going to the background, so while one of them is open the lock must
 * not react. `awayFor` marks such a trip; it ends when the app is back.
 */
let expectedAwayUntil = 0;
let awayDepth = 0;

/** True while the app is away for one of our own prompts or pickers. */
export const isExpectedAway = () => awayDepth > 0 || Date.now() < expectedAwayUntil;

/** Runs `action` (which opens a system screen) without triggering the lock. */
export async function awayFor<T>(action: () => Promise<T>): Promise<T> {
  awayDepth += 1;
  try {
    return await action();
  } finally {
    awayDepth -= 1;
    // The 'active' event can arrive just after the result; give it a moment.
    expectedAwayUntil = Date.now() + 2000;
  }
}

AppState.addEventListener('change', (state) => {
  // Lock again whenever the app leaves the screen. ('inactive' is iOS's
  // brief state for the app switcher and system prompts, including the
  // Face ID prompt itself, so it doesn't count.)
  if (state === 'background' && !isExpectedAway()) unlockedUntil = 0;
});

const isUnlocked = (userId: string) => unlockedFor === userId && Date.now() < unlockedUntil;

/** Forget any unlock, e.g. on sign-out. */
export function relock() {
  unlockedUntil = 0;
  unlockedFor = null;
}

/* Setting ---------------------------------------------------------------- */

export async function isAppLockOn(): Promise<boolean> {
  const userId = await currentUserId();
  if (!userId || !appLockAvailable()) return false;
  return (await AsyncStorage.getItem(storageKey(userId))) === 'on';
}

/** Whether this phone has a fingerprint, face or screen lock set up. */
export async function phoneHasScreenLock(): Promise<boolean> {
  const LA = loadLocalAuth();
  if (!LA) return false;
  return (await LA.getEnrolledLevelAsync()) !== LA.SecurityLevel.NONE;
}

export type LockResult = 'ok' | 'cancelled' | 'no-screen-lock' | 'unavailable' | 'failed';

async function authenticate(promptMessage: string): Promise<LockResult> {
  const LA = loadLocalAuth();
  if (!LA) return 'unavailable';
  if (!(await phoneHasScreenLock())) return 'no-screen-lock';
  // The PIN/pattern fallback opens a separate system screen.
  const r = await awayFor(() => LA.authenticateAsync({ promptMessage, cancelLabel: 'Cancel', disableDeviceFallback: false }));
  if (r.success) return 'ok';
  return r.error === 'user_cancel' || r.error === 'system_cancel' || r.error === 'app_cancel' ? 'cancelled' : 'failed';
}

/** Turns the lock on or off. Both ask the phone to confirm it's the owner first. */
export async function setAppLock(on: boolean): Promise<LockResult> {
  const userId = await currentUserId();
  if (!userId) return 'failed';
  const result = await authenticate(on ? 'Confirm to turn on the lock' : 'Confirm to turn off the lock');
  if (result !== 'ok') return result;
  if (on) await AsyncStorage.setItem(storageKey(userId), 'on');
  else await AsyncStorage.removeItem(storageKey(userId));
  unlockedFor = userId;
  unlockedUntil = Date.now() + UNLOCK_MINUTES * 60000;
  return 'ok';
}

/** True when the screen may show its content now (lock off, or unlocked recently). */
export async function canShowLockedContent(): Promise<boolean> {
  const userId = await currentUserId();
  if (!userId) return true; // The screen shows its own signed-out state.
  if (!(await isAppLockOn())) return true;
  return isUnlocked(userId);
}

/** Asks for the fingerprint, face or screen lock and unlocks on success. */
export async function unlock(): Promise<LockResult> {
  const userId = await currentUserId();
  if (!userId) return 'failed';
  let result = await authenticate('Unlock your health records');
  // The phone's own screen lock was removed after the lock was turned on.
  // Removing it already needed the phone's PIN, so don't shut the owner out.
  if (result === 'no-screen-lock') result = 'ok';
  if (result === 'ok') {
    unlockedFor = userId;
    unlockedUntil = Date.now() + UNLOCK_MINUTES * 60000;
  }
  return result;
}

export const lockMessage = (r: LockResult): string | null => {
  switch (r) {
    case 'no-screen-lock':
      return getStrings().lock.noScreenLock;
    case 'unavailable':
      return getStrings().lock.unavailable;
    case 'failed':
      return getStrings().lock.failed;
    default:
      return null;
  }
};
