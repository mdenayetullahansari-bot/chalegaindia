/**
 * Recorded walks with GPS.
 *
 * While a walk is recording, Android shows a "Chalega walk" notification and
 * the phone's location updates arrive in WALK_TASK, even with the screen off.
 * Each fix adds to the distance; fixes inside the chosen maidan also add to
 * "inside" metres, from which the server counts laps. Without background
 * permission, the walk records only while Chalega is open on screen.
 *
 * The route itself never leaves the phone: only the start and end time,
 * total distance and distance inside the maidan are saved.
 *
 * Needs supabase/migrations/20261222120000_recorded_walks_and_legends.sql.
 * This file must be imported at startup (app/_layout.tsx) so the task exists
 * when Android delivers locations.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

export const WALK_TASK = 'chalega-walk-recorder';
const STATE_KEY = 'walk.recording.v1';
const DISCLOSURE_KEY = 'walk.locationDisclosure.v1';

/** Fixes less accurate than this are skipped. */
const MAX_ACCURACY_M = 35;
/** Faster than this (about 14 km/h) is a GPS jump or a vehicle, not walking. */
const MAX_SPEED_MS = 4;

export type WalkPlace = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusM: number;
  lapM: number;
};

export type RecordingState = {
  startedAt: string;
  place: WalkPlace | null;
  distanceM: number;
  insideM: number;
  lastLat: number | null;
  lastLng: number | null;
  lastTime: number | null;
  /** 'background' with the notification, or 'screen' while the app is open. */
  mode: 'background' | 'screen';
  /** Set when Stop was tapped, so a retry after a network error keeps the real end time. */
  endedAt?: string;
};

export type SavedWalk = {
  distanceM: number;
  durationS: number;
  laps: number;
  countsForLegend: boolean;
  placeName: string | null;
};

/** Metres between two points (haversine). */
export function metresBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
}

export async function readRecording(): Promise<RecordingState | null> {
  try {
    const raw = await AsyncStorage.getItem(STATE_KEY);
    return raw ? (JSON.parse(raw) as RecordingState) : null;
  } catch {
    return null;
  }
}

async function writeRecording(state: RecordingState | null): Promise<void> {
  if (state) await AsyncStorage.setItem(STATE_KEY, JSON.stringify(state));
  else await AsyncStorage.removeItem(STATE_KEY);
}

/** Adds GPS fixes to the walk in progress. Used by the task and the screen watcher. */
async function addFixes(locations: Location.LocationObject[]): Promise<void> {
  const state = await readRecording();
  if (!state || state.endedAt) return;
  for (const loc of locations) {
    const { latitude, longitude, accuracy } = loc.coords;
    if (accuracy != null && accuracy > MAX_ACCURACY_M) continue;
    const time = loc.timestamp;
    if (state.lastLat !== null && state.lastLng !== null && state.lastTime !== null) {
      if (time <= state.lastTime) continue;
      const d = metresBetween(state.lastLat, state.lastLng, latitude, longitude);
      const speed = d / ((time - state.lastTime) / 1000);
      if (speed <= MAX_SPEED_MS) {
        state.distanceM += d;
        const p = state.place;
        if (
          p &&
          metresBetween(p.latitude, p.longitude, latitude, longitude) <= p.radiusM &&
          metresBetween(p.latitude, p.longitude, state.lastLat, state.lastLng) <= p.radiusM
        ) {
          state.insideM += d;
        }
      }
    }
    state.lastLat = latitude;
    state.lastLng = longitude;
    state.lastTime = time;
  }
  await writeRecording(state);
}

if (Platform.OS !== 'web') TaskManager.defineTask(WALK_TASK, async ({ data, error }) => {
  if (error) {
    console.warn('[WALK RECORDER]', error.message);
    return;
  }
  const locations = (data as { locations?: Location.LocationObject[] } | null)?.locations ?? [];
  try {
    await addFixes(locations);
  } catch (e) {
    console.warn('[WALK RECORDER] Could not add fixes:', e);
  }
});

export async function hasAcceptedWalkDisclosure(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(DISCLOSURE_KEY)) === 'accepted';
  } catch {
    return false;
  }
}

