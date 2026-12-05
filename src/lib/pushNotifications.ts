/**
 * Order update notifications (push), launch item 1.
 *
 * - The phone's Expo push token is saved to the server with
 *   register_push_token (supabase/migrations/20261206100000_push_tokens.sql)
 *   once the person has allowed notifications, and removed on sign-out.
 * - The server sends order status updates to it (step B).
 * - Tapping a notification opens the screen in its `url` data.
 *
 * Android push needs Firebase (google-services.json in the build). Without
 * it, or in an app build without expo-notifications, every function here
 * quietly does nothing.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { loadNotifications, type NotificationsModule } from '@/lib/medicineReminders';
import { supabase } from '@/lib/supabase';

const TOKEN_KEY = 'push.token.v1';
const ORDERS_CHANNEL = 'orders';

export type PushPermission = 'granted' | 'undetermined' | 'denied' | 'unavailable';

async function ensureOrdersChannel(N: NotificationsModule) {
  if (Platform.OS !== 'android') return;
  await N.setNotificationChannelAsync(ORDERS_CHANNEL, {
    name: 'Order updates',
    description: 'When your order is being prepared, on its way, delivered or cancelled.',
    importance: N.AndroidImportance.HIGH,
  });
}

export async function getPushPermission(): Promise<PushPermission> {
  const N = loadNotifications();
  if (!N) return 'unavailable';
  const p = await N.getPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

async function saveToken(N: NotificationsModule): Promise<boolean> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!projectId) return false;

  let token: string;
  try {
    token = (await N.getExpoPushTokenAsync({ projectId })).data;
  } catch (e) {
    // Most often: this build has no Firebase setup yet.
    console.log('Push token unavailable:', e);
    return false;
  }

  const { error } = await supabase.rpc('register_push_token', {
    p_token: token,
    p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
  });
  if (error) {
    console.log('Could not save push token:', error.message);
    return false;
  }
  await AsyncStorage.setItem(TOKEN_KEY, token);
  return true;
}

/**
 * Saves this phone's token if notifications are already allowed. Never asks.
 * Safe to call on every app start and sign-in.
 */
export async function registerPushIfAllowed(): Promise<void> {
  try {
    const N = loadNotifications();
    if (!N) return;
    const p = await N.getPermissionsAsync();
    if (!p.granted) return;
    await ensureOrdersChannel(N);
    await saveToken(N);
  } catch (e) {
    console.log('Push registration skipped:', e);
  }
}

/** Asks for permission (from a screen the person tapped), then saves the token. */
export async function enableOrderUpdates(): Promise<PushPermission> {
  const N = loadNotifications();
  if (!N) return 'unavailable';
  await ensureOrdersChannel(N);
  const p = await N.requestPermissionsAsync();
  if (!p.granted) return p.canAskAgain ? 'undetermined' : 'denied';
  await saveToken(N);
  return 'granted';
}

/** Removes this phone's token from the account. Call before signing out. */
export async function unregisterPush(): Promise<void> {
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (!token) return;
    await AsyncStorage.removeItem(TOKEN_KEY);
    await supabase.rpc('unregister_push_token', { p_token: token });
  } catch (e) {
    console.log('Push token removal skipped:', e);
  }
}

/** Only links inside the app are opened from a notification. */
function safeUrl(value: unknown): string | null {
  return typeof value === 'string' && /^\/[A-Za-z0-9/_?=&%-]*$/.test(value) ? value : null;
}

/**
 * Opens the screen a tapped notification points to, including the tap that
 * launched the app. Returns a function that stops listening.
 */
export function listenForNotificationTaps(open: (url: string) => void): () => void {
  const N = loadNotifications();
  if (!N) return () => {};

  N.getLastNotificationResponseAsync()
    .then((response) => {
      const url = safeUrl(response?.notification.request.content.data?.url);
      if (url) open(url);
    })
    .catch(() => {});

  const sub = N.addNotificationResponseReceivedListener((response) => {
    const url = safeUrl(response.notification.request.content.data?.url);
    if (url) open(url);
  });
  return () => sub.remove();
}
