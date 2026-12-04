/**
 * Medical records (Milestone 4). Kept on this phone only.
 *
 * Rules
 * - Saved in AsyncStorage under the signed-in user's id, so two accounts on
 *   one phone never see each other's records. Nothing is uploaded; it is not
 *   backed up and does not move to a new phone.
 * - These are the user's own notes. The app does not check them, give advice
 *   or look for interactions.
 * - One stored object per user, with a list per kind of record, so later
 *   kinds (vaccinations, prescriptions) are added beside the existing ones.
 *
 * Only used while FEATURES.medicalRecords is on.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from '@/lib/supabase';
import { SignedOutError } from '@/services/healthProfileService';

export const RECORD_LIMITS = { nameMax: 80, detailMax: 80, notesMax: 300, itemsMax: 100 } as const;

/* Types ------------------------------------------------------------------ */

export const HISTORY_KINDS = {
  condition: { label: 'Condition', plural: 'Conditions', example: 'e.g. Type 2 diabetes, asthma' },
  surgery: { label: 'Operation or hospital stay', plural: 'Operations and hospital stays', example: 'e.g. Appendix removed' },
  family: { label: 'Family history', plural: 'Family history', example: 'e.g. Heart disease' },
} as const;
export type HistoryKind = keyof typeof HISTORY_KINDS;
export const HISTORY_KIND_ORDER: HistoryKind[] = ['condition', 'surgery', 'family'];

export type HistoryItem = {
  id: string;
  kind: HistoryKind;
  name: string;
  /** Year it started or happened, if the user knows it. */
  year: number | null;
  /** Conditions only: still ongoing, or in the past. */
  ongoing: boolean;
  /** Family history only: who, e.g. "Father". */
  relation: string;
  notes: string;
  updatedAt: string;
};

export const ALLERGY_KINDS = { medicine: 'Medicine', food: 'Food', other: 'Other' } as const;
export type AllergyKind = keyof typeof ALLERGY_KINDS;

export const SEVERITIES = { mild: 'Mild', moderate: 'Moderate', severe: 'Severe', unknown: 'Not sure' } as const;
export type Severity = keyof typeof SEVERITIES;
export const SEVERITY_ORDER: Severity[] = ['severe', 'moderate', 'mild', 'unknown'];

export type Allergy = {
  id: string;
  kind: AllergyKind;
  /** What the user is allergic to, e.g. "Penicillin". */
  name: string;
  /** What happens, e.g. "Rash". */
  reaction: string;
  severity: Severity;
  notes: string;
  updatedAt: string;
};

export type MedicalRecords = {
  history: HistoryItem[];
  allergies: Allergy[];
  /** The user said they have no known allergies. Cleared when one is added. */
  noKnownAllergies: boolean;
};

export type HistoryInput = Omit<HistoryItem, 'id' | 'updatedAt'>;
export type AllergyInput = Omit<Allergy, 'id' | 'updatedAt'>;

/* Storage ---------------------------------------------------------------- */

const storageKey = (userId: string) => `medrecords.v1.${userId}`;
const EMPTY: MedicalRecords = { history: [], allergies: [], noKnownAllergies: false };

async function requireUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new SignedOutError();
  return id;
}

const str = (x: unknown) => (typeof x === 'string' ? x : '');

function asHistory(x: unknown): HistoryItem | null {
  if (!x || typeof x !== 'object') return null;
  const r = x as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.name !== 'string' || !(String(r.kind) in HISTORY_KINDS)) return null;
  return {
    id: r.id,
    kind: r.kind as HistoryKind,
    name: r.name,
    year: typeof r.year === 'number' && Number.isInteger(r.year) ? r.year : null,
    ongoing: r.ongoing === true,
    relation: str(r.relation),
    notes: str(r.notes),
    updatedAt: str(r.updatedAt),
  };
}

function asAllergy(x: unknown): Allergy | null {
  if (!x || typeof x !== 'object') return null;
  const r = x as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.name !== 'string' || !(String(r.kind) in ALLERGY_KINDS)) return null;
  return {
    id: r.id,
    kind: r.kind as AllergyKind,
    name: r.name,
    reaction: str(r.reaction),
    severity: String(r.severity) in SEVERITIES ? (r.severity as Severity) : 'unknown',
    notes: str(r.notes),
    updatedAt: str(r.updatedAt),
  };
}

const notNull = <T>(x: T | null): x is T => x !== null;

async function read(userId: string): Promise<MedicalRecords> {
  const raw = await AsyncStorage.getItem(storageKey(userId));
  if (!raw) return { ...EMPTY };
  try {
    const p = JSON.parse(raw) as Record<string, unknown>;
    return {
      history: Array.isArray(p.history) ? p.history.map(asHistory).filter(notNull) : [],
      allergies: Array.isArray(p.allergies) ? p.allergies.map(asAllergy).filter(notNull) : [],
      noKnownAllergies: p.noKnownAllergies === true,
    };
  } catch {
    return { ...EMPTY };
  }
}

async function write(userId: string, records: MedicalRecords): Promise<MedicalRecords> {
  // Keep unknown future keys from newer app versions.
  const raw = await AsyncStorage.getItem(storageKey(userId));
  let extra: Record<string, unknown> = {};
  try {
    extra = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    extra = {};
  }
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify({ ...extra, ...records }));
  return records;
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export async function getMyRecords(): Promise<MedicalRecords> {
  return read(await requireUserId());
}

/* Validation ------------------------------------------------------------- */

