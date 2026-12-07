/**
 * Medical records (Milestone 4). Kept on this phone only.
 *
 * Rules
 * - Saved in AsyncStorage under the signed-in user's id, so two accounts on
 *   one phone never see each other's records. Nothing is uploaded; it is not
 *   backed up and does not move to a new phone.
 * - These are the user's own notes. The app does not check them, give advice
 *   or look for interactions.
 * - One stored object per user, with a list per kind of record: medical
 *   history, allergies, vaccinations and prescriptions.
 * - Dates are entered as DD/MM/YYYY and stored as YYYY-MM-DD (calendar dates,
 *   no time zone).
 *
 * Only used while FEATURES.medicalRecords is on.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { Strings, getStrings } from '@/lib/i18n';
import { localUserId } from '@/lib/localUser';
import { supabase } from '@/lib/supabase';
import { SignedOutError } from '@/services/healthProfileService';

export const RECORD_LIMITS = { nameMax: 80, detailMax: 80, notesMax: 300, medicinesMax: 1000, itemsMax: 100 } as const;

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

/** Names offered as shortcuts when adding a vaccination. Any name can be typed. */
export const COMMON_VACCINES = [
  'COVID-19',
  'Tetanus (Td/Tdap)',
  'Hepatitis B',
  'Influenza (flu)',
  'Typhoid',
  'HPV',
  'Pneumococcal',
  'Rabies',
] as const;

export type Vaccination = {
  id: string;
  name: string;
  /** e.g. "Dose 2" or "Booster". Optional. */
  dose: string;
  /** Date given, "YYYY-MM-DD", or null if not known. */
  givenOn: string | null;
  /** Where or by whom. Optional. */
  place: string;
  /** Next dose due, "YYYY-MM-DD", if any. */
  nextDue: string | null;
  notes: string;
  updatedAt: string;
};

export type Prescription = {
  id: string;
  /** Date on the prescription, "YYYY-MM-DD". */
  date: string;
  doctor: string;
  /** What it was for, e.g. "Chest infection". Optional. */
  reason: string;
  /** Medicines as written on the prescription, one per line. */
  medicines: string;
  notes: string;
  updatedAt: string;
};

export type MedicalRecords = {
  history: HistoryItem[];
  allergies: Allergy[];
  /** The user said they have no known allergies. Cleared when one is added. */
  noKnownAllergies: boolean;
  vaccinations: Vaccination[];
  prescriptions: Prescription[];
};

export type HistoryInput = Omit<HistoryItem, 'id' | 'updatedAt'>;
export type AllergyInput = Omit<Allergy, 'id' | 'updatedAt'>;
export type VaccinationInput = Omit<Vaccination, 'id' | 'updatedAt'>;
export type PrescriptionInput = Omit<Prescription, 'id' | 'updatedAt'>;

export const emptyRecords = (): MedicalRecords => ({
  history: [],
  allergies: [],
  noKnownAllergies: false,
  vaccinations: [],
  prescriptions: [],
});

/* Dates ------------------------------------------------------------------ */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const isRealDate = (iso: string) => {
  if (!ISO_DATE.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

/** "5/3/2024" or "05/03/2024" (day first) -> "2024-03-05"; "" -> null; anything else -> undefined. */
export function parseDmy(input: string): string | null | undefined {
  const t = input.trim();
  if (!t) return null;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (!m) return undefined;
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return isRealDate(iso) ? iso : undefined;
}

/** "2024-03-05" -> "05/03/2024", for editing. */
export const toDmy = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '');

/** "2024-03-05" -> "5 Mar 2024". Pass `months` (t.dates.monthsShort) for the app language. */
export function formatDate(iso: string, months?: readonly string[]): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (months) return `${d} ${months[m - 1]} ${y}`;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Today's date in Kolkata, "YYYY-MM-DD". */
export const todayIso = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/* Storage ---------------------------------------------------------------- */

const storageKey = (userId: string) => `medrecords.v1.${userId}`;

async function requireUserId(): Promise<string> {
  // Works offline too: see localUser.ts.
  const id = await localUserId();
  if (!id) throw new SignedOutError();
  return id;
}

const str = (x: unknown) => (typeof x === 'string' ? x : '');
const dateOrNull = (x: unknown) => (typeof x === 'string' && isRealDate(x) ? x : null);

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

function asVaccination(x: unknown): Vaccination | null {
  if (!x || typeof x !== 'object') return null;
  const r = x as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.name !== 'string') return null;
  return {
    id: r.id,
    name: r.name,
    dose: str(r.dose),
    givenOn: dateOrNull(r.givenOn),
    place: str(r.place),
    nextDue: dateOrNull(r.nextDue),
    notes: str(r.notes),
    updatedAt: str(r.updatedAt),
  };
}

