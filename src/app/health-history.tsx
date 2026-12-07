import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Share, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FEATURES } from '@/lib/features';
import { useT, type Strings } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { compareWeeks, headline, reportText } from '@/lib/health/weeklyReport';
import type { ReportRow, Trend, WeekData } from '@/lib/health/weeklyReport';
import { listMyMeasurements } from '@/services/healthProfileService';
import { listMySleep } from '@/services/sleepLogService';
import {
  confirmDeleteHealthCheckin,
  deleteMyHealthCheckin,
  showHealthCheckinDeleteError,
} from '@/services/healthCheckinService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  Stat,
  colors,
  palette,
  radius,
  space,
  touch,
} from '@/ui';
import type { IconName } from '@/ui';

/**
 * Health history — the last 7 days of the user's own check-ins and steps.
 * Uses the same tables as Home and the daily check-in. A check-in can be
 * deleted from the Mood & sleep list (own rows only; points already earned stay).
 *
 * Weekly report: the same numbers compared with the 7 days before, plus
 * sleep-log nights and blood pressure readings when there are any
 * (src/lib/health/weeklyReport.ts). It can be shared as text through the
 * phone's share sheet; nothing is sent unless the user picks an app.
 */

type CheckIn = {
  checkin_date: string;
  mood: string;
  water: number;
  activity: string;
  sleep: string;
  health_score: number | null;
};

type Day = {
  key: string;
  /** Day of the week, 0 = Sunday. */
  dow: number;
  isToday: boolean;
  steps: number;
  checkIn: CheckIn | null;
};

const toKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type HistoryWords = Strings['history'];

/** "2026-12-04" → "4 Dec" (month names from t.dates). */
const shortDate = (key: string, months: string[]) => {
  const [, m, d] = key.split('-').map(Number);
  return `${d} ${months[m - 1]}`;
};

const TREND: Record<Trend, { icon: IconName; color: string }> = {
  better: { icon: 'checkmark-circle', color: colors.success },
  worse: { icon: 'alert-circle', color: colors.warning },
  same: { icon: 'remove', color: colors.textMuted },
};

// Stored check-in values (see daily-health-checkin.tsx); labels come from t.history.
const MOOD = (w: HistoryWords): Record<string, { label: string; emoji: string; level: number }> => ({
  great: { label: w.moods.great, emoji: '😄', level: 4 },
  good: { label: w.moods.good, emoji: '🙂', level: 3 },
  okay: { label: w.moods.okay, emoji: '😐', level: 2 },
  care: { label: w.moods.care, emoji: '💙', level: 1 },
});
const SLEEP = (w: HistoryWords): Record<string, { label: string; level: number }> => ({
  good: { label: w.sleeps.good, level: 3 },
  okay: { label: w.sleeps.okay, level: 2 },
  'not-enough': { label: w.sleeps.notEnough, level: 1 },
});
const ACTIVITY = (w: HistoryWords): Record<string, string> => ({
  walked: w.activities.walked,
  movement: w.activities.movement,
  'not-yet': w.activities.notYet,
});

