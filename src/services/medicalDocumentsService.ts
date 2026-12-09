/**
 * Medical documents (Milestone 4): photos of prescriptions, reports, scans
 * and bills, kept on this phone only.
 *
 * Rules
 * - Images are copied into the app's private document folder, one folder per
 *   signed-in user (Paths.document/medical-docs/<userId>/). Other apps and
 *   the gallery can't see them. Nothing is uploaded; they are not backed up
 *   and are lost if the app is uninstalled.
 * - Photos taken with the camera go straight into that folder; they are not
 *   saved to the phone's gallery.
 * - The list (title, type, date, notes) is saved in AsyncStorage per user.
 * - Needs expo-file-system and expo-image-picker in the app binary; on older
 *   builds `documentsAvailable()` is false and the screen says to update.
 *
 * Only used while FEATURES.medicalDocuments is on.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

import { awayFor } from '@/lib/appLock';
import { getStrings } from '@/lib/i18n';
import { localUserId } from '@/lib/localUser';
import { SignedOutError } from '@/services/healthProfileService';
import { RecordInputError, todayIso } from '@/services/medicalRecordsService';

type FileSystemModule = typeof import('expo-file-system');
type ImagePickerModule = typeof import('expo-image-picker');

export const DOCUMENT_KINDS = {
  prescription: 'Prescription',
  report: 'Test report',
  scan: 'Scan or X-ray',
  discharge: 'Discharge summary',
  bill: 'Bill or receipt',
  other: 'Other',
} as const;
export type DocumentKind = keyof typeof DOCUMENT_KINDS;

export const DOCUMENT_LIMITS = { titleMax: 80, notesMax: 300, documentsMax: 200 } as const;

export type MedicalDocument = {
  id: string;
  kind: DocumentKind;
  title: string;
  /** Date on the document, "YYYY-MM-DD". */
  date: string;
  notes: string;
  /** File name inside the user's folder. */
  fileName: string;
  width: number;
  height: number;
  createdAt: string;
};

export type DocumentInput = Pick<MedicalDocument, 'kind' | 'title' | 'date' | 'notes'>;

/* Native modules --------------------------------------------------------- */

let fs: FileSystemModule | null | undefined;
let picker: ImagePickerModule | null | undefined;

function load() {
  if (fs !== undefined && picker !== undefined) return;
  fs = null;
  picker = null;
  if (Platform.OS === 'web') return;
  try {
    // Required lazily so neither package is evaluated without its native module.
    if (requireOptionalNativeModule('FileSystem') && requireOptionalNativeModule('ExponentImagePicker')) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy load: the native module may be missing
      fs = require('expo-file-system') as FileSystemModule;
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy load: the native module may be missing
      picker = require('expo-image-picker') as ImagePickerModule;
    }
  } catch (e) {
    console.log('Medical documents unavailable:', e);
    fs = null;
    picker = null;
  }
}

export function documentsAvailable(): boolean {
  load();
  return !!fs && !!picker;
}

/* Storage ---------------------------------------------------------------- */

const storageKey = (userId: string) => `meddocs.v1.${userId}`;

async function requireUserId(): Promise<string> {
  // Works offline too: see localUser.ts.
  const id = await localUserId();
  if (!id) throw new SignedOutError();
  return id;
}

function userFolder(userId: string) {
  load();
  if (!fs) throw new RecordInputError(getStrings().docs.errUpdate);
  return new fs.Directory(fs.Paths.document, 'medical-docs', userId);
}

/** file:// URI of a document's image, for <Image source={{ uri }} />. */
export function documentUri(userId: string, doc: MedicalDocument): string {
  load();
  if (!fs) return '';
  return new fs.File(userFolder(userId), doc.fileName).uri;
}

function isDoc(x: unknown): x is MedicalDocument {
  if (!x || typeof x !== 'object') return false;
  const d = x as Record<string, unknown>;
  return (
    typeof d.id === 'string' &&
    typeof d.title === 'string' &&
    String(d.kind) in DOCUMENT_KINDS &&
    typeof d.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(d.date) &&
    typeof d.fileName === 'string' &&
    // Only a plain name inside the user's folder, never a path.
    /^[\w-]+\.jpg$/.test(d.fileName) &&
    typeof d.notes === 'string'
  );
}

async function readAll(userId: string): Promise<MedicalDocument[]> {
  const raw = await AsyncStorage.getItem(storageKey(userId));
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isDoc) : [];
  } catch {
    return [];
  }
}

const newestFirst = (a: MedicalDocument, b: MedicalDocument) =>
  b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

async function writeAll(userId: string, docs: MedicalDocument[]) {
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify([...docs].sort(newestFirst)));
}

/** This user's documents, newest first, with the folder needed to show them. */
export async function listMyDocuments(): Promise<{ userId: string; documents: MedicalDocument[] }> {
  const userId = await requireUserId();
  const docs = await readAll(userId);
  // Drop entries whose file has gone (e.g. cleared by the system or a failed save).
  load();
  const kept = fs ? docs.filter((d) => new fs!.File(userFolder(userId), d.fileName).exists) : docs;
  if (kept.length !== docs.length) await writeAll(userId, kept);
  return { userId, documents: kept.sort(newestFirst) };
}

/* Picking ---------------------------------------------------------------- */

export type PickedImage = { uri: string; width: number; height: number };
export type PickResult = { image: PickedImage } | { cancelled: true } | { denied: true };

