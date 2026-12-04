/**
 * Sign-in / sign-out handling for every local reminder type. Reminders
 * belong to one person, so sign-out stops them all and sign-in schedules the
 * signed-in user's saved ones again.
 */
import { cancelAllCareReminders, restoreCareReminders } from '@/lib/healthReminders';
import { cancelAllMedicineReminders, restoreMedicineReminders } from '@/lib/medicineReminders';

export async function cancelAllReminders(): Promise<void> {
  await Promise.all([cancelAllMedicineReminders(), cancelAllCareReminders()]);
}

export async function restoreAllReminders(): Promise<void> {
  await Promise.all([restoreMedicineReminders(), restoreCareReminders()]);
}
