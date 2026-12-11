/**
 * Wet streets (monsoon waterlogging reports). Every call goes through the
 * SECURITY DEFINER functions in supabase/migrations/20261211090000_wet_streets.sql.
 * Location is sent only for the check and is never stored on the phone.
 */
import { supabase } from '@/lib/supabase';

export type WaterDepth = 'ankle' | 'knee' | 'above_knee';
export const WATER_DEPTHS: WaterDepth[] = ['ankle', 'knee', 'above_knee'];

export type Fix = { lat: number; lng: number; accuracy: number };

export type WetStreet = {
  id: string;
  ward_id: number;
  lat: number;
  lng: number;
  depth: WaterDepth;
  landmark: string | null;
  created_at: string;
  last_confirmed_at: string;
  /** People who said "still wet", counting the reporter. */
  people: number;
  confirmed: boolean;
  distance_m: number | null;
  my_vote: 'still_wet' | 'cleared' | null;
};

export async function getWetStreetsNear(lat: number, lng: number): Promise<WetStreet[]> {
  const { data, error } = await supabase.rpc('waterlog_nearby', { p_lat: lat, p_lng: lng });
  if (error) throw error;
  return ((data ?? []) as WetStreet[]).map((r) => ({
    ...r,
    lat: Number(r.lat),
    lng: Number(r.lng),
    people: Number(r.people) || 0,
    distance_m: r.distance_m == null ? null : Number(r.distance_m),
  }));
}

/** Returns whether the report was added to an open one nearby. */
export async function reportWetStreet(fix: Fix, depth: WaterDepth, landmark: string): Promise<{ merged: boolean }> {
  const { data, error } = await supabase.rpc('waterlog_report', {
    p_lat: fix.lat,
    p_lng: fix.lng,
    p_accuracy_m: fix.accuracy,
    p_depth: depth,
    p_landmark: landmark.trim() || null,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return { merged: Boolean(row?.merged) };
}

/** Returns the report's status afterwards: 'open' or 'cleared'. */
export async function voteWetStreet(reportId: string, fix: Fix, stillWet: boolean): Promise<string> {
  const { data, error } = await supabase.rpc('waterlog_vote', {
    p_report_id: reportId,
    p_lat: fix.lat,
    p_lng: fix.lng,
    p_accuracy_m: fix.accuracy,
    p_still_wet: stillWet,
  });
  if (error) throw error;
  return String(data);
}
