/**
 * Festival walks: seasonal walks to festival spots, checked in by GPS.
 * Needs supabase/migrations/20261222220000_festival_walks.sql.
 */
import * as Location from 'expo-location';

import { supabase } from '@/lib/supabase';

export type FestivalWalk = {
  id: string;
  title: string;
  description: string;
  emoji: string;
  startsOn: string;
  endsOn: string;
  minVisits: number;
  perDay: boolean;
  points: number;
  isOn: boolean;
  myVisits: number;
  finished: boolean;
  walkers: number;
};

export type FestivalSpot = {
  id: string;
  name: string;
  note: string;
  latitude: number;
  longitude: number;
  radiusM: number;
  visited: boolean;
  visitedToday: boolean;
};

export type AdminFestivalSpot = Omit<FestivalSpot, 'visited' | 'visitedToday'> & { active: boolean; checkins: number };
export type AdminFestivalWalk = Omit<FestivalWalk, 'isOn' | 'myVisits' | 'finished'> & {
  active: boolean;
  finishedCount: number;
  spots: AdminFestivalSpot[];
};

export type CheckInResult =
  | { kind: 'ok'; visits: number; points: number; already: boolean }
  | { kind: 'far'; distanceM: number }
  | { kind: 'no_location' };

const text = (v: unknown) => (typeof v === 'string' ? v : '');

function walkFrom(r: Record<string, unknown>) {
  return {
    id: text(r.id),
    title: text(r.title),
    description: text(r.description),
    emoji: text(r.emoji) || '🎉',
    startsOn: text(r.starts_on),
    endsOn: text(r.ends_on),
    minVisits: Number(r.min_visits) || 1,
    perDay: r.per_day === true,
    points: Number(r.points) || 0,
    walkers: Number(r.walkers) || 0,
  };
}

export async function listFestivalWalks(): Promise<FestivalWalk[]> {
  const { data, error } = await supabase.rpc('list_festival_walks');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    ...walkFrom(r),
    isOn: r.is_on === true,
    myVisits: Number(r.my_visits) || 0,
    finished: r.finished === true,
  }));
}

export async function getFestivalSpots(walkId: string): Promise<FestivalSpot[]> {
  const { data, error } = await supabase.rpc('get_festival_spots', { p_walk_id: walkId });
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: text(r.id),
    name: text(r.name),
    note: text(r.note),
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
    radiusM: Number(r.radius_m) || 150,
    visited: r.visited === true,
    visitedToday: r.visited_today === true,
  }));
}

/** The phone's position with its accuracy, or null when location is refused or fails. */
export async function hereNow(): Promise<{ lat: number; lng: number; accuracy: number } | null> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) return null;
  try {
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? 50 };
  } catch {
    return null;
  }
}

export async function checkInFestivalSpot(spotId: string): Promise<CheckInResult> {
  const here = await hereNow();
  if (!here) return { kind: 'no_location' };
  const { data, error } = await supabase.rpc('check_in_festival_spot', {
    p_spot_id: spotId,
    p_lat: here.lat,
    p_lng: here.lng,
    p_accuracy_m: here.accuracy,
  });
  if (error) throw error;
  const r = (data ?? {}) as Record<string, unknown>;
  if (r.ok !== true) return { kind: 'far', distanceM: Number(r.distance_m) || 0 };
  return { kind: 'ok', visits: Number(r.visits) || 0, points: Number(r.points) || 0, already: r.already === true };
}

export function mapsUrl(spot: { latitude: number; longitude: number; name: string }): string {
  return `https://www.google.com/maps/search/?api=1&query=${spot.latitude},${spot.longitude}`;
}

export async function adminListFestivalWalks(): Promise<AdminFestivalWalk[]> {
  const { data, error } = await supabase.rpc('admin_list_festival_walks');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    ...walkFrom(r),
    active: r.active === true,
    finishedCount: Number(r.finished) || 0,
    spots: (Array.isArray(r.spots) ? (r.spots as Record<string, unknown>[]) : []).map((s) => ({
      id: text(s.id),
      name: text(s.name),
      note: text(s.note),
      latitude: Number(s.latitude),
      longitude: Number(s.longitude),
      radiusM: Number(s.radius_m) || 150,
      active: s.active === true,
      checkins: Number(s.checkins) || 0,
    })),
  }));
}

export async function adminSaveFestivalWalk(
  id: string | null,
  w: { title: string; description: string; emoji: string; startsOn: string; endsOn: string; minVisits: number; perDay: boolean; points: number; active: boolean },
): Promise<string> {
  const { data, error } = await supabase.rpc('admin_save_festival_walk', {
    p_id: id,
    p_title: w.title,
    p_description: w.description,
    p_emoji: w.emoji,
    p_starts_on: w.startsOn,
    p_ends_on: w.endsOn,
    p_min_visits: w.minVisits,
    p_per_day: w.perDay,
    p_points: w.points,
    p_active: w.active,
  });
  if (error) throw error;
  return text(data);
}

export async function adminSaveFestivalSpot(
  id: string | null,
  walkId: string,
  s: { name: string; note: string; latitude: number; longitude: number; radiusM: number; active: boolean },
): Promise<void> {
  const { error } = await supabase.rpc('admin_save_festival_spot', {
    p_id: id,
    p_walk_id: walkId,
    p_name: s.name,
    p_note: s.note,
    p_lat: s.latitude,
    p_lng: s.longitude,
    p_radius_m: s.radiusM,
    p_active: s.active,
  });
  if (error) throw error;
}
