/**
 * Kolkata weather from Open-Meteo (free, no API key). Used by the
 * "Aaj Kolkata" card on Home. No user data is sent: the request contains
 * only the city's fixed coordinates.
 */
import { withTimeout } from '@/lib/withTimeout';

const KOLKATA = { lat: 22.5726, lng: 88.3639 };
const CACHE_MS = 30 * 60 * 1000;

export type WalkWindow = {
  /** Local hour, 0–23. */
  hour: number;
  /** true when the window is tomorrow morning rather than later today. */
  tomorrow: boolean;
  feelsLike: number;
  rainChance: number;
};

export type KolkataWeather = {
  temperature: number;
  feelsLike: number;
  humidity: number;
  /** Key into the translated condition names (t.aaj.conditions). */
  condition: WeatherCondition;
  icon: 'sunny' | 'partly-sunny' | 'cloudy' | 'rainy' | 'thunderstorm' | 'cloudy-night' | 'moon';
  rainChanceNext3h: number;
  heatWarning: boolean;
  bestWalk: WalkWindow | null;
  fetchedAt: number;
};

export type WeatherCondition =
  | 'clearSky'
  | 'clearNight'
  | 'partlyCloudy'
  | 'overcast'
  | 'foggy'
  | 'rain'
  | 'rainShowers'
  | 'thunderstorm'
  | 'cloudy';

let cache: KolkataWeather | null = null;

const describe = (code: number, isDay: boolean): Pick<KolkataWeather, 'condition' | 'icon'> => {
  if (code === 0) return { condition: isDay ? 'clearSky' : 'clearNight', icon: isDay ? 'sunny' : 'moon' };
  if (code <= 2) return { condition: 'partlyCloudy', icon: isDay ? 'partly-sunny' : 'cloudy-night' };
  if (code === 3) return { condition: 'overcast', icon: 'cloudy' };
  if (code === 45 || code === 48) return { condition: 'foggy', icon: 'cloudy' };
  if (code >= 51 && code <= 67) return { condition: 'rain', icon: 'rainy' };
  if (code >= 80 && code <= 82) return { condition: 'rainShowers', icon: 'rainy' };
  if (code >= 95) return { condition: 'thunderstorm', icon: 'thunderstorm' };
  return { condition: 'cloudy', icon: 'cloudy' };
};

/** A walk is comfortable when it feels 30°C or cooler with a low chance of rain. */
const COMFORTABLE_FEELS = 30;
const LOW_RAIN = 40;

/**
 * Pick when to walk:
 * 1. Now, if it is comfortable and within 5 am–9 pm.
 * 2. Otherwise the most comfortable remaining hour today (5 am–9 pm).
 * 3. Tomorrow morning (5–9 am) only when today's walking hours are over.
 */
const pickWalkWindow = (
  times: string[],
  feels: number[],
  rain: number[],
  now: Date,
): WalkWindow | null => {
  const todayKey = times[0]?.slice(0, 10);
  const currentHour = now.getHours();

  type Candidate = WalkWindow & { score: number };
  const toCandidate = (i: number, tomorrow: boolean): Candidate => {
    const f = feels.at(i) ?? 99;
    const r = rain.at(i) ?? 0;
    return {
      hour: Number(times[i].slice(11, 13)),
      tomorrow,
      feelsLike: Math.round(f),
      rainChance: Math.round(r),
      score: f + (r >= 50 ? 100 : r / 5),
    };
  };

  const today: Candidate[] = [];
  const tomorrowMorning: Candidate[] = [];
  times.forEach((t, i) => {
    const hour = Number(t.slice(11, 13));
    const isToday = t.slice(0, 10) === todayKey;
    if (isToday && hour >= Math.max(5, currentHour) && hour <= 21) today.push(toCandidate(i, false));
    if (!isToday && hour >= 5 && hour <= 9) tomorrowMorning.push(toCandidate(i, true));
  });

  const strip = ({ score: _score, ...w }: Candidate): WalkWindow => w;
  const best = (list: Candidate[]) =>
    list.reduce<Candidate | null>((a, c) => (!a || c.score < a.score ? c : a), null);

  const nowSlot = today.find((c) => c.hour === currentHour);
  if (nowSlot && nowSlot.feelsLike <= COMFORTABLE_FEELS && nowSlot.rainChance < LOW_RAIN) {
    return strip(nowSlot);
  }

  const laterToday = best(today);
  if (laterToday) return strip(laterToday);

  const tomorrow = best(tomorrowMorning);
  return tomorrow ? strip(tomorrow) : null;
};

export async function getKolkataWeather(force = false): Promise<KolkataWeather> {
  if (!force && cache && Date.now() - cache.fetchedAt < CACHE_MS) return cache;

  const url =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${KOLKATA.lat}&longitude=${KOLKATA.lng}` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day' +
    '&hourly=apparent_temperature,precipitation_probability' +
    '&forecast_days=2&timezone=Asia%2FKolkata';

  const response = await withTimeout(fetch(url), 15000, 'Weather');
  if (!response.ok) throw new Error(`Weather service returned ${response.status}`);
  const json = await response.json();

  const current = json?.current ?? {};
  const times: string[] = json?.hourly?.time ?? [];
  const feels: number[] = json?.hourly?.apparent_temperature ?? [];
  const rain: number[] = json?.hourly?.precipitation_probability ?? [];
  const now = new Date();

  const nowIndex = Math.max(
    0,
    times.findIndex((t) => Number(t.slice(11, 13)) === now.getHours()),
  );
  const rainChanceNext3h = Math.round(Math.max(0, ...rain.slice(nowIndex, nowIndex + 3)));

  const feelsLike = Math.round(Number(current.apparent_temperature) || 0);
  const result: KolkataWeather = {
    temperature: Math.round(Number(current.temperature_2m) || 0),
    feelsLike,
    humidity: Math.round(Number(current.relative_humidity_2m) || 0),
    ...describe(Number(current.weather_code) || 0, current.is_day !== 0),
    rainChanceNext3h,
    heatWarning: feelsLike >= 40,
    bestWalk: pickWalkWindow(times, feels, rain, now),
    fetchedAt: Date.now(),
  };

  cache = result;
  return result;
}

export const formatHour = (hour: number): string => {
  const suffix = hour < 12 ? 'am' : 'pm';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h} ${suffix}`;
};
