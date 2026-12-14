/**
 * Kolkata festival calendar (daily-use plan, idea 6).
 *
 * A fixed list of the city's festivals with a walking or community idea for
 * each. Home shows the next one as it comes close; More → Festivals shows the
 * year. Nothing here is stored or sent anywhere.
 *
 * Sources (check each year and add the next year's dates by December):
 * - Government of West Bengal, Finance (Audit) Department, Notification
 *   No. 4418-F(P2) of 03.12.2026: holidays for 2027.
 * - Publishers & Booksellers Guild: 50th International Kolkata Book Fair,
 *   22 January – 3 February 2027, Boi Mela Prangan, Central Park, Salt Lake
 *   (announced December 2026).
 * Eid dates follow the moon and can move by a day; the screen says so.
 */
import type { IconName } from '@/ui';
import { FEATURES } from '@/lib/features';

export type FestivalKey =
  | 'christmas'
  | 'newYear'
  | 'bookFair'
  | 'saraswatiPuja'
  | 'eidUlFitr'
  | 'dolJatra'
  | 'nababarsha'
  | 'eidUzZoha'
  | 'rathYatra'
  | 'mahalaya'
  | 'durgaPuja'
  | 'lakshmiPuja'
  | 'kaliPuja'
  | 'chhatPuja';

/** Where the festival's button goes: features the app already has. */
export type FestivalAction = 'walk' | 'events' | 'walkGroups' | 'homeKitchens' | 'bazaar' | 'challenges';

export const FESTIVAL_ROUTES: Record<FestivalAction, string> = {
  walk: '/walking',
  events: '/events',
  walkGroups: '/walk-groups',
  homeKitchens: '/home-kitchens',
  bazaar: '/bazaar-prices',
  challenges: '/challenges',
};

/** The festival's button, with Home Kitchens swapped for Events while shopping is off. */
export const festivalAction = (festival: { action: FestivalAction }): FestivalAction =>
  festival.action === 'homeKitchens' && !FEATURES.shopping ? 'events' : festival.action;

export type Festival = {
  /** Unique per entry: key + year. */
  id: string;
  key: FestivalKey;
  /** First and last day, YYYY-MM-DD, Kolkata dates. Same day for one-day festivals. */
  start: string;
  end: string;
  icon: IconName;
  action: FestivalAction;
  /** The date follows the moon and may move by a day. */
  moonDate?: boolean;
};

const f = (key: FestivalKey, start: string, end: string, icon: IconName, action: FestivalAction, moonDate = false): Festival => ({
  id: `${key}-${start.slice(0, 4)}`,
  key,
  start,
  end,
  icon,
  action,
  moonDate,
});

/** In date order. */
export const FESTIVALS: Festival[] = [
  f('christmas', '2026-12-25', '2026-12-25', 'star', 'walkGroups'),
  f('newYear', '2027-01-01', '2027-01-01', 'sparkles', 'challenges'),
  f('bookFair', '2027-01-22', '2027-02-03', 'book', 'walk'),
  f('saraswatiPuja', '2027-02-11', '2027-02-11', 'musical-notes', 'events'),
  f('eidUlFitr', '2027-03-10', '2027-03-10', 'moon', 'homeKitchens', true),
  f('dolJatra', '2027-03-22', '2027-03-23', 'color-palette', 'walkGroups'),
  f('nababarsha', '2027-04-15', '2027-04-15', 'sunny', 'bazaar'),
  f('eidUzZoha', '2027-05-17', '2027-05-17', 'moon', 'homeKitchens', true),
  f('rathYatra', '2027-07-05', '2027-07-05', 'people', 'events'),
  f('mahalaya', '2027-09-29', '2027-09-29', 'radio', 'walk'),
  f('durgaPuja', '2027-10-05', '2027-10-09', 'flower', 'walkGroups'),
  f('lakshmiPuja', '2027-10-15', '2027-10-15', 'home', 'bazaar'),
  f('kaliPuja', '2027-10-28', '2027-10-28', 'bonfire', 'walk'),
  f('chhatPuja', '2027-11-04', '2027-11-04', 'water', 'events'),
  f('christmas', '2027-12-25', '2027-12-25', 'star', 'walkGroups'),
];

/** Today's date in Kolkata, YYYY-MM-DD. */
export const kolkataToday = (now: Date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  const ms = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(to) - ms(from)) / 86400000);
}

export type FestivalTiming =
  | { kind: 'now'; dayOf: number; days: number }
  | { kind: 'soon'; daysAway: number };

export function timing(festival: Festival, today: string): FestivalTiming | null {
  if (today > festival.end) return null;
  if (today >= festival.start) {
    return { kind: 'now', dayOf: daysBetween(festival.start, today) + 1, days: daysBetween(festival.start, festival.end) + 1 };
  }
  return { kind: 'soon', daysAway: daysBetween(today, festival.start) };
}

/** Festivals not yet over, soonest first. */
export const upcomingFestivals = (today: string = kolkataToday()): Festival[] =>
  FESTIVALS.filter((x) => x.end >= today);

/** Home shows a festival from this many days before it starts. */
export const HOME_LEAD_DAYS = 14;

/** The festival to show on Home today, if any: one that is on, or starts within HOME_LEAD_DAYS. */
export function festivalForHome(today: string = kolkataToday()): Festival | null {
  const next = upcomingFestivals(today)[0];
  if (!next) return null;
  const when = timing(next, today);
  if (!when) return null;
  return when.kind === 'now' || when.daysAway <= HOME_LEAD_DAYS ? next : null;
}

/** Day and month numbers of a YYYY-MM-DD date, for the language files to word. */
export const dayMonth = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number);
  return { day: d, month: m - 1 };
};
