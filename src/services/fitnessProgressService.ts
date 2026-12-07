/**
 * Fitness programme progress (Milestone 7). Kept on this phone only.
 *
 * Saved in AsyncStorage under the signed-in user's id, so two accounts on one
 * phone never see each other's progress. Nothing is uploaded; it is not
 * backed up and does not move to a new phone. The rules are in
 * src/lib/fitness/progress.ts.
 *
 * Only used while FEATURES.fitnessProgrammes is on.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { programmeByKey, type Programme, type ProgrammeKey } from '@/lib/fitness/programmes';
import {
  completeSession,
  parseState,
  startProgramme,
  stopProgramme,
  type FitnessState,
} from '@/lib/fitness/progress';
import { getStrings } from '@/lib/i18n';
import { localUserId } from '@/lib/localUser';
import { SignedOutError } from '@/services/healthProfileService';
import { kolkataDate } from '@/services/sleepLogService';

const storageKey = (userId: string) => `fitness.v1.${userId}`;
const isKey = (k: string) => !!programmeByKey(k);

async function requireUserId(): Promise<string> {
  // Works offline too: see localUser.ts.
  const id = await localUserId();
  if (!id) throw new SignedOutError();
  return id;
}

async function read(userId: string): Promise<FitnessState> {
  const raw = await AsyncStorage.getItem(storageKey(userId));
  if (!raw) return parseState(null, isKey);
  try {
    return parseState(JSON.parse(raw), isKey);
  } catch {
    return parseState(null, isKey);
  }
}

const write = (userId: string, state: FitnessState) =>
  AsyncStorage.setItem(storageKey(userId), JSON.stringify(state));

export const todayKolkata = () => kolkataDate();

export async function loadFitness(): Promise<FitnessState> {
  return read(await requireUserId());
}

export async function startFitnessProgramme(key: ProgrammeKey): Promise<FitnessState> {
  const userId = await requireUserId();
  const next = startProgramme(await read(userId), key, todayKolkata());
  await write(userId, next);
  return next;
}

export async function stopFitnessProgramme(): Promise<FitnessState> {
  const userId = await requireUserId();
  const next = stopProgramme(await read(userId));
  await write(userId, next);
  return next;
}

/** Marks the session done today. Throws with a message to show if it can't. */
export async function completeFitnessSession(
  programme: Programme,
  sessionId: string,
): Promise<{ state: FitnessState; finishedProgramme: boolean }> {
  const userId = await requireUserId();
  const r = completeSession(await read(userId), programme, sessionId, todayKolkata());
  if (!r.ok) throw new Error(getStrings().fitness.reasons[r.code] ?? r.reason);
  await write(userId, r.state);
  return { state: r.state, finishedProgramme: r.finishedProgramme };
}
