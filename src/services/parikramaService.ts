/**
 * Pujo Parikrama (Durga Puja walking challenge). Every call goes through the
 * SECURITY DEFINER functions in supabase/migrations/20261211120000_pujo_parikrama.sql.
 * Location is sent only for the check-in checks and is never kept.
 */
import { supabase } from '@/lib/supabase';

/** The Puja this build is for. Dates come from the server (chalega_parikrama_years). */
export const PARIKRAMA_YEAR = 2027;

export type ParikramaCard = {
  joined: boolean;
  ward_id: number | null;
  team_name: string | null;
  team_code: string | null;
  team_status: 'pending' | 'approved' | 'hidden' | null;
  visited: number;
  visited_today: number;
  points_today: number;
  joins_from: string;
  checkins_from: string;
  checkins_to: string;
};

export type Pandal = {
  id: string;
  name_en: string;
  name_bn: string;
  ward_id: number;
  lat: number;
  lng: number;
  distance_m: number;
  visited: boolean;
};

export type BoardRow = {
  board: 'ward' | 'team';
  ward_id: number | null;
  team_name: string | null;
  participants: number;
  checkins: number;
  per_person: number;
  rank: number;
};

/** Badge levels: pandals visited. */
export const BADGE_LEVELS = [5, 15, 30] as const;

export async function getMyCard(): Promise<ParikramaCard | null> {
  const { data, error } = await supabase.rpc('parikrama_my_card', { p_year: PARIKRAMA_YEAR });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as ParikramaCard | undefined;
  return row ?? null;
}

export async function join(): Promise<void> {
  const { error } = await supabase.rpc('parikrama_join', { p_year: PARIKRAMA_YEAR });
  if (error) throw error;
}

export async function createTeam(name: string): Promise<string> {
  const { data, error } = await supabase.rpc('parikrama_create_team', { p_year: PARIKRAMA_YEAR, p_name: name });
  if (error) throw error;
  return String(data);
}

export async function joinTeam(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('parikrama_join_team', { p_year: PARIKRAMA_YEAR, p_code: code });
  if (error) throw error;
  return String(data);
}

export async function leaveTeam(): Promise<void> {
  const { error } = await supabase.rpc('parikrama_leave_team', { p_year: PARIKRAMA_YEAR });
  if (error) throw error;
}

export async function getPandalsNear(lat: number, lng: number): Promise<Pandal[]> {
  const { data, error } = await supabase.rpc('parikrama_pandals_near', { p_year: PARIKRAMA_YEAR, p_lat: lat, p_lng: lng });
  if (error) throw error;
  return ((data ?? []) as Pandal[]).map((p) => ({ ...p, distance_m: Number(p.distance_m) }));
}

export async function checkIn(
  pandalId: string,
  fix: { lat: number; lng: number; accuracy: number },
): Promise<{ points: number; visited_total: number }> {
  const { data, error } = await supabase.rpc('parikrama_check_in', {
    p_pandal_id: pandalId,
    p_lat: fix.lat,
    p_lng: fix.lng,
    p_accuracy_m: fix.accuracy,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return { points: Number(row?.points) || 0, visited_total: Number(row?.visited_total) || 0 };
}

export async function getBoards(): Promise<BoardRow[]> {
  const { data, error } = await supabase.rpc('parikrama_boards', { p_year: PARIKRAMA_YEAR });
  if (error) throw error;
  return ((data ?? []) as BoardRow[]).map((r) => ({ ...r, per_person: Number(r.per_person) }));
}

/* ------------------------------------------------------------------ */
/* Admin                                                               */
/* ------------------------------------------------------------------ */

export type AdminPandal = {
  id: string;
  name_en: string;
  name_bn: string;
  ward_id: number;
  lat: number;
  lng: number;
  active: boolean;
  checkins: number;
  updated_at: string;
};

export type AdminTeam = {
  id: string;
  name: string;
  code: string;
  status: 'pending' | 'approved' | 'hidden';
  members: number;
  created_at: string;
};

export async function adminListPandals(): Promise<AdminPandal[]> {
  const { data, error } = await supabase.rpc('admin_parikrama_pandals', { p_year: PARIKRAMA_YEAR });
  if (error) throw error;
  return ((data ?? []) as AdminPandal[]).map((d) => ({ ...d, lat: Number(d.lat), lng: Number(d.lng) }));
}

/** Adds a pandal (id null) or updates one. The server sets the ward from the pin. */
export async function adminSavePandal(
  id: string | null,
  nameEn: string,
  nameBn: string,
  lat: number,
  lng: number,
  active: boolean,
): Promise<string> {
  const { data, error } = await supabase.rpc('admin_parikrama_save_pandal', {
    p_id: id,
    p_year: PARIKRAMA_YEAR,
    p_name_en: nameEn,
    p_name_bn: nameBn,
    p_lat: lat,
    p_lng: lng,
    p_active: active,
  });
  if (error) throw error;
  return String(data);
}

export async function adminListTeams(): Promise<AdminTeam[]> {
  const { data, error } = await supabase.rpc('admin_parikrama_teams', { p_year: PARIKRAMA_YEAR });
  if (error) throw error;
  return ((data ?? []) as AdminTeam[]).map((t) => ({ ...t, members: Number(t.members) || 0 }));
}

export async function adminSetTeamStatus(teamId: string, status: AdminTeam['status']): Promise<void> {
  const { error } = await supabase.rpc('admin_parikrama_set_team_status', { p_team_id: teamId, p_status: status });
  if (error) throw error;
}

/** Dates as YYYY-MM-DD. */
export async function adminSetDates(joinsFrom: string, checkinsFrom: string, checkinsTo: string): Promise<void> {
  const { error } = await supabase.rpc('admin_parikrama_set_dates', {
    p_year: PARIKRAMA_YEAR,
    p_joins_from: joinsFrom,
    p_checkins_from: checkinsFrom,
    p_checkins_to: checkinsTo,
  });
  if (error) throw error;
}
