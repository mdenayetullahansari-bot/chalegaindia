/**
 * Save a copy of the health data kept only on this phone, and restore it on a
 * new phone (production readiness item 8).
 *
 * Sleep log, journal, medical records, medicines, appointments, check-ups and
 * fitness progress live in AsyncStorage under "<name>.v1.<userId>" and never
 * reach our servers, so uninstalling the app or changing phones loses them.
 * This writes them to one JSON file in a folder the person picks (Downloads,
 * Google Drive…), and reads such a file back.
 *
 * Not included: document photos (large, and their list points at files that
 * would not exist on another phone) and the app lock setting.
 *
 * The file is not encrypted. The screen tells the person to keep it private.
 *
 * Uses expo-file-system's folder and file pickers, which are already in the
 * app binary; required lazily so an older build without the module just shows
 * "update the app".
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import { localUserId } from '@/lib/localUser';
import { restoreAllReminders } from '@/lib/reminders';

type FileSystemModule = typeof import('expo-file-system');

const APP = 'chalega-kolkata';
const KIND = 'health-backup';
const VERSION = 1;
/** A real backup is a few hundred KB at most; refuse anything far bigger. */
const MAX_BYTES = 5 * 1024 * 1024;

/** What a backup holds, in the order shown. `prefix` + ".<userId>" is the storage key. */
export const BACKUP_SECTIONS = [
  { id: 'sleep', prefix: 'sleep.v1', label: 'Sleep log' },
  { id: 'journal', prefix: 'journal.v1', label: 'Mood journal' },
  { id: 'medrecords', prefix: 'medrecords.v1', label: 'Medical records' },
  { id: 'medicines', prefix: 'medicines.v1', label: 'Medicines and reminders' },
  { id: 'appointments', prefix: 'appointments.v1', label: 'Appointments' },
  { id: 'checkups', prefix: 'checkups.v1', label: 'Check-ups' },
  { id: 'fitness', prefix: 'fitness.v1', label: 'Fitness programme' },
] as const;

export type SectionId = (typeof BACKUP_SECTIONS)[number]['id'];

export type SectionSummary = { id: SectionId; label: string; items: number };

export type BackupFile = {
  app: typeof APP;
  kind: typeof KIND;
  version: number;
  exportedAt: string;
  /** Each value is the stored text exactly as it was on the phone. */
  data: Partial<Record<SectionId, string>>;
};

export class BackupError extends Error {}

/** Thrown when the person closes a picker without choosing. Not an error to show. */
export class BackupCancelled extends Error {}

let fs: FileSystemModule | null | undefined;

function load(): FileSystemModule | null {
  if (fs !== undefined) return fs;
  fs = null;
  if (Platform.OS === 'web') return fs;
  try {
    if (requireOptionalNativeModule('FileSystem')) {
      fs = require('expo-file-system') as FileSystemModule;
    }
  } catch (e) {
    console.log('Health backup unavailable:', e);
    fs = null;
  }
  return fs;
}

export function backupAvailable(): boolean {
  return !!load();
}

async function requireUserId(): Promise<string> {
  const id = await localUserId();
  if (!id) throw new BackupError('Please sign in first.');
  return id;
}

/** Items in one stored value: list length, or 1 for anything else that is set. */
function countItems(raw: string | null | undefined): number {
  if (!raw) return 0;
  try {
    const value = JSON.parse(raw) as unknown;
    if (Array.isArray(value)) return value.length;
    if (value && typeof value === 'object') {
      const lists = Object.values(value as Record<string, unknown>).filter(Array.isArray) as unknown[][];
      if (lists.length > 0) return lists.reduce((sum, list) => sum + list.length, 0);
      return Object.keys(value as object).length > 0 ? 1 : 0;
    }
    return 1;
  } catch {
    return 0;
  }
}

function summarise(data: Partial<Record<SectionId, string>>): SectionSummary[] {
  return BACKUP_SECTIONS.filter((s) => data[s.id] !== undefined).map((s) => ({
    id: s.id,
    label: s.label,
    items: countItems(data[s.id]),
  }));
}

const isCancel = (e: unknown) => /cancel/i.test(String((e as { message?: unknown })?.message ?? e));

/** What this phone holds for the signed-in person right now. */
export async function summariseThisPhone(): Promise<SectionSummary[]> {
  const userId = await requireUserId();
  const pairs = await AsyncStorage.multiGet(BACKUP_SECTIONS.map((s) => `${s.prefix}.${userId}`));
  return BACKUP_SECTIONS.map((s, i) => ({ id: s.id, label: s.label, items: countItems(pairs[i][1]) }));
}