export async function acceptWalkDisclosure(): Promise<void> {
  await AsyncStorage.setItem(DISCLOSURE_KEY, 'accepted');
}

let screenWatcher: Location.LocationSubscription | null = null;

/** The active maidan that contains this point (with a 50 m margin), if any. */
export function placeAt(places: WalkPlace[], lat: number, lng: number): WalkPlace | null {
  let best: WalkPlace | null = null;
  let bestD = Infinity;
  for (const p of places) {
    const d = metresBetween(p.latitude, p.longitude, lat, lng);
    if (d <= p.radiusM + 50 && d < bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

/** Where the phone is now, or null without permission or a fix. */
export async function currentPosition(): Promise<{ lat: number; lng: number } | null> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) return null;
  try {
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    return null;
  }
}

/**
 * Starts recording. Throws 'no_permission' when location is refused. Call
 * only after the person accepted the in-app disclosure.
 */
export async function startRecording(place: WalkPlace | null): Promise<RecordingState['mode']> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) throw new Error('no_permission');

  let mode: RecordingState['mode'] = 'screen';
  if (Platform.OS === 'android') {
    const bg = await Location.requestBackgroundPermissionsAsync().catch(() => null);
    if (bg?.granted) mode = 'background';
  }

  await writeRecording({
    startedAt: new Date().toISOString(),
    place,
    distanceM: 0,
    insideM: 0,
    lastLat: null,
    lastLng: null,
    lastTime: null,
    mode,
  });

  if (mode === 'background') {
    await Location.startLocationUpdatesAsync(WALK_TASK, {
      accuracy: Location.Accuracy.BestForNavigation,
      timeInterval: 3000,
      distanceInterval: 5,
      pausesUpdatesAutomatically: false,
      activityType: Location.ActivityType.Fitness,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'Chalega walk',
        notificationBody: 'Recording your walk. Open Chalega to stop.',
        notificationColor: '#06C7A5',
        killServiceOnDestroy: false,
      },
    });
  } else {
    await resumeScreenWatcher();
  }
  return mode;
}

/** For 'screen' mode: (re)start the watcher when the record screen opens. */
export async function resumeScreenWatcher(): Promise<void> {
  const state = await readRecording();
  if (!state || state.mode !== 'screen' || screenWatcher) return;
  screenWatcher = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 3000, distanceInterval: 5 },
    (loc) => {
      void addFixes([loc]);
    },
  );
}

async function stopUpdates(): Promise<void> {
  try {
    screenWatcher?.remove();
  } catch {
    // already removed
  }
  screenWatcher = null;
  try {
    if (await Location.hasStartedLocationUpdatesAsync(WALK_TASK)) {
      await Location.stopLocationUpdatesAsync(WALK_TASK);
    }
  } catch (e) {
    console.warn('[WALK RECORDER] Could not stop updates:', e);
  }
}

/** Throws away the walk in progress without saving it. */
export async function discardRecording(): Promise<void> {
  await stopUpdates();
  await writeRecording(null);
}

/**
 * Stops and saves the walk. Returns null if it was too short to save (under
 * a minute). On a network error the walk stays on the phone to try again.
 */
export async function stopAndSaveRecording(): Promise<SavedWalk | null> {
  await stopUpdates();
  const state = await readRecording();
  if (!state) return null;
  const endedAt = state.endedAt ? new Date(state.endedAt) : new Date();
  if (!state.endedAt) {
    state.endedAt = endedAt.toISOString();
    await writeRecording(state);
  }
  const durationS = Math.round((endedAt.getTime() - new Date(state.startedAt).getTime()) / 1000);
  if (durationS < 60) {
    await writeRecording(null);
    return null;
  }
  const { data, error } = await supabase.rpc('save_recorded_walk', {
    p_started_at: state.startedAt,
    p_ended_at: endedAt.toISOString(),
    p_distance_m: Math.round(state.distanceM),
    p_inside_m: Math.round(state.insideM),
    p_place_id: state.place?.id ?? null,
  });
  if (error) throw error;
  await writeRecording(null);
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    distanceM: Math.round(state.distanceM),
    durationS,
    laps: Number(r.laps) || 0,
    countsForLegend: r.counts_for_legend === true,
    placeName: state.place?.name ?? null,
  };
}
