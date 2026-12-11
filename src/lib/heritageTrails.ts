/**
 * Heritage walking trails (daily-use plan, idea 10).
 *
 * Self-guided walks through old Kolkata. Each stop has a short story and a
 * map link; the person taps "I've been here" and finishes the trail for a
 * badge. Progress is kept on this phone under the signed-in user's id. The
 * app never reads location for this and gives no points, so nothing needs
 * checking on the server.
 *
 * Stories are in the language files (trails.*). Facts were taken from each
 * place's Wikipedia article in December 2026; keep them short and check any
 * change against a source.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { localUserId } from '@/lib/localUser';
import type { IconName } from '@/ui';

export type TrailKey = 'dalhousie' | 'collegeStreet' | 'northKolkata' | 'maidan';

export type StopKey =
  | 'writersBuilding'
  | 'lalDighi'
  | 'gpo'
  | 'stJohns'
  | 'presidency'
  | 'calcuttaUniversity'
  | 'boiPara'
  | 'coffeeHouse'
  | 'jorasanko'
  | 'marblePalace'
  | 'shobhabazar'
  | 'kumartuli'
  | 'shaheedMinar'
  | 'maidanGreen'
  | 'stPauls'
  | 'victoria';

export type Trail = {
  key: TrailKey;
  icon: IconName;
  /** In walking order. */
  stops: StopKey[];
};

export const TRAILS: Trail[] = [
  { key: 'dalhousie', icon: 'business', stops: ['writersBuilding', 'lalDighi', 'gpo', 'stJohns'] },
  { key: 'collegeStreet', icon: 'library', stops: ['presidency', 'calcuttaUniversity', 'boiPara', 'coffeeHouse'] },
  { key: 'northKolkata', icon: 'color-palette', stops: ['jorasanko', 'marblePalace', 'shobhabazar', 'kumartuli'] },
  { key: 'maidan', icon: 'leaf', stops: ['shaheedMinar', 'maidanGreen', 'stPauls', 'victoria'] },
];

/** What Google Maps searches for, always in English so the search finds it. */
const MAP_QUERY: Record<StopKey, string> = {
  writersBuilding: "Writers' Building, BBD Bagh",
  lalDighi: 'Lal Dighi, BBD Bagh',
  gpo: 'General Post Office, BBD Bagh',
  stJohns: "St. John's Church, Council House Street",
  presidency: 'Presidency University, College Street',
  calcuttaUniversity: 'University of Calcutta, College Street',
  boiPara: 'College Street book market',
  coffeeHouse: 'Indian Coffee House, College Street',
  jorasanko: 'Jorasanko Thakur Bari',
  marblePalace: 'Marble Palace, Muktaram Babu Street',
  shobhabazar: 'Shobhabazar Rajbari',
  kumartuli: 'Kumartuli',
  shaheedMinar: 'Shaheed Minar, Esplanade',
  maidanGreen: 'Maidan',
  stPauls: "St. Paul's Cathedral, Cathedral Road",
  victoria: 'Victoria Memorial',
};

/** Google Maps search for the stop, no API key needed. */
export const stopMapUrl = (stop: StopKey) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${MAP_QUERY[stop]}, Kolkata`)}`;

export const trailByKey = (key: string | undefined): Trail | undefined => TRAILS.find((x) => x.key === key);

/** Stops the person has marked as visited. */
export type TrailProgress = Partial<Record<StopKey, true>>;

/** Per account, or per phone when nobody is signed in (trails need no account). */
const storageKey = (userId: string | null) => `heritageTrails.v1.${userId ?? 'device'}`;

export async function loadTrailProgress(): Promise<TrailProgress> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(await localUserId()));
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as TrailProgress) : {};
  } catch (e) {
    console.log('Could not read trail progress:', e);
    return {};
  }
}

/** Marks or unmarks a stop and returns the new progress. */
export async function setStopVisited(stop: StopKey, visited: boolean): Promise<TrailProgress> {
  const progress = { ...(await loadTrailProgress()) };
  if (visited) progress[stop] = true;
  else delete progress[stop];
  try {
    await AsyncStorage.setItem(storageKey(await localUserId()), JSON.stringify(progress));
  } catch (e) {
    console.log('Could not save trail progress:', e);
  }
  return progress;
}

export const visitedCount = (trail: Trail, progress: TrailProgress) => trail.stops.filter((s) => progress[s]).length;

export const isTrailDone = (trail: Trail, progress: TrailProgress) => visitedCount(trail, progress) === trail.stops.length;
