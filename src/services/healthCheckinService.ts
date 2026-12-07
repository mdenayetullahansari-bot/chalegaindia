import { Alert, Platform } from 'react-native';

import { getStrings } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

/**
 * Daily Health Check-in deletion.
 *
 * Needs supabase/migrations/20261202130000_health_checkin_owner_delete.sql
 * (DELETE grant + "Users can delete own health checkins" policy). The
 * database only lets a user delete their own rows.
 */

/** Thrown when the delete ran but no row was removed. */
export class HealthCheckinNotDeletedError extends Error {
  constructor() {
    super(
      'This check-in could not be deleted. It may already be gone, or deleting is not switched on yet.',
    );
    this.name = 'HealthCheckinNotDeletedError';
  }
}

/**
 * Delete the signed-in user's check-in for one date (YYYY-MM-DD).
 *
 * Row Level Security does not raise an error when it blocks a delete; it
 * just removes nothing. So the deleted row is read back, and an error is
 * thrown when none came back.
 */
export async function deleteMyHealthCheckin(checkinDate: string): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checkinDate)) {
    throw new Error('Invalid check-in date.');
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) throw userError;
  if (!user) throw new Error('Please sign in to delete a check-in.');

  const { data, error } = await supabase
    .from('daily_health_checkins')
    .delete()
    .eq('user_id', user.id)
    .eq('checkin_date', checkinDate)
    .select('checkin_date');

  if (error) throw error;
  if (!data || data.length === 0) throw new HealthCheckinNotDeletedError();
}

/**
 * Whether the signed-in user already received the Daily Health Check-in
 * reward for this date (YYYY-MM-DD). Read-only: uses the same
 * get_my_points_transactions RPC as Points activity and Missions.
 *
 * award_health_checkin_reward records transaction_type 'health_checkin'
 * with transaction_key 'health_checkin:<user id>:<date>', once per day.
 * This only decides what the screen says; the reward rules stay in the
 * database.
 */
export async function hasHealthCheckinReward(checkinDate: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('get_my_points_transactions');
  if (error) throw error;

  return ((data ?? []) as { transaction_type: string | null; transaction_key: string | null }[]).some(
    (t) =>
      t.transaction_type === 'health_checkin' &&
      typeof t.transaction_key === 'string' &&
      t.transaction_key.startsWith('health_checkin:') &&
      t.transaction_key.endsWith(`:${checkinDate}`),
  );
}

/** Message shown when a delete fails, for either screen. */
export function healthCheckinDeleteErrorMessage(error: unknown): string {
  const w = getStrings().checkin;
  if (error instanceof HealthCheckinNotDeletedError) return w.notDeletedBody;
  return w.deleteErrorBody;
}

/** Show a delete error on web and native. */
export function showHealthCheckinDeleteError(error: unknown): void {
  const message = healthCheckinDeleteErrorMessage(error);
  const title = getStrings().checkin.notDeletedTitle;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}

/**
 * Ask the user to confirm deleting a check-in. Calls onConfirm only on
 * "Delete". The text says that points already earned stay.
 */
export function confirmDeleteHealthCheckin(options: {
  isToday: boolean;
  dayLabel: string;
  onConfirm: () => void;
}): void {
  const { isToday, dayLabel, onConfirm } = options;
  const w = getStrings().checkin;

  const message = isToday ? w.deleteTodayBody : w.deleteDayBody(dayLabel);

  const title = isToday ? w.deleteTodayTitle : w.deleteDayTitle(dayLabel);

  // Alert buttons do nothing on web, so use the browser's own dialog there.
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }

  Alert.alert(
    title,
    message,
    [
      { text: w.cancel, style: 'cancel' },
      { text: w.delete, style: 'destructive', onPress: onConfirm },
    ],
    { cancelable: true },
  );
}
