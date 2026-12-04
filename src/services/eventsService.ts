/**
 * Community health events (Milestone 7).
 *
 * Needs supabase/migrations/20261204140000_community_events.sql; only used
 * while FEATURES.communityEvents is on. Every call is one of that
 * migration's functions: the app never reads the event tables directly.
 * People see how many are going, never who.
 */
import { supabase } from '@/lib/supabase';
import type { IconName } from '@/ui';

export type EventCategory = 'health_camp' | 'group_walk' | 'yoga' | 'blood_donation' | 'talk' | 'other';

export const EVENT_CATEGORIES: { key: EventCategory; label: string; icon: IconName }[] = [
  { key: 'health_camp', label: 'Health camp', icon: 'medkit' },
  { key: 'group_walk', label: 'Group walk', icon: 'walk' },
  { key: 'yoga', label: 'Yoga', icon: 'body' },
  { key: 'blood_donation', label: 'Blood donation', icon: 'water' },
  { key: 'talk', label: 'Health talk', icon: 'chatbubbles' },
  { key: 'other', label: 'Other', icon: 'calendar' },
];

export const categoryInfo = (key: string) =>
  EVENT_CATEGORIES.find((c) => c.key === key) ?? EVENT_CATEGORIES[EVENT_CATEGORIES.length - 1];

export type CommunityEvent = {
  id: string;
  title: string;
  description: string;
  category: EventCategory;
  startsAt: string;
  endsAt: string;
  venue: string;
  address: string;
  wardId: number | null;
  organiser: string;
  capacity: number | null;
  status: 'published' | 'cancelled';
  cancelNote: string | null;
  going: number;
  /** Only in the people's list. */
  iAmGoing: boolean;
};

const toEvent = (r: Record<string, unknown>): CommunityEvent => ({
  id: String(r.event_id),
  title: String(r.title),
  description: String(r.description ?? ''),
  category: categoryInfo(String(r.category)).key,
  startsAt: String(r.starts_at),
  endsAt: String(r.ends_at),
  venue: String(r.venue),
  address: String(r.address ?? ''),
  wardId: r.ward_id === null || r.ward_id === undefined ? null : Number(r.ward_id),
  organiser: String(r.organiser),
  capacity: r.capacity === null || r.capacity === undefined ? null : Number(r.capacity),
  status: r.status === 'cancelled' ? 'cancelled' : 'published',
  cancelNote: (r.cancel_note as string | null) ?? null,
  going: Number(r.going) || 0,
  iAmGoing: r.i_am_going === true,
});

export async function listEvents(): Promise<CommunityEvent[]> {
  const { data, error } = await supabase.rpc('events_list');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map(toEvent);
}

/** Throws with a message to show if it didn't work. */
export async function rsvp(eventId: string): Promise<void> {
  const { data, error } = await supabase.rpc('event_rsvp', { p_event_id: eventId });
  if (error) throw error;
  const r = data as { ok: boolean; message?: string };
  if (!r.ok) throw new Error(r.message ?? 'That didn’t work. Please try again.');
}

export async function cancelRsvp(eventId: string): Promise<void> {
  const { error } = await supabase.rpc('event_cancel_rsvp', { p_event_id: eventId });
  if (error) throw error;
}

/* Admin ---------------------------------------------------------------- */

export async function adminListEvents(): Promise<CommunityEvent[]> {
  const { data, error } = await supabase.rpc('admin_list_events');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map(toEvent);
}

export type EventDraft = {
  title: string;
  description: string;
  category: EventCategory;
  startsAt: string;
  endsAt: string;
  venue: string;
  address: string;
  wardId: number | null;
  organiser: string;
  capacity: number | null;
};

export async function adminSaveEvent(id: string | null, d: EventDraft): Promise<string> {
  const { data, error } = await supabase.rpc('admin_save_event', {
    p_event_id: id,
    p_title: d.title,
    p_description: d.description,
    p_category: d.category,
    p_starts_at: d.startsAt,
    p_ends_at: d.endsAt,
    p_venue: d.venue,
    p_address: d.address,
    p_ward_id: d.wardId,
    p_organiser: d.organiser,
    p_capacity: d.capacity,
  });
  if (error) throw error;
  return String(data);
}

export async function adminCancelEvent(id: string, note: string): Promise<void> {
  const { error } = await supabase.rpc('admin_cancel_event', { p_event_id: id, p_note: note });
  if (error) throw error;
}

/* Dates (Kolkata) ------------------------------------------------------ */

const fmt = (iso: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...o }).format(new Date(iso));

/** "Sat, 6 Dec · 7:00 am – 8:30 am". */
export function whenLabel(startsAt: string, endsAt: string): string {
  const day = fmt(startsAt, { weekday: 'short', day: 'numeric', month: 'short' });
  const t = (iso: string) => fmt(iso, { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();
  return `${day} · ${t(startsAt)} – ${t(endsAt)}`;
}

/** "YYYY-MM-DD" and "HH:MM" of an instant, in Kolkata. */
export function kolkataParts(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return { date, time };
}

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Kolkata date and times to instants. End before start means the next day. */
export function toInstants(date: string, start: string, end: string): { startsAt: string; endsAt: string } | string {
  if (!DATE.test(date)) return 'Enter the date as YYYY-MM-DD.';
  if (!TIME.test(start)) return 'Enter the start time as HH:MM, 24-hour.';
  if (!TIME.test(end)) return 'Enter the end time as HH:MM, 24-hour.';
  const s = new Date(`${date}T${start}:00+05:30`);
  let e = new Date(`${date}T${end}:00+05:30`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 'Check the date.';
  if (e.getTime() <= s.getTime()) e = new Date(e.getTime() + 24 * 3600 * 1000);
  return { startsAt: s.toISOString(), endsAt: e.toISOString() };
}

/** Google Maps search for the place, no API key needed. */
export const directionsUrl = (e: Pick<CommunityEvent, 'venue' | 'address'>) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    [e.venue, e.address, 'Kolkata'].filter(Boolean).join(', '),
  )}`;

export const shareText = (e: CommunityEvent) =>
  `${e.title}\n${whenLabel(e.startsAt, e.endsAt)}\n${e.venue}${e.address ? `, ${e.address}` : ''}\n` +
  `Free · by ${e.organiser}. See it in Chalega Kolkata → More → Community events.`;
