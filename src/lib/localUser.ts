/**
 * The signed-in user's id for features kept on this phone (sleep log,
 * journal, medical records and documents, reminders, app lock).
 *
 * `supabase.auth.getSession()` returns no session when the access token has
 * expired and refreshing it fails, e.g. offline or on a stalled connection,
 * even though the user is still signed in. Phone-only data must keep working
 * then, so fall back to the session saved on the phone. Signing out removes
 * that saved session, so a signed-out user still gets null.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { SESSION_STORAGE_KEY, supabase } from '@/lib/supabase';

export async function localUserId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    if (data.session?.user.id) return data.session.user.id;
  } catch (e) {
    console.log('Session check failed, using the saved session:', e);
  }
  if (Platform.OS === 'web') return null;
  try {
    const raw = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { user?: { id?: unknown } } | null;
    const id = saved?.user?.id;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}