const PICK_OPTIONS = { mediaTypes: ['images'] as ('images')[], quality: 0.7, allowsEditing: false, exif: false };

/** Opens the camera. Asks for camera permission the first time. */
export async function takePhoto(): Promise<PickResult> {
  load();
  if (!picker) throw new RecordInputError(getStrings().docs.errUpdate);
  const pk = picker;
  // The permission dialog can also send the app to the background briefly.
  const p = await awayFor(() => pk.requestCameraPermissionsAsync());
  if (!p.granted) return { denied: true };
  const p2 = picker;
  const r = await awayFor(() => p2.launchCameraAsync(PICK_OPTIONS));
  if (r.canceled || !r.assets?.[0]) return { cancelled: true };
  const a = r.assets[0];
  return { image: { uri: a.uri, width: a.width, height: a.height } };
}

/** Opens the system photo picker (no storage permission needed on Android 13+). */
export async function chooseFromGallery(): Promise<PickResult> {
  load();
  if (!picker) throw new RecordInputError(getStrings().docs.errUpdate);
  const p2 = picker;
  const r = await awayFor(() => p2.launchImageLibraryAsync({ ...PICK_OPTIONS, allowsMultipleSelection: false }));
  if (r.canceled || !r.assets?.[0]) return { cancelled: true };
  const a = r.assets[0];
  return { image: { uri: a.uri, width: a.width, height: a.height } };
}

/**
 * Removes the picker's temporary copy of an image (e.g. when the form is
 * cancelled). Only touches files inside the app's cache folder.
 */
export function discardPicked(image: PickedImage) {
  load();
  if (!fs) return;
  try {
    const file = new fs.File(image.uri);
    if (file.uri.startsWith(fs.Paths.cache.uri) && file.exists) file.delete();
  } catch (e) {
    console.log('Could not remove the picked image:', e);
  }
}

/* Changes ---------------------------------------------------------------- */

export function validateDocument(input: DocumentInput, today: string = todayIso()): string | null {
  if (!input.title.trim()) return getStrings().docs.errNoName;
  if (input.title.trim().length > DOCUMENT_LIMITS.titleMax) return getStrings().docs.errNameLong(DOCUMENT_LIMITS.titleMax);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return getStrings().docs.errDate;
  if (input.date > today) return getStrings().docs.errFuture;
  if (input.date < '1900-01-01') return getStrings().docs.errCheck;
  if (input.notes.trim().length > DOCUMENT_LIMITS.notesMax) return getStrings().docs.errNotesLong(DOCUMENT_LIMITS.notesMax);
  return null;
}

/** Copies the picked image into the private folder and saves its details. */
export async function addDocument(input: DocumentInput, image: PickedImage): Promise<MedicalDocument[]> {
  const problem = validateDocument(input);
  if (problem) throw new RecordInputError(problem);
  const userId = await requireUserId();
  const docs = await readAll(userId);
  if (docs.length >= DOCUMENT_LIMITS.documentsMax) {
    throw new RecordInputError(getStrings().docs.errLimit(DOCUMENT_LIMITS.documentsMax));
  }
  load();
  if (!fs) throw new RecordInputError(getStrings().docs.errUpdate);
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const fileName = `${id}.jpg`;
  const folder = userFolder(userId);
  folder.create({ intermediates: true, idempotent: true });
  // Copy (not move): a moved file would keep the cache folder's owner group
  // and could be counted as clearable cache. Then remove the picker's copy.
  new fs.File(image.uri).copy(new fs.File(folder, fileName));
  discardPicked(image);
  const doc: MedicalDocument = {
    id,
    kind: input.kind,
    title: input.title.trim(),
    date: input.date,
    notes: input.notes.trim(),
    fileName,
    width: image.width,
    height: image.height,
    createdAt: new Date().toISOString(),
  };
  const next = [...docs, doc];
  await writeAll(userId, next);
  return next.sort(newestFirst);
}

/** Changes a document's details (not its image). */
export async function updateDocument(id: string, input: DocumentInput): Promise<MedicalDocument[]> {
  const problem = validateDocument(input);
  if (problem) throw new RecordInputError(problem);
  const userId = await requireUserId();
  const docs = await readAll(userId);
  if (!docs.some((d) => d.id === id)) throw new RecordInputError(getStrings().docs.errDeleted);
  const next = docs.map((d) =>
    d.id === id ? { ...d, kind: input.kind, title: input.title.trim(), date: input.date, notes: input.notes.trim() } : d,
  );
  await writeAll(userId, next);
  return next.sort(newestFirst);
}

export async function deleteDocument(id: string): Promise<MedicalDocument[]> {
  const userId = await requireUserId();
  const docs = await readAll(userId);
  const doc = docs.find((d) => d.id === id);
  load();
  if (doc && fs) {
    const file = new fs.File(userFolder(userId), doc.fileName);
    if (file.exists) file.delete();
  }
  const next = docs.filter((d) => d.id !== id);
  await writeAll(userId, next);
  return next.sort(newestFirst);
}

/** Removes all of this user's documents and their images from the phone. */
export async function deleteAllMyDocuments(): Promise<void> {
  const userId = await requireUserId();
  load();
  if (fs) {
    const folder = userFolder(userId);
    if (folder.exists) folder.delete();
  }
  await AsyncStorage.removeItem(storageKey(userId));
}