function asPrescription(x: unknown): Prescription | null {
  if (!x || typeof x !== 'object') return null;
  const r = x as Record<string, unknown>;
  const date = dateOrNull(r.date);
  if (typeof r.id !== 'string' || !date) return null;
  return {
    id: r.id,
    date,
    doctor: str(r.doctor),
    reason: str(r.reason),
    medicines: str(r.medicines),
    notes: str(r.notes),
    updatedAt: str(r.updatedAt),
  };
}

const notNull = <T>(x: T | null): x is T => x !== null;
const list = <T>(x: unknown, as: (v: unknown) => T | null): T[] => (Array.isArray(x) ? x.map(as).filter(notNull) : []);

async function read(userId: string): Promise<MedicalRecords> {
  const raw = await AsyncStorage.getItem(storageKey(userId));
  if (!raw) return emptyRecords();
  try {
    const p = JSON.parse(raw) as Record<string, unknown>;
    return {
      history: list(p.history, asHistory),
      allergies: list(p.allergies, asAllergy),
      noKnownAllergies: p.noKnownAllergies === true,
      vaccinations: list(p.vaccinations, asVaccination),
      prescriptions: list(p.prescriptions, asPrescription),
    };
  } catch {
    return emptyRecords();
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

type Field = keyof Strings['records']['fields'];
const tooLong = (value: string, max: number, what: Field) =>
  value.trim().length > max ? getStrings().records.errTooLong(getStrings().records.fields[what], max) : null;

export function validateHistory(input: HistoryInput, thisYear: number = new Date().getFullYear()): string | null {
  const name = input.name.trim();
  if (!name) return getStrings().records.errName;
  if (input.year !== null && (!Number.isInteger(input.year) || input.year < 1900 || input.year > thisYear)) {
    return getStrings().records.errYear(thisYear);
  }
  return (
    tooLong(name, RECORD_LIMITS.nameMax, 'name') ??
    tooLong(input.relation, RECORD_LIMITS.detailMax, 'relation') ??
    tooLong(input.notes, RECORD_LIMITS.notesMax, 'notes')
  );
}

export function validateAllergy(input: AllergyInput): string | null {
  const name = input.name.trim();
  if (!name) return getStrings().records.errAllergyName;
  return (
    tooLong(name, RECORD_LIMITS.nameMax, 'name') ??
    tooLong(input.reaction, RECORD_LIMITS.detailMax, 'reaction') ??
    tooLong(input.notes, RECORD_LIMITS.notesMax, 'notes')
  );
}

export function validateVaccination(input: VaccinationInput, today: string = todayIso()): string | null {
  const name = input.name.trim();
  if (!name) return getStrings().records.errVaccName;
  if (input.givenOn !== null && !isRealDate(input.givenOn)) return getStrings().records.errGivenFormat;
  if (input.givenOn && input.givenOn > today) return getStrings().records.errGivenFuture;
  if (input.givenOn && input.givenOn < '1900-01-01') return getStrings().records.errGivenCheck;
  if (input.nextDue !== null && !isRealDate(input.nextDue)) return getStrings().records.errDueFormat;
  if (input.nextDue && input.givenOn && input.nextDue <= input.givenOn) return getStrings().records.errDueAfter;
  return (
    tooLong(name, RECORD_LIMITS.nameMax, 'name') ??
    tooLong(input.dose, RECORD_LIMITS.detailMax, 'dose') ??
    tooLong(input.place, RECORD_LIMITS.detailMax, 'place') ??
    tooLong(input.notes, RECORD_LIMITS.notesMax, 'notes')
  );
}

export function validatePrescription(input: PrescriptionInput, today: string = todayIso()): string | null {
  if (!isRealDate(input.date)) return getStrings().records.errRxFormat;
  if (input.date > today) return getStrings().records.errRxFuture;
  if (input.date < '1900-01-01') return getStrings().records.errRxCheck;
  if (!input.medicines.trim() && !input.reason.trim()) return getStrings().records.errRxEmpty;
  return (
    tooLong(input.doctor, RECORD_LIMITS.detailMax, 'doctor') ??
    tooLong(input.reason, RECORD_LIMITS.detailMax, 'reason') ??
    tooLong(input.medicines, RECORD_LIMITS.medicinesMax, 'medicines') ??
    tooLong(input.notes, RECORD_LIMITS.notesMax, 'notes')
  );
}

/* Changes ---------------------------------------------------------------- */

type ListKey = 'history' | 'allergies' | 'vaccinations' | 'prescriptions';
type ItemOf<K extends ListKey> = MedicalRecords[K][number];


/** Adds `item` to the list, or replaces the one with its id when `editing`. */
async function upsert<K extends ListKey>(
  key: K,
  build: (id: string, updatedAt: string) => ItemOf<K>,
  id: string | undefined,
  extra?: (r: MedicalRecords) => Partial<MedicalRecords>,
): Promise<MedicalRecords> {
  const userId = await requireUserId();
  const r = await read(userId);
  const current = r[key] as ItemOf<K>[];
  const item = build(id ?? newId(), new Date().toISOString());
  let next: ItemOf<K>[];
  if (id) {
    if (!current.some((x) => x.id === id)) throw new RecordInputError(getStrings().records.errDeleted);
    next = current.map((x) => (x.id === id ? item : x));
  } else {
    if (current.length >= RECORD_LIMITS.itemsMax) {
      throw new RecordInputError(getStrings().records.errLimit(RECORD_LIMITS.itemsMax, getStrings().records.lists[key]));
    }
    next = [...current, item];
  }
  return write(userId, { ...r, [key]: next, ...(extra ? extra(r) : {}) });
}

async function remove(key: ListKey, id: string): Promise<MedicalRecords> {
  const userId = await requireUserId();
  const r = await read(userId);
  return write(userId, { ...r, [key]: (r[key] as { id: string }[]).filter((x) => x.id !== id) });
}

/** Adds a history item, or changes the one with `id`. */
export async function saveHistory(input: HistoryInput, id?: string): Promise<MedicalRecords> {
  const problem = validateHistory(input);
  if (problem) throw new RecordInputError(problem);
  return upsert('history', (newIdValue, updatedAt) => ({
    id: newIdValue,
    updatedAt,
    kind: input.kind,
    name: input.name.trim(),
    year: input.year,
    ongoing: input.kind === 'condition' ? input.ongoing : false,
    relation: input.kind === 'family' ? input.relation.trim() : '',
    notes: input.notes.trim(),
  }), id);
}

/** Adds an allergy, or changes the one with `id`. Adding one clears "no known allergies". */
export async function saveAllergy(input: AllergyInput, id?: string): Promise<MedicalRecords> {
  const problem = validateAllergy(input);
  if (problem) throw new RecordInputError(problem);
  return upsert(
    'allergies',
    (newIdValue, updatedAt) => ({
      id: newIdValue,
      updatedAt,
      kind: input.kind,
      name: input.name.trim(),
      reaction: input.reaction.trim(),
      severity: input.severity,
      notes: input.notes.trim(),
    }),
    id,
    () => ({ noKnownAllergies: false }),
  );
}

export async function saveVaccination(input: VaccinationInput, id?: string): Promise<MedicalRecords> {
  const problem = validateVaccination(input);
  if (problem) throw new RecordInputError(problem);
  return upsert('vaccinations', (newIdValue, updatedAt) => ({
    id: newIdValue,
    updatedAt,
    name: input.name.trim(),
    dose: input.dose.trim(),
    givenOn: input.givenOn,
    place: input.place.trim(),
    nextDue: input.nextDue,
    notes: input.notes.trim(),
  }), id);
}

export async function savePrescription(input: PrescriptionInput, id?: string): Promise<MedicalRecords> {
  const problem = validatePrescription(input);
  if (problem) throw new RecordInputError(problem);
  return upsert('prescriptions', (newIdValue, updatedAt) => ({
    id: newIdValue,
    updatedAt,
    date: input.date,
    doctor: input.doctor.trim(),
    reason: input.reason.trim(),
    medicines: input.medicines
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .join('\n'),
    notes: input.notes.trim(),
  }), id);
}

export const deleteHistory = (id: string) => remove('history', id);
export const deleteAllergy = (id: string) => remove('allergies', id);
export const deleteVaccination = (id: string) => remove('vaccinations', id);
export const deletePrescription = (id: string) => remove('prescriptions', id);

/** Only allowed while no allergies are listed. */
export async function setNoKnownAllergies(value: boolean): Promise<MedicalRecords> {
  const userId = await requireUserId();
  const r = await read(userId);
  if (value && r.allergies.length > 0) throw new RecordInputError(getStrings().records.errAllergiesFirst);
  return write(userId, { ...r, noKnownAllergies: value });
}

/** Removes all of this user's medical records from the phone. */
export async function deleteAllMyRecords(): Promise<void> {
  const userId = await requireUserId();
  await AsyncStorage.removeItem(storageKey(userId));
}

/* Display helpers -------------------------------------------------------- */

/** Allergies with the most severe first, then by name. */
export const sortAllergies = (items: Allergy[]) =>
  [...items].sort(
    (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) || a.name.localeCompare(b.name),
  );

/** Ongoing conditions first, then newest year first, then by name. */
export const sortHistory = (items: HistoryItem[]) =>
  [...items].sort(
    (a, b) =>
      Number(b.ongoing) - Number(a.ongoing) || (b.year ?? 0) - (a.year ?? 0) || a.name.localeCompare(b.name),
  );

/** Newest given first; ones without a date last, by name. */
export const sortVaccinations = (items: Vaccination[]) =>
  [...items].sort(
    (a, b) => (b.givenOn ?? '').localeCompare(a.givenOn ?? '') || a.name.localeCompare(b.name),
  );

/** Newest first. */
export const sortPrescriptions = (items: Prescription[]) =>
  [...items].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));

/** Vaccine doses due from today on, soonest first. Overdue ones are separate. */
export function vaccinesDue(items: Vaccination[], today: string = todayIso()) {
  const withDue = items.filter((v): v is Vaccination & { nextDue: string } => v.nextDue !== null);
  return {
    overdue: withDue.filter((v) => v.nextDue < today).sort((a, b) => a.nextDue.localeCompare(b.nextDue)),
    upcoming: withDue.filter((v) => v.nextDue >= today).sort((a, b) => a.nextDue.localeCompare(b.nextDue)),
  };
}

export class RecordInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecordInputError';
  }
}

/** Short message for the user, in the app language. Call it when the error happens. */
export function recordErrorMessage(error: unknown): string {
  if (error instanceof SignedOutError) return getStrings().records.errSignedOut;
  if (error instanceof RecordInputError) return error.message;
  return getStrings().records.errGeneric;
}
