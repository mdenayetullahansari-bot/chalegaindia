/**
 * Delete my account (Milestone 8).
 *
 * The server does the deleting (public.delete_my_account in
 * 20261205090000_account_deletion.sql): it refuses while an order, delivery
 * or unpaid earning is open, clears the person's details from kept money
 * records, then deletes the account and everything that is only theirs.
 *
 * After it succeeds, this also wipes what the app keeps on this phone for
 * the account (sleep, journal, medical records and documents, medicines,
 * fitness, app lock), stops their reminders and signs out.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { localUserId } from '@/lib/localUser';
import { cancelAllReminders } from '@/lib/reminders';
import { getStrings } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { deleteAllMyDocuments } from '@/services/medicalDocumentsService';

export type DeleteAccountResult = { ok: true } | { ok: false; message: string };

/** Asks the server to delete the signed-in account. */
export async function deleteMyAccount(): Promise<DeleteAccountResult> {
  const { data, error } = await supabase.rpc('delete_my_account');
  if (error) throw error;
  const result = data as { ok?: boolean; message?: string } | null;
  if (result?.ok) return { ok: true };
  return { ok: false, message: result?.message || getStrings().deleteAccount.failedRetry };
}

/**
 * Removes this account's phone-only data. Every per-account key ends in
 * ".<userId>" (for example "sleep.v1.<userId>"), so any key added later is
 * covered too. Runs while the saved session still says who the user is.
 */
export async function wipeThisPhoneForAccount(): Promise<void> {
  const userId = await localUserId();
  await cancelAllReminders().catch(() => undefined);
  if (!userId) return;
  // Photos of documents live in files, not in AsyncStorage.
  await deleteAllMyDocuments().catch(() => undefined);
  const keys = await AsyncStorage.getAllKeys();
  const mine = keys.filter((k) => k.endsWith(`.${userId}`));
  if (mine.length > 0) await AsyncStorage.multiRemove(mine);
}
