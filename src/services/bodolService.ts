/**
 * Para Bodol (পাড়া বদল): give away or swap things with neighbours, no money.
 * Needs supabase/migrations/20261222180000_para_bodol.sql.
 *
 * Photos are taken with the same picker as medical documents and uploaded to
 * the public bodol-photos bucket, in the person's own folder.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

import { supabase } from '@/lib/supabase';

export const BODOL_CATEGORIES = ['books', 'clothes', 'kids', 'kitchen', 'furniture', 'plants', 'electronics', 'sports', 'other'] as const;
export type BodolCategory = (typeof BODOL_CATEGORIES)[number];
export const BODOL_CONDITIONS = ['new', 'good', 'used'] as const;
export type BodolCondition = (typeof BODOL_CONDITIONS)[number];
export type BodolMode = 'free' | 'swap';
export type BodolStatus = 'available' | 'promised' | 'given' | 'removed';

export type BodolListItem = {
  id: string;
  title: string;
  category: BodolCategory;
  condition: BodolCondition;
  mode: BodolMode;
  wants: string;
  photoUrl: string | null;
  wardId: number | null;
  ownerName: string;
  isMine: boolean;
  requested: boolean;
  requestCount: number;
  createdAt: string;
};

export type BodolRequest = {
  requesterId: string;
  name: string;
  message: string;
  createdAt: string;
  chosen: boolean;
  phone: string | null;
};

export type BodolItem = Omit<BodolListItem, 'requested'> & {
  description: string;
  status: BodolStatus;
  hidden: boolean;
  myRequest: { message: string; createdAt: string } | null;
  chosenIsMe: boolean;
  ownerPhone: string | null;
  requests: BodolRequest[];
};

export type BodolActivity = {
  id: string;
  title: string;
  photoUrl: string | null;
  status: BodolStatus;
  role: 'owner' | 'requester';
  requestCount: number;
  chosenIsMe: boolean;
  createdAt: string;
};

export type BodolReported = {
  id: string;
  title: string;
  description: string;
  photoUrl: string | null;
  ownerName: string;
  hidden: boolean;
  status: BodolStatus;
  reports: number;
  reasons: string[];
};

const BUCKET = 'bodol-photos';
const text = (v: unknown) => (typeof v === 'string' ? v : '');
const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback;

export function photoUrl(path: unknown): string | null {
  if (typeof path !== 'string' || !path) return null;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** 10-digit Indian mobile number from what was typed, or null. */
