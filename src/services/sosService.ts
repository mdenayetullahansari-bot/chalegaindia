/**
 * Elder SOS. Needs supabase/migrations/20261222140000_elder_sos.sql.
 * Sending alerts the rest of the family circle by push notification.
 */
import { supabase } from '@/lib/supabase';

export type SosResult = { family: number; phones: number };

export type SosAlert = {
  id: string;
  name: string;
  isMe: boolean;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
};

export async function sendSos(pos: { lat: number; lng: number; accuracy: number | null } | null): Promise<SosResult> {
  const { data, error } = await supabase.rpc('send_sos_alert', {
    p_latitude: pos?.lat ?? null,
    p_longitude: pos?.lng ?? null,
    p_accuracy_m: pos?.accuracy ?? null,
  });
  if (error) throw error;
  const r = (data ?? {}) as Record<string, unknown>;
  return { family: Number(r.family) || 0, phones: Number(r.phones) || 0 };
}

export async function listFamilySos(): Promise<SosAlert[]> {
  const { data, error } = await supabase.rpc('get_family_sos_alerts');
  if (error) throw error;
  return ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: String(r.id),
    name: String(r.name ?? ''),
    isMe: r.is_me === true,
    latitude: typeof r.latitude === 'number' ? r.latitude : null,
    longitude: typeof r.longitude === 'number' ? r.longitude : null,
    createdAt: String(r.created_at ?? ''),
  }));
}

/** A Google Maps link for a point. */
export function mapLink(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}
