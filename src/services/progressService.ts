/**
 * The new app flow's two summary calls: get_my_progress (Me: level, badges,
 * this month) and get_my_today (Today: picks and the live para strip).
 */
import { supabase } from '@/lib/supabase';

export const BADGE_KEYS = [
  'firstWalk',
  'week',
  'month20',
  'tenK',
  'laps10',
  'festival',
  'communityDay',
  'cause',
  'friends3',
  'shabash10',
  'family',
  'fitness',
] as const;
export type BadgeKey = (typeof BADGE_KEYS)[number];

export type MyProgress = {
  walkingDays: number;
  level: number;
  levelFrom: number;
  levelTo: number | null;
  bestRun: number;
  goal: number;
  today: string;
  month: { day: string; steps: number }[];
  badges: { key: BadgeKey; earned: boolean }[];
  ambassadorWard: number | null;
};

export type MyToday = {
  ward: number | null;
  goal: number;
  steps: number;
  battle: { ward: number; rank: number; avg: number; otherWard: number | null; otherAvg: number | null; leading: boolean } | null;
  event: { id: string; title: string; startsAt: string; venue: string; going: number; meGoing: boolean } | null;
  communityDay: { day: string; title: string; meetTime: string } | null;
  family: { name: string; steps: number; others: number } | null;
  festival: { id: string; title: string; endsOn: string; visited: boolean } | null;
  para: { walkingNow: number; walkedToday: number; friends: { name: string; steps: number; goalHit: boolean }[] };
  ambassadorWalk: { name: string; time: string; place: string; when: 'today' | 'tomorrow' } | null;
};

type Row = Record<string, unknown>;
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v ?? d) || d);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const obj = (v: unknown): Row | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : null);
const arr = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);

export async function getMyProgress(): Promise<MyProgress> {
  const { data, error } = await supabase.rpc('get_my_progress');
  if (error) throw error;
  const r = obj(data) ?? {};
  return {
    walkingDays: num(r.walking_days),
    level: Math.max(1, num(r.level, 1)),
    levelFrom: num(r.level_from),
    levelTo: r.level_to == null ? null : num(r.level_to),
    bestRun: num(r.best_run),
    goal: num(r.goal, 8000),
    today: str(r.today),
    month: arr(r.month).map((m) => ({ day: str(m.day), steps: num(m.steps) })),
    badges: arr(r.badges)
      .filter((b) => (BADGE_KEYS as readonly string[]).includes(str(b.key)))
      .map((b) => ({ key: str(b.key) as BadgeKey, earned: b.earned === true })),
    ambassadorWard: r.ambassador_ward == null ? null : num(r.ambassador_ward),
  };
}

export async function getMyToday(): Promise<MyToday> {
  const { data, error } = await supabase.rpc('get_my_today');
  if (error) throw error;
  const r = obj(data) ?? {};
  const b = obj(r.battle);
  const e = obj(r.event);
  const c = obj(r.community_day);
  const f = obj(r.family);
  const fw = obj(r.festival);
  const p = obj(r.para) ?? {};
  const aw = obj(r.ambassador_walk);
  return {
    ward: r.ward == null ? null : num(r.ward),
    goal: num(r.goal, 8000),
    steps: num(r.steps),
    battle: b
      ? {
          ward: num(b.ward),
          rank: num(b.rank),
          avg: num(b.avg),
          otherWard: b.other_ward == null ? null : num(b.other_ward),
          otherAvg: b.other_avg == null ? null : num(b.other_avg),
          leading: b.leading === true,
        }
      : null,
    event: e
      ? { id: str(e.id), title: str(e.title), startsAt: str(e.starts_at), venue: str(e.venue), going: num(e.going), meGoing: e.me_going === true }
      : null,
    communityDay: c ? { day: str(c.day), title: str(c.title), meetTime: str(c.meet_time) } : null,
    family: f ? { name: str(f.name), steps: num(f.steps), others: num(f.others) } : null,
    festival: fw ? { id: str(fw.id), title: str(fw.title), endsOn: str(fw.ends_on), visited: fw.visited === true } : null,
    para: {
      walkingNow: num(p.walking_now),
      walkedToday: num(p.walked_today),
      friends: arr(p.friends).map((x) => ({ name: str(x.name), steps: num(x.steps), goalHit: x.goal_hit === true })),
    },
    ambassadorWalk: aw
      ? { name: str(aw.name), time: str(aw.time), place: str(aw.place), when: aw.when === 'today' ? 'today' : 'tomorrow' }
      : null,
  };
}

export type MyWeek = {
  weekStart: string;
  weekEnd: string;
  complete: boolean;
  steps: number;
  km: number;
  daysWalked: number;
  goalDays: number;
  best: { day: string; steps: number } | null;
  prevSteps: number;
  ward: number | null;
  rank: number | null;
  prevRank: number | null;
  wardWalkers: number;
  wardRank: number | null;
  wards: number | null;
  shabash: number;
  laps: number;
};

/** Sunday: this week. Other days: last week (Monday to Sunday, IST). */
export async function getMyWeek(): Promise<MyWeek> {
  const { data, error } = await supabase.rpc('get_my_week');
  if (error) throw error;
  const r = obj(data) ?? {};
  const best = obj(r.best);
  const n = (v: unknown) => (v == null ? null : num(v));
  return {
    weekStart: str(r.week_start),
    weekEnd: str(r.week_end),
    complete: r.complete === true,
    steps: num(r.steps),
    km: num(r.km),
    daysWalked: num(r.days_walked),
    goalDays: num(r.goal_days),
    best: best ? { day: str(best.day), steps: num(best.steps) } : null,
    prevSteps: num(r.prev_steps),
    ward: n(r.ward),
    rank: n(r.rank),
    prevRank: n(r.prev_rank),
    wardWalkers: num(r.ward_walkers),
    wardRank: n(r.ward_rank),
    wards: n(r.wards),
    shabash: num(r.shabash),
    laps: num(r.laps),
  };
}