export default function HealthHistoryScreen() {
  const router = useRouter();
  const t = useT();
  const w = t.history;
  const moodLabels = MOOD(w);
  const sleepLabels = SLEEP(w);
  const activityLabels = ACTIVITY(w);
  /** Short weekday name, e.g. "Mon". */
  const dayName = (d: Day) => t.dates.weekdaysShort[d.dow];
  const [days, setDays] = useState<Day[]>([]);
  // The 7 days before `days`, plus optional extras for the weekly report.
  const [prevDays, setPrevDays] = useState<Day[]>([]);
  const [sleepByDate, setSleepByDate] = useState<Map<string, number>>(new Map());
  const [bpReadings, setBpReadings] = useState<{ date: string; systolic: number; diastolic: number }[]>([]);
  const [goal, setGoal] = useState(4000);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'signedOut'>('loading');
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError && userError.name !== 'AuthSessionMissingError') throw userError;
      if (!user) {
        setStatus('signedOut');
        return;
      }

      const today = new Date();
      const start = new Date();
      start.setDate(today.getDate() - 13);

      // Extras for the weekly report; the screen works without them.
      void Promise.allSettled([
        FEATURES.sleepLog ? listMySleep(14) : Promise.resolve([]),
        listMyMeasurements(60),
      ]).then(([nights, readings]) => {
        setSleepByDate(
          new Map(nights.status === 'fulfilled' ? nights.value.map((n) => [n.woke_on, n.minutes] as const) : []),
        );
        setBpReadings(
          readings.status === 'fulfilled'
            ? readings.value
                .filter((r) => r.systolic_bp != null && r.diastolic_bp != null)
                .map((r) => ({ date: toKey(new Date(r.measured_at)), systolic: r.systolic_bp!, diastolic: r.diastolic_bp! }))
            : [],
        );
      });

      const [checkins, steps, profile] = await Promise.all([
        supabase
          .from('daily_health_checkins')
          .select('checkin_date, mood, water, activity, sleep, health_score')
          .eq('user_id', user.id)
          .gte('checkin_date', toKey(start))
          .lte('checkin_date', toKey(today)),
        supabase
          .from('daily_steps')
          .select('step_date, steps')
          .eq('user_id', user.id)
          .gte('step_date', toKey(start))
          .lte('step_date', toKey(today)),
        supabase.from('profiles').select('daily_step_goal').eq('id', user.id).maybeSingle(),
      ]);

      if (checkins.error) throw checkins.error;
      if (steps.error) throw steps.error;

      const byDateCheckin = new Map<string, CheckIn>();
      for (const c of (checkins.data ?? []) as CheckIn[]) byDateCheckin.set(c.checkin_date, c);
      const byDateSteps = new Map<string, number>();
      for (const s of steps.data ?? []) byDateSteps.set(s.step_date, Math.max(0, Number(s.steps) || 0));

      const g = profile.data?.daily_step_goal;
      setGoal(typeof g === 'number' && g > 0 ? g : 4000);

      const list: Day[] = [];
      for (let i = 13; i >= 0; i -= 1) {
        const d = new Date();
        d.setDate(today.getDate() - i);
        const key = toKey(d);
        list.push({
          key,
          dow: d.getDay(),
          isToday: i === 0,
          steps: byDateSteps.get(key) ?? 0,
          checkIn: byDateCheckin.get(key) ?? null,
        });
      }
      setPrevDays(list.slice(0, 7));
      setDays(list.slice(7));
      setStatus('ready');
    } catch (error) {
      console.log('Health history load error:', error);
      setStatus('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const deleteCheckIn = useCallback(
    (day: Day) => {
      if (!day.checkIn || deletingKey) return;
      confirmDeleteHealthCheckin({
        isToday: day.isToday,
        dayLabel: t.dates.weekdays[day.dow],
        onConfirm: async () => {
          setDeletingKey(day.key);
          try {
            await deleteMyHealthCheckin(day.key);
            setDays((prev) => prev.map((d) => (d.key === day.key ? { ...d, checkIn: null } : d)));
          } catch (error) {
            console.log('Health check-in delete error:', error);
            showHealthCheckinDeleteError(error);
          } finally {
            setDeletingKey(null);
          }
        },
      });
    },
    [deletingKey, t],
  );

  const summary = useMemo(() => {
    const withCheckIn = days.filter((d) => d.checkIn);
    const scores = withCheckIn
      .map((d) => d.checkIn?.health_score)
      .filter((s): s is number => typeof s === 'number');
    const water = withCheckIn.map((d) => Number(d.checkIn?.water) || 0);
    const goodSleep = withCheckIn.filter((d) => d.checkIn?.sleep === 'good').length;
    const goodMood = withCheckIn.filter((d) => ['great', 'good'].includes(d.checkIn?.mood ?? '')).length;
    const totalSteps = days.reduce((s, d) => s + d.steps, 0);
    const goalDays = days.filter((d) => d.steps >= goal).length;
    return {
      checkIns: withCheckIn.length,
      avgScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
      avgWater: water.length ? Math.round((water.reduce((a, b) => a + b, 0) / water.length) * 10) / 10 : null,
      goodSleep,
      goodMood,
      totalSteps,
      goalDays,
    };
  }, [days, goal]);

  /** One gentle, data-driven suggestion — never a diagnosis. */
  const insight = useMemo((): { icon: IconName; text: string } | null => {
    if (status !== 'ready') return null;
    if (summary.checkIns === 0) {
      return { icon: 'heart-outline', text: w.insightStart };
    }
    if (summary.checkIns >= 3 && summary.goodSleep / summary.checkIns < 0.5) {
      return {
        icon: 'moon-outline',
        text: w.insightSleep,
      };
    }
    if (summary.avgWater !== null && summary.avgWater < 6) {
      return {
        icon: 'water-outline',
        text: w.insightWater(summary.avgWater),
      };
    }
    if (summary.goalDays <= 2) {
      return {
        icon: 'walk-outline',
        text: w.insightSteps(summary.goalDays),
      };
    }
    return { icon: 'sparkles-outline', text: w.insightSteady };
  }, [status, summary, w]);

  const report = useMemo((): ReportRow[] => {
    if (days.length !== 7 || prevDays.length !== 7) return [];
    const week = (ds: Day[]): WeekData => {
      const keys = new Set(ds.map((d) => d.key));
      return {
        steps: ds.map((d) => d.steps),
        stepGoal: goal,
        checkIns: ds
          .filter((d) => d.checkIn)
          .map((d) => ({
            mood: d.checkIn!.mood,
            water: Number(d.checkIn!.water) || 0,
            sleep: d.checkIn!.sleep,
            score: typeof d.checkIn!.health_score === 'number' ? d.checkIn!.health_score : null,
          })),
        sleepMinutes: ds.map((d) => sleepByDate.get(d.key)).filter((m): m is number => typeof m === 'number'),
        bp: bpReadings.filter((r) => keys.has(r.date)),
      };
    };
    return compareWeeks(week(days), week(prevDays), t.report);
  }, [days, prevDays, goal, sleepByDate, bpReadings, t]);

  const range =
    days.length === 7
      ? `${shortDate(days[0].key, t.dates.monthsShort)} – ${shortDate(days[6].key, t.dates.monthsShort)}`
      : '';

  const shareReport = () => {
    Share.share({ message: reportText(report, range, t.report) }).catch((error) => console.log('Share failed:', error));
  };

  const header = <ScreenHeader title={w.header} subtitle={w.headerSub} fallbackHref="/explore" />;

  if (status === 'loading' && days.length === 0) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title={w.signInTitle}
            message={w.signInBody}
            actionLabel={w.signIn}
            onAction={() => router.replace('/auth')}
          />
        </Card>
      </Screen>
    );
  }

  if (status === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={w.errorTitle} message={w.errorBody} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const maxSteps = Math.max(goal, ...days.map((d) => d.steps));

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={false} onRefresh={load}>
      {/* Summary */}
      <View style={styles.statRow}>
        <Stat label={w.checkIns} icon="checkmark-circle" tone="success" value={`${summary.checkIns}/7`} />
        <Stat
          label={w.avgScore}
          icon="heart"
          tone="danger"
          value={summary.avgScore === null ? '—' : String(summary.avgScore)}
          hint={w.outOf100}
        />
        <Stat
          label={w.avgWater}
          icon="water"
          tone="info"
          value={summary.avgWater === null ? '—' : String(summary.avgWater)}
          hint={w.glassesDay}
        />
      </View>

      {insight ? (
        <Card variant="muted" style={styles.mt12}>
          <View style={styles.row}>
            <Ionicons name={insight.icon} size={20} color={colors.textMuted} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              {insight.text}
            </AppText>
          </View>
        </Card>
      ) : null}

      {/* Weekly report */}
      {report.length > 0 ? (
        <>
          <SectionHeader title={w.compared} actionLabel={w.share} onAction={shareReport} />
          <Card padded={false}>
            <View style={styles.reportHead}>
              <AppText variant="bodyStrong">{headline(report, t.report)}</AppText>
              <AppText variant="caption" tone="muted">
                {w.vsBefore(range)}
              </AppText>
            </View>
            {/* Rows with no data in either week only add noise. */}
            {report.filter((r) => r.value !== '—' || r.previous !== null).map((r) => (
              <View
                key={r.id}
                style={[styles.reportRow, styles.divider]}
                accessible
                accessibilityLabel={`${r.label}: ${r.value}${r.previous ? `, ${w.lastWeekA11y(r.previous)}` : ''}${r.trend ? `, ${w.trend[r.trend]}` : ''}`}
              >
                <View style={styles.flex}>
                  <AppText variant="caption" tone="muted">
                    {r.label}
                  </AppText>
                  <AppText variant="bodyStrong" style={styles.tabular}>
                    {r.value}
                  </AppText>
                </View>
                <View style={styles.reportRight}>
                  {r.trend ? (
                    <View style={styles.trend}>
                      <Ionicons name={TREND[r.trend].icon} size={16} color={TREND[r.trend].color} />
                      <AppText variant="caption" style={[styles.bold, { color: TREND[r.trend].color }]}>
                        {w.trend[r.trend]}
                      </AppText>
                    </View>
                  ) : null}
                  <AppText variant="caption" tone="subtle" style={styles.tabular}>
                    {r.previous ? w.lastWeek(r.previous) : w.noLastWeek}
                  </AppText>
                </View>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {/* Steps chart */}
      <SectionHeader title={w.steps} />
      <Card>
        <View style={styles.rowBetween}>
          <AppText variant="metricSm" style={styles.tabular}>
            {summary.totalSteps.toLocaleString('en-IN')}
          </AppText>
          <AppText variant="caption" tone="muted">
            {w.goalMet(summary.goalDays)}
          </AppText>
        </View>
        <View style={styles.chart}>
          {days.map((d) => {
            const h = d.steps > 0 ? Math.max((d.steps / maxSteps) * 100, 6) : 2;
            return (
              <View key={d.key} style={styles.barCol} accessible accessibilityLabel={w.stepsA11y(dayName(d), d.steps)}>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.bar,
                      {
                        height: `${h}%`,
                        backgroundColor: d.steps >= goal ? colors.success : d.isToday ? colors.primary : palette.lineStrong,
                      },
                    ]}
                  />
                </View>
                <AppText variant="caption" tone={d.isToday ? 'primary' : 'subtle'} style={d.isToday ? styles.bold : undefined}>
                  {t.dates.weekdayInitials[d.dow]}
                </AppText>
              </View>
            );
          })}
        </View>
      </Card>

      {/* Mood and sleep grid */}
      <SectionHeader title={w.moodSleep} />
      <Card padded={false}>
        <View style={[styles.gridRow, styles.gridHead]}>
          <AppText variant="caption" tone="muted" style={styles.dayCol}>
            {w.day}
          </AppText>
          <AppText variant="caption" tone="muted" style={styles.flex}>
            {w.mood}
          </AppText>
          <AppText variant="caption" tone="muted" style={styles.flex}>
            {w.sleep}
          </AppText>
          <AppText variant="caption" tone="muted" style={styles.waterCol}>
            {w.water}
          </AppText>
          <View style={styles.deleteCol} />
        </View>
        {[...days].reverse().map((d) => {
          const c = d.checkIn;
          const mood = c ? moodLabels[c.mood] : null;
          const sleep = c ? sleepLabels[c.sleep] : null;
          return (
            <View key={d.key} style={[styles.gridRow, styles.divider]}>
              <AppText variant="caption" style={[styles.dayCol, d.isToday && styles.bold]}>
                {d.isToday ? w.today : dayName(d)}
              </AppText>
              {c ? (
                <>
                  <AppText variant="caption" style={styles.flex} numberOfLines={1}>
                    {mood ? `${mood.emoji} ${mood.label}` : c.mood}
                  </AppText>
                  <View style={[styles.flex, styles.sleepCell]}>
                    <View style={styles.dots}>
                      {[1, 2, 3].map((n) => (
                        <View
                          key={n}
                          style={[
                            styles.dot,
                            { backgroundColor: sleep && n <= sleep.level ? colors.info : colors.surfaceMuted },
                          ]}
                        />
                      ))}
                    </View>
                    <AppText variant="caption" tone="muted" numberOfLines={1}>
                      {sleep?.label ?? c.sleep}
                    </AppText>
                  </View>
                  <AppText variant="caption" style={[styles.waterCol, styles.tabular]}>
                    {c.water}/8
                  </AppText>
                  <Pressable
                    onPress={() => deleteCheckIn(d)}
                    disabled={deletingKey !== null}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={w.deleteA11y(d.isToday ? w.todayLower : t.dates.weekdays[d.dow])}
                    accessibilityState={{ disabled: deletingKey !== null, busy: deletingKey === d.key }}
                    style={({ pressed }) => [styles.deleteCol, styles.deleteBtn, pressed && styles.pressed]}
                  >
                    {deletingKey === d.key ? (
                      <ActivityIndicator size="small" color={colors.danger} />
                    ) : (
                      <Ionicons name="trash-outline" size={18} color={deletingKey ? colors.textSubtle : colors.danger} />
                    )}
                  </Pressable>
                </>
              ) : (
                <AppText variant="caption" tone="subtle" style={styles.flex}>
                  {d.isToday ? w.noCheckInYet : w.noCheckIn}
                </AppText>
              )}
            </View>
          );
        })}
      </Card>

      {/* Activity */}
      {summary.checkIns > 0 ? (
        <AppText variant="caption" tone="muted" style={styles.mt12}>
          {w.activityReported}{' '}
          {days
            .filter((d) => d.checkIn)
            .map((d) => `${d.isToday ? w.today : dayName(d)} – ${activityLabels[d.checkIn!.activity] ?? d.checkIn!.activity}`)
            .join(' · ')}
        </AppText>
      ) : null}

      {!days[6]?.checkIn ? (
        <Button
          label={w.doCheckIn}
          icon="heart"
          fullWidth
          onPress={() => router.push('/daily-health-checkin')}
          style={styles.mt16}
        />
      ) : null}

      <AppText variant="caption" tone="subtle" align="center" style={styles.note}>
        {w.note}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowBetween: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  statRow: { flexDirection: 'row', gap: space.sm },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, height: 130, marginTop: space.lg },
  barCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: '70%', maxWidth: 28, borderRadius: radius.sm },
  gridRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.md },
  gridHead: { paddingVertical: space.sm, backgroundColor: colors.surfaceMuted },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  dayCol: { width: 48 },
  waterCol: { width: 40, textAlign: 'right' },
  deleteCol: { width: 32 },
  deleteBtn: { minHeight: touch.min - 16, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  sleepCell: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dots: { flexDirection: 'row', gap: 2 },
  dot: { width: 6, height: 12, borderRadius: 2 },
  note: { marginTop: space.xl },
  reportHead: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: 2 },
  reportRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  reportRight: { alignItems: 'flex-end', gap: 2 },
  trend: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
