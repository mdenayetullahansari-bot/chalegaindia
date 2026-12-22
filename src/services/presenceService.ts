/**
 * "Who's active" pings for the admin screen. Sent when the app opens or the
 * screen changes, at most once a minute per screen. Stores only the latest
 * time, screen path, platform and app version. Needs
 * supabase/migrations/20261222270000_who_is_active.sql.
 */
import { Platform } from 'react-native';
import Constants from 'expo-constants';

import { supabase } from '@/lib/supabase';

const MIN_GAP_MS = 60_000;
let lastScreen = '';
let lastAt = 0;

export async function touchPresence(screen: string): Promise<void> {
  const now = Date.now();
  if (screen === lastScreen && now - lastAt < MIN_GAP_MS) return;
  lastScreen = screen;
  lastAt = now;
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session || session.user.is_anonymous) return;
    await supabase.rpc('touch_my_presence', {
      p_screen: screen.slice(0, 80),
      p_platform: Platform.OS,
      p_version: Constants.expoConfig?.version ?? '',
    });
  } catch {
    // A missed ping only makes the admin view a little older.
  }
}

export type ActivePerson = {
  name: string | null;
  lastSeen: string;
  screen: string | null;
  platform: string | null;
  version: string | null;
  stepsToday: number | null;
  ward: number | null;
  ageGender: boolean;
  notifications: boolean;
};

export type ActiveSummary = {
  total: number;
  last5Min: number;
  lastHour: number;
  today: number;
  last7Days: number;
  last30Days: number;
  people: ActivePerson[];
};

export async function adminActiveUsers(): Promise<ActiveSummary> {
  const { data, error } = await supabase.rpc('admin_active_users');
  if (error) throw error;
  const r = (data ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => Number(v) || 0;
  const s = (v: unknown) => (typeof v === 'string' && v ? v : null);
  return {
    total: n(r.total),
    last5Min: n(r.last_5_min),
    lastHour: n(r.last_hour),
    today: n(r.today),
    last7Days: n(r.last_7_days),
    last30Days: n(r.last_30_days),
    people: (Array.isArray(r.people) ? (r.people as Record<string, unknown>[]) : []).map((p) => ({
      name: s(p.name),
      lastSeen: String(p.last_seen ?? ''),
      screen: s(p.screen),
      platform: s(p.platform),
      version: s(p.version),
      stepsToday: p.steps_today == null ? null : n(p.steps_today),
      ward: p.ward == null ? null : n(p.ward),
      ageGender: p.age_gender === true,
      notifications: p.notifications === true,
    })),
  };
}
