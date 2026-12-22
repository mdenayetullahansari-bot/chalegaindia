/**
 * Ward vs ward: every ward against the others each month, automatically.
 * Needs supabase/migrations/20261222190000_ward_vs_ward.sql.
 */
import { supabase } from '@/lib/supabase';

export type WardRow = {
  wardId: number;
  wardNumber: number | null;
  walkers: number;
  totalSteps: number;
  avgDailySteps: number;
  rank: number | null;
  isMine: boolean;
};

export type WardTable = { monthStart: string; rows: WardRow[] };

/** `month` is any date in the month (YYYY-MM-DD); null means this month. */
export async function getWardVsWard(month: string | null): Promise<WardTable> {
  const { data, error } = await supabase.rpc('get_ward_vs_ward', { p_month: month });
  if (error) throw error;
  const raw = (data as Record<string, unknown>[] | null) ?? [];
  return {
    monthStart: typeof raw[0]?.month_start === 'string' ? (raw[0].month_start as string) : '',
    rows: raw.map((r) => ({
      wardId: Number(r.ward_id),
      wardNumber: r.ward_number == null ? null : Number(r.ward_number),
      walkers: Number(r.walkers) || 0,
      totalSteps: Number(r.total_steps) || 0,
      avgDailySteps: Number(r.avg_daily_steps) || 0,
      rank: r.rank == null ? null : Number(r.rank),
      isMine: r.is_mine === true,
    })),
  };
}

/** First day of last month, as YYYY-MM-DD. */
export function lastMonthDate(today = new Date()): string {
  const d = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}