export function validateHistory(input: HistoryInput, thisYear: number = new Date().getFullYear()): string | null {
  const name = input.name.trim();
  if (!name) return 'Enter a name.';
  if (name.length > RECORD_LIMITS.nameMax) return `Keep the name under ${RECORD_LIMITS.nameMax} characters.`;
  if (input.year !== null && (!Number.isInteger(input.year) || input.year < 1900 || input.year > thisYear)) {
    return `Enter a year between 1900 and ${thisYear}, or leave it blank.`;
  }
  if (input.relation.trim().length > RECORD_LIMITS.detailMax) return `Keep it under ${RECORD_LIMITS.detailMax} characters.`;
  if (input.notes.trim().length > RECORD_LIMITS.notesMax) return `Keep notes under ${RECORD_LIMITS.notesMax} characters.`;
  return null;
}

export function validateAllergy(input: AllergyInput): string | null {
  const name = input.name.trim();
  if (!name) return 'Enter what you are allergic to.';
  if (name.length > RECORD_LIMITS.nameMax) return `Keep the name under ${RECORD_LIMITS.nameMax} characters.`;
  if (input.reaction.trim().length > RECORD_LIMITS.detailMax) return `Keep the reaction under ${RECORD_LIMITS.detailMax} characters.`;
  if (input.notes.trim().length > RECORD_LIMITS.notesMax) return `Keep notes under ${RECORD_LIMITS.notesMax} characters.`;
  return null;
}

/* Changes ---------------------------------------------------------------- */

const cleanHistory = (input: HistoryInput): HistoryInput => ({
  kind: input.kind,
  name: input.name.trim(),
  year: input.year,
  ongoing: input.kind === 'condition' ? input.ongoing : false,
  relation: input.kind === 'family' ? input.relation.trim() : '',
  notes: input.notes.trim(),
});

const cleanAllergy = (input: AllergyInput): AllergyInput => ({
  kind: input.kind,
  name: input.name.trim(),
  reaction: input.reaction.trim(),
  severity: input.severity,
  notes: input.notes.trim(),
});

/** Adds a history item, or changes the one with `id`. */
export async function saveHistory(input: HistoryInput, id?: string): Promise<MedicalRecords> {
  const problem = validateHistory(input);
  if (problem) throw new RecordInputError(problem);
  const userId = await requireUserId();
  const r = await read(userId);
  const item: HistoryItem = { ...cleanHistory(input), id: id ?? newId(), updatedAt: new Date().toISOString() };
  if (id) {
    if (!r.history.some((h) => h.id === id)) throw new RecordInputError('That record was deleted.');
    return write(userId, { ...r, history: r.history.map((h) => (h.id === id ? item : h)) });
  }
  if (r.history.length >= RECORD_LIMITS.itemsMax) throw new RecordInputError(`You can keep up to ${RECORD_LIMITS.itemsMax} history records.`);
  return write(userId, { ...r, history: [...r.history, item] });
}

/** Adds an allergy, or changes the one with `id`. Adding one clears "no known allergies". */
export async function saveAllergy(input: AllergyInput, id?: string): Promise<MedicalRecords> {
  const problem = validateAllergy(input);
  if (problem) throw new RecordInputError(problem);
  const userId = await requireUserId();
  const r = await read(userId);
  const item: Allergy = { ...cleanAllergy(input), id: id ?? newId(), updatedAt: new Date().toISOString() };
  if (id) {
    if (!r.allergies.some((a) => a.id === id)) throw new RecordInputError('That record was deleted.');
    return write(userId, { ...r, allergies: r.allergies.map((a) => (a.id === id ? item : a)) });
  }
  if (r.allergies.length >= RECORD_LIMITS.itemsMax) throw new RecordInputError(`You can keep up to ${RECORD_LIMITS.itemsMax} allergies.`);
  return write(userId, { ...r, allergies: [...r.allergies, item], noKnownAllergies: false });
}

export async function deleteHistory(id: string): Promise<MedicalRecords> {
  const userId = await requireUserId();
  const r = await read(userId);
  return write(userId, { ...r, history: r.history.filter((h) => h.id !== id) });
}

export async function deleteAllergy(id: string): Promise<MedicalRecords> {
  const userId = await requireUserId();
  const r = await read(userId);
  return write(userId, { ...r, allergies: r.allergies.filter((a) => a.id !== id) });
}

/** Only allowed while no allergies are listed. */
export async function setNoKnownAllergies(value: boolean): Promise<MedicalRecords> {
  const userId = await requireUserId();
  const r = await read(userId);
  if (value && r.allergies.length > 0) throw new RecordInputError('Delete the allergies listed first.');
  return write(userId, { ...r, noKnownAllergies: value });
}

/** Removes all of this user's medical records from the phone. */
export async function deleteAllMyRecords(): Promise<void> {
  const userId = await requireUserId();
  await AsyncStorage.removeItem(storageKey(userId));
}

/* Display helpers -------------------------------------------------------- */

/** Allergies with the most severe first, then by name. */
export const sortAllergies = (list: Allergy[]) =>
  [...list].sort(
    (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) || a.name.localeCompare(b.name),
  );

/** Ongoing conditions first, then newest year first, then by name. */
export const sortHistory = (list: HistoryItem[]) =>
  [...list].sort(
    (a, b) =>
      Number(b.ongoing) - Number(a.ongoing) || (b.year ?? 0) - (a.year ?? 0) || a.name.localeCompare(b.name),
  );

export class RecordInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecordInputError';
  }
}

/** Short message for the user. */
export function recordErrorMessage(error: unknown): string {
  if (error instanceof SignedOutError) return 'Please sign in to use your medical records.';
  if (error instanceof RecordInputError) return error.message;
  return 'Something went wrong saving on this phone. Please try again.';
}