/**
 * Asks for a folder and writes the backup file there.
 * Resolves with the file name and what it holds.
 */
export async function saveBackup(): Promise<{ fileName: string; sections: SectionSummary[] }> {
  const mod = load();
  if (!mod) throw new BackupError('Please update the app to save a copy.');
  const userId = await requireUserId();

  const pairs = await AsyncStorage.multiGet(BACKUP_SECTIONS.map((s) => `${s.prefix}.${userId}`));
  const data: Partial<Record<SectionId, string>> = {};
  BACKUP_SECTIONS.forEach((s, i) => {
    const raw = pairs[i][1];
    if (raw) data[s.id] = raw;
  });
  if (Object.keys(data).length === 0) {
    throw new BackupError('There is nothing on this phone to save yet.');
  }

  const backup: BackupFile = { app: APP, kind: KIND, version: VERSION, exportedAt: new Date().toISOString(), data };

  let folder: Awaited<ReturnType<FileSystemModule['Directory']['pickDirectoryAsync']>>;
  try {
    folder = await mod.Directory.pickDirectoryAsync();
  } catch (e) {
    if (isCancel(e)) throw new BackupCancelled();
    throw new BackupError('We couldn’t open that folder. Please choose another one.');
  }
  if (!folder) throw new BackupCancelled();

  const fileName = `chalega-health-backup-${backup.exportedAt.slice(0, 10)}.json`;
  try {
    const file = folder.createFile(fileName, 'application/json');
    file.write(JSON.stringify(backup));
    return { fileName, sections: summarise(data) };
  } catch (e) {
    console.log('Health backup: write failed', e);
    throw new BackupError('We couldn’t save the file in that folder. Please choose another one.');
  }
}

/** Asks for a backup file, reads and checks it. Nothing is changed yet. */
export async function openBackup(): Promise<{ backup: BackupFile; sections: SectionSummary[] }> {
  const mod = load();
  if (!mod) throw new BackupError('Please update the app to restore a copy.');
  await requireUserId();

  let picked: Awaited<ReturnType<FileSystemModule['File']['pickFileAsync']>>;
  try {
    picked = await mod.File.pickFileAsync(undefined, 'application/json');
  } catch (e) {
    if (isCancel(e)) throw new BackupCancelled();
    throw new BackupError('We couldn’t open that file.');
  }
  const file = Array.isArray(picked) ? picked[0] : picked;
  if (!file) throw new BackupCancelled();
  if (file.size > MAX_BYTES) throw new BackupError('That file is too big to be a Chalega backup.');

  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new BackupError('That file isn’t a Chalega health backup.');
  }
  const backup = validateBackup(parsed);
  return { backup, sections: summarise(backup.data) };
}

/** Checks a parsed file. Only the known sections are kept, and each must hold valid JSON. */
export function validateBackup(parsed: unknown): BackupFile {
  const b = parsed as Partial<BackupFile> | null;
  if (!b || typeof b !== 'object' || b.app !== APP || b.kind !== KIND) {
    throw new BackupError('That file isn’t a Chalega health backup.');
  }
  if (typeof b.version !== 'number' || b.version > VERSION) {
    throw new BackupError('This backup is from a newer version of Chalega. Please update the app first.');
  }
  if (!b.data || typeof b.data !== 'object') {
    throw new BackupError('That backup is empty.');
  }
  const data: Partial<Record<SectionId, string>> = {};
  for (const s of BACKUP_SECTIONS) {
    const raw = (b.data as Record<string, unknown>)[s.id];
    if (raw === undefined) continue;
    if (typeof raw !== 'string') throw new BackupError('That backup is damaged.');
    try {
      JSON.parse(raw);
    } catch {
      throw new BackupError('That backup is damaged.');
    }
    data[s.id] = raw;
  }
  if (Object.keys(data).length === 0) throw new BackupError('That backup is empty.');
  return { app: APP, kind: KIND, version: b.version, exportedAt: String(b.exportedAt ?? ''), data };
}

/**
 * Replaces this phone's data for every section in the backup (sections not in
 * the file are left alone), then schedules the restored reminders.
 */
export async function restoreBackup(backup: BackupFile): Promise<SectionSummary[]> {
  const userId = await requireUserId();
  const entries = BACKUP_SECTIONS.filter((s) => backup.data[s.id] !== undefined).map(
    (s) => [`${s.prefix}.${userId}`, backup.data[s.id] as string] as [string, string],
  );
  await AsyncStorage.multiSet(entries);
  await restoreAllReminders().catch(() => undefined);
  return summarise(backup.data);
}