export function cleanPhone(input: string): string | null {
  const digits = input.replace(/\D/g, '').slice(-10);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** Uploads a picked photo (file:// URI) and returns its storage path. */
export async function uploadBodolPhoto(uri: string): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('not signed in');
  let body: ArrayBuffer | Uint8Array;
  if (Platform.OS === 'web') {
    body = await (await fetch(uri)).arrayBuffer();
  } else {
    if (!requireOptionalNativeModule('FileSystem')) throw new Error('no file system');
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy load: the native module may be missing
    const fs = require('expo-file-system') as typeof import('expo-file-system');
    body = await new fs.File(uri).bytes();
  }
  const path = `${user.id}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return path;
}

export async function postBodolItem(input: {
  title: string;
  description: string;
  category: BodolCategory;
  condition: BodolCondition;
  mode: BodolMode;
  wants: string;
  photoPath: string | null;
  phone: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('bodol_post_item', {
    p_title: input.title,
    p_description: input.description,
    p_category: input.category,
    p_condition: input.condition,
    p_mode: input.mode,
    p_wants: input.wants,
    p_photo_path: input.photoPath,
    p_phone: input.phone,
  });
  if (error) throw error;
  return text(data);
}

export async function listBodolItems(opts: {
  scope: 'ward' | 'all';
  category: BodolCategory | null;
  search: string;
}): Promise<BodolListItem[]> {
  const { data, error } = await supabase.rpc('bodol_list_items', {
    p_scope: opts.scope,
    p_category: opts.category,
    p_search: opts.search,
    p_limit: 60,
    p_offset: 0,
  });
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: text(r.id),
    title: text(r.title),
    category: pick(r.category, BODOL_CATEGORIES, 'other'),
    condition: pick(r.condition, BODOL_CONDITIONS, 'used'),
    mode: r.mode === 'swap' ? 'swap' : 'free',
    wants: text(r.wants),
    photoUrl: photoUrl(r.photo_path),
    wardId: typeof r.ward_id === 'number' ? r.ward_id : null,
    ownerName: text(r.owner_name),
    isMine: r.is_mine === true,
    requested: r.requested === true,
    requestCount: Number(r.request_count) || 0,
    createdAt: text(r.created_at),
  }));
}

export async function getBodolItem(id: string): Promise<BodolItem> {
  const { data, error } = await supabase.rpc('bodol_get_item', { p_item_id: id });
  if (error) throw error;
  const r = (data ?? {}) as Record<string, unknown>;
  const req = r.my_request as Record<string, unknown> | null | undefined;
  return {
    id: text(r.id),
    title: text(r.title),
    description: text(r.description),
    category: pick(r.category, BODOL_CATEGORIES, 'other'),
    condition: pick(r.condition, BODOL_CONDITIONS, 'used'),
    mode: r.mode === 'swap' ? 'swap' : 'free',
    wants: text(r.wants),
    photoUrl: photoUrl(r.photo_path),
    wardId: typeof r.ward_id === 'number' ? r.ward_id : null,
    ownerName: text(r.owner_name),
    isMine: r.is_mine === true,
    requestCount: Number(r.request_count) || 0,
    createdAt: text(r.created_at),
    status: pick(r.status, ['available', 'promised', 'given', 'removed'] as const, 'available'),
    hidden: r.hidden === true,
    myRequest: req ? { message: text(req.message), createdAt: text(req.created_at) } : null,
    chosenIsMe: r.chosen_is_me === true,
    ownerPhone: r.owner_phone ? text(r.owner_phone) : null,
    requests: (Array.isArray(r.requests) ? (r.requests as Record<string, unknown>[]) : []).map((q) => ({
      requesterId: text(q.requester_id),
      name: text(q.name),
      message: text(q.message),
      createdAt: text(q.created_at),
      chosen: q.chosen === true,
      phone: q.phone ? text(q.phone) : null,
    })),
  };
}

export async function requestBodolItem(id: string, message: string, phone: string): Promise<void> {
  const { error } = await supabase.rpc('bodol_request_item', { p_item_id: id, p_message: message, p_phone: phone });
  if (error) throw error;
}

export async function cancelBodolRequest(id: string): Promise<void> {
  const { error } = await supabase.rpc('bodol_cancel_request', { p_item_id: id });
  if (error) throw error;
}

/** Owner picks who gets it; null undoes the choice. */
export async function chooseBodolRequester(id: string, requesterId: string | null): Promise<void> {
  const { error } = await supabase.rpc('bodol_choose', { p_item_id: id, p_requester_id: requesterId });
  if (error) throw error;
}

/** Returns the points earned (20, or 0 past 3 gifts a day). */
export async function markBodolGiven(id: string): Promise<number> {
  const { data, error } = await supabase.rpc('bodol_mark_given', { p_item_id: id });
  if (error) throw error;
  return Number((data as Record<string, unknown> | null)?.points) || 0;
}

export async function removeBodolItem(id: string): Promise<void> {
  const { error } = await supabase.rpc('bodol_remove_item', { p_item_id: id });
  if (error) throw error;
}

export async function reportBodolItem(id: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('bodol_report_item', { p_item_id: id, p_reason: reason });
  if (error) throw error;
}

export async function listMyBodolActivity(): Promise<BodolActivity[]> {
  const { data, error } = await supabase.rpc('bodol_my_activity');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: text(r.id),
    title: text(r.title),
    photoUrl: photoUrl(r.photo_path),
    status: pick(r.status, ['available', 'promised', 'given', 'removed'] as const, 'available'),
    role: r.role === 'requester' ? 'requester' : 'owner',
    requestCount: Number(r.request_count) || 0,
    chosenIsMe: r.chosen_is_me === true,
    createdAt: text(r.created_at),
  }));
}

export async function adminListReportedBodol(): Promise<BodolReported[]> {
  const { data, error } = await supabase.rpc('bodol_admin_reported');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: text(r.id),
    title: text(r.title),
    description: text(r.description),
    photoUrl: photoUrl(r.photo_path),
    ownerName: text(r.owner_name),
    hidden: r.hidden === true,
    status: pick(r.status, ['available', 'promised', 'given', 'removed'] as const, 'available'),
    reports: Number(r.reports) || 0,
    reasons: Array.isArray(r.reasons) ? (r.reasons as unknown[]).map(String) : [],
  }));
}

export async function adminDecideBodol(id: string, remove: boolean): Promise<void> {
  const { error } = await supabase.rpc('bodol_admin_decide', { p_item_id: id, p_remove: remove });
  if (error) throw error;
}

// ---------- Ward ambassadors review reports in their own ward ----------

export type AmbassadorBodolItem = {
  id: string;
  title: string;
  description: string;
  photoUrl: string | null;
  ownerName: string;
  hidden: boolean;
  reports: number;
  reasons: string[];
  verdict: 'hide' | 'ok' | null;
  note: string;
};

export async function ambassadorListReportedBodol(): Promise<AmbassadorBodolItem[]> {
  const { data, error } = await supabase.rpc('ambassador_bodol_reported');
  if (error) throw error;
  return ((Array.isArray(data) ? data : []) as Record<string, unknown>[]).map((r) => ({
    id: text(r.id),
    title: text(r.title),
    description: text(r.description),
    photoUrl: photoUrl(r.photo_path),
    ownerName: text(r.owner_name),
    hidden: r.hidden === true,
    reports: Number(r.reports) || 0,
    reasons: Array.isArray(r.reasons) ? (r.reasons as unknown[]).map(String) : [],
    verdict: r.verdict === 'hide' || r.verdict === 'ok' ? r.verdict : null,
    note: text(r.note),
  }));
}

export async function ambassadorReviewBodol(id: string, verdict: 'hide' | 'ok', note: string): Promise<void> {
  const { error } = await supabase.rpc('ambassador_bodol_review', { p_item_id: id, p_verdict: verdict, p_note: note });
  if (error) throw error;
}

export type AmbassadorBodolNote = { verdict: 'hide' | 'ok'; note: string; ambassadorName: string };

/** Admin: each item's ambassador note, by item id. */
export async function adminBodolAmbassadorNotes(): Promise<Record<string, AmbassadorBodolNote>> {
  const { data, error } = await supabase.rpc('bodol_admin_ambassador_notes');
  if (error) throw error;
  const out: Record<string, AmbassadorBodolNote> = {};
  for (const r of (data as Record<string, unknown>[] | null) ?? []) {
    out[text(r.item_id)] = { verdict: r.verdict === 'hide' ? 'hide' : 'ok', note: text(r.note), ambassadorName: text(r.ambassador_name) };
  }
  return out;
}
