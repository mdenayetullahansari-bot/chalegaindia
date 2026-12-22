/**
 * Maidans, Maidan Legends and the walker's recorded walks.
 *
 * Needs supabase/migrations/20261222120000_recorded_walks_and_legends.sql.
 * A legend is whoever walked a maidan on the most days in the last 90 days.
 */
import { supabase } from '@/lib/supabase';
import type { WalkPlace } from '@/services/walkRecorder';

export type MaidanLegend = WalkPlace & {
  area: string;
  legendName: string | null;
  legendDays: number;
  legendIsMe: boolean;
  myDays: number;
  walkers: number;
};

export type RecordedWalk = {
  id: string;
  placeName: string | null;
  startedAt: string;
  durationS: number;
  distanceM: number;
  laps: number;
  countsForLegend: boolean;
};

export type AdminWalkPlace = WalkPlace & { area: string; active: boolean };

const text = (v: unknown) => (typeof v === 'string' ? v : '');

export async function listMaidanLegends(): Promise<MaidanLegend[]> {
  const { data, error } = await supabase.rpc('get_maidan_legends');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: text(r.place_id),
    name: text(r.name),
    area: text(r.area),
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
    radiusM: Number(r.radius_m) || 150,
    lapM: Number(r.lap_m) || 800,
    legendName: r.legend_name ? text(r.legend_name) : null,
    legendDays: Number(r.legend_days) || 0,
    legendIsMe: r.legend_is_me === true,
    myDays: Number(r.my_days) || 0,
    walkers: Number(r.walkers) || 0,
  }));
}

export async function listMyRecordedWalks(limit = 20): Promise<RecordedWalk[]> {
  const { data, error } = await supabase.rpc('get_my_recorded_walks', { p_limit: limit });
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: text(r.id),
    placeName: r.place_name ? text(r.place_name) : null,
    startedAt: text(r.started_at),
    durationS: Number(r.duration_s) || 0,
    distanceM: Number(r.distance_m) || 0,
    laps: Number(r.laps) || 0,
    countsForLegend: r.counts_for_legend === true,
  }));
}

export async function adminListWalkPlaces(): Promise<AdminWalkPlace[]> {
  const { data, error } = await supabase.rpc('admin_list_walk_places');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: text(r.id),
    name: text(r.name),
    area: text(r.area),
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
    radiusM: Number(r.radius_m) || 150,
    lapM: Number(r.lap_m) || 800,
    active: r.active === true,
  }));
}

export async function adminSaveWalkPlace(
  id: string | null,
  p: { name: string; area: string; latitude: number; longitude: number; radiusM: number; lapM: number; active: boolean },
): Promise<string> {
  const { data, error } = await supabase.rpc('admin_save_walk_place', {
    p_id: id,
    p_name: p.name,
    p_area: p.area,
    p_latitude: p.latitude,
    p_longitude: p.longitude,
    p_radius_m: p.radiusM,
    p_lap_m: p.lapM,
    p_active: p.active,
  });
  if (error) throw error;
  return text(data);
}

/** "2.4 km" or "850 m". */
export function distanceLabel(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 1 : 2)} km` : `${Math.round(m)} m`;
}

/** "1:05:09" or "12:04". */
export function durationLabel(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const two = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}
