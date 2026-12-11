/** Words for a festival's dates and timing, in the app language. */
import type { Strings } from '@/lib/i18n';
import { dayMonth, timing, type Festival } from '@/lib/festivals';

export function festivalDates(t: Strings, festival: Festival): string {
  const a = dayMonth(festival.start);
  const b = dayMonth(festival.end);
  const m = t.dates.monthsShort;
  if (festival.start === festival.end) return t.festivals.date(a.day, m[a.month]);
  return t.festivals.range(a.day, m[a.month], b.day, m[b.month]);
}

/** "Today", "Tomorrow", "In 5 days" or, for a festival of several days that is on, "Day 2 of 5". */
export function festivalWhen(t: Strings, festival: Festival, today: string): string | null {
  const when = timing(festival, today);
  if (!when) return null;
  if (when.kind === 'now') return when.days > 1 ? t.festivals.dayOf(when.dayOf, when.days) : t.festivals.today;
  if (when.daysAway === 1) return t.festivals.tomorrow;
  return t.festivals.inDays(when.daysAway);
}
