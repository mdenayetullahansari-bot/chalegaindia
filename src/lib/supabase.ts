import 'react-native-url-polyfill/auto';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  'https://duneqpybtgnzjjbgmbhm.supabase.co';

const SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable_eLE135t8JnUSVm3trvw9Pw_ouTREKZM';

/** Where supabase-js saves the session on the phone (its default key, set explicitly). */
export const SESSION_STORAGE_KEY = 'sb-duneqpybtgnzjjbgmbhm-auth-token';

const storage =
  Platform.OS === 'web'
    ? undefined
    : AsyncStorage;

/*
 * React Native's fetch never times out on its own. Supabase runs session work
 * one step at a time behind a lock, so a single stalled request (for example a
 * sign-out or token refresh on a flaky connection) would block every later
 * request until the app restarts. Give every request a time limit so a stalled
 * one fails and frees the lock instead.
 *
 * Aborting only cancels the one request. On Android, a connection left dead
 * by a mobile-network switch would stay pooled and stall the next requests
 * too; modules/network-recovery drops such connections natively. Requests are
 * never retried here: orders and payments must stay single-shot.
 */
const REQUEST_TIMEOUT_MS = 30000;

const fetchWithTimeout: typeof fetch = (input, init) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  // Respect a caller's own cancel signal too.
  const outer = init?.signal;
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener('abort', () => controller.abort());
  }

  return fetch(input, { ...init, signal: controller.signal }).finally(() =>
    clearTimeout(timer),
  );
};

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      storage,
      storageKey: SESSION_STORAGE_KEY,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
    global: {
      fetch: fetchWithTimeout,
    },
  }
);

/*
 * On phones, only refresh the session while the app is in the foreground.
 * Supabase recommends this for React Native: background timers are paused
 * by the OS, and a refresh that fails while the app is backgrounded (or the
 * network/server is down) can otherwise leave later requests waiting.
 */
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}