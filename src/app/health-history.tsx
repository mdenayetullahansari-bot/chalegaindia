import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { supabase } from '@/lib/supabase';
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
  label: string;
  isToday: boolean;
  steps: number;
  checkIn: CheckIn | null;
};

const toKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Labels match the options in daily-health-checkin.tsx.
const MOOD: Record<string, { label: string; emoji: string; level: number }> = {
  great: { label: 'Great', emoji: '😄', level: 4 },
  good: { label: 'Good', emoji: '🙂', level: 3 },
  okay: { label: 'Okay', emoji: '😐', level: 2 },
  care: { label: 'Needed care', emoji: '💙', level: 1 },
};
const SLEEP: Record<string, { label: string; level: number }> = {
  good: { label: 'Good', level: 3 },
  okay: { label: 'Okay', level: 2 },
  'not-enough': { label: 'Not enough', level: 1 },
};
const ACTIVITY: Record<string, string> = {
  walked: 'Walked',
  movement: 'Some movement',
  'not-yet': 'Not yet',
};

export default function HealthHistoryScreen() {
  const router = useRouter();
  const [days, setDays] = useState<Day[]>([]);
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
      start.setDate(today.getDate() - 6);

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
      for (let i = 6; i >= 0; i -= 1) {
        const d = new Date();
        d.setDate(today.getDate() - i);
        const key = toKey(d);
        list.push({
          key,
          label: WEEKDAY[d.getDay()],
          isToday: i === 0,
          steps: byDateSteps.get(key) ?? 0,
          checkIn: byDateCheckin.get(key) ?? null,
        });
      }
      setDays(list);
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
        dayLabel: day.label,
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
    [deletingKey],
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
      return { icon: 'heart-outline', text: 'Do a daily check-in to start seeing your patterns here.' };
    }
    if (summary.checkIns >= 3 && summary.goodSleep / summary.checkIns < 0.5) {
      return {
        icon: 'moon-outline',
        text: 'You reported good sleep on fewer than half your check-ins this week. A regular bedtime can help.',
      };
    }
    if (summary.avgWater !== null && summary.avgWater < 6) {
      return {
        icon: 'water-outline',
        text: `You logged about ${summary.avgWater} glasses of water a day. Keeping a bottle nearby makes it easier to drink regularly.`,
      };
    }
    if (summary.goalDays <= 2) {
      return {
        icon: 'walk-outline',
        text: `You reached your step goal on ${summary.goalDays} of 7 days. A short walk after a meal is an easy way to add steps.`,
      };
    }
    return { icon: 'sparkles-outline', text: 'A steady week. Keep your routine going.' };
  }, [status, summary]);

  const header = <ScreenHeader title="Your week" subtitle="Health history · last 7 days" fallbackHref="/explore" />;

  if (status === 'loading' && days.length === 0) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your week…" />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title="Sign in to see your history"
            message="Your check-ins and steps are saved to your account."
            actionLabel="Sign in"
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
          <ErrorState title="We couldn’t load your week" message="Check your connection and try again." onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const maxSteps = Math.max(goal, ...days.map((d) => d.steps));

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={false} onRefresh={load}>
      {/* Summary */}
      <View style={styles.statRow}>
        <Stat label="Check-ins" icon="checkmark-circle" tone="success" value={`${summary.checkIns}/7`} />
        <Stat
          label="Avg score"
          icon="heart"
          tone="danger"
          value={summary.avgScore === null ? '—' : String(summary.avgScore)}
          hint="out of 100"
        />
        <Stat
          label="Avg water"
          icon="water"
          tone="info"
          value={summary.avgWater === null ? '—' : String(summary.avgWater)}
          hint="glasses/day"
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

      {/* Steps chart */}
      <SectionHeader title="Steps" />
      <Card>
        <View style={styles.rowBetween}>
          <AppText variant="metricSm" style={styles.tabular}>
            {summary.totalSteps.toLocaleString('en-IN')}
          </AppText>
          <AppText variant="caption" tone="muted">
            Goal met {summary.goalDays} of 7 days
          </AppText>
        </View>
        <View style={styles.chart}>
          {days.map((d) => {
            const h = d.steps > 0 ? Math.max((d.steps / maxSteps) * 100, 6) : 2;
            return (
              <View key={d.key} style={styles.barCol} accessible accessibilityLabel={`${d.label}: ${d.steps} steps`}>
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
                  {d.label.charAt(0)}
                </AppText>
              </View>
            );
          })}
        </View>
      </Card>

      {/* Mood and sleep grid */}
      <SectionHeader title="Mood & sleep" />
      <Card padded={false}>
        <View style={[styles.gridRow, styles.gridHead]}>
          <AppText variant="caption" tone="muted" style={styles.dayCol}>
            Day
          </AppText>
          <AppText variant="caption" tone="muted" style={styles.flex}>
            Mood
          </AppText>
          <AppText variant="caption" tone="muted" style={styles.flex}>
            Sleep
          </AppText>
          <AppText variant="caption" tone="muted" style={styles.waterCol}>
            Water
          </AppText>
          <View style={styles.deleteCol} />
        </View>
        {[...days].reverse().map((d) => {
          const c = d.checkIn;
          const mood = c ? MOOD[c.mood] : null;
          const sleep = c ? SLEEP[c.sleep] : null;
          return (
            <View key={d.key} style={[styles.gridRow, styles.divider]}>
              <AppText variant="caption" style={[styles.dayCol, d.isToday && styles.bold]}>
                {d.isToday ? 'Today' : d.label}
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
                    accessibilityLabel={`Delete ${d.isToday ? 'today' : d.label}'s check-in`}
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
                  No check-in{d.isToday ? ' yet' : ''}
                </AppText>
              )}
            </View>
          );
        })}
      </Card>

      {/* Activity */}
      {summary.checkIns > 0 ? (
        <AppText variant="caption" tone="muted" style={styles.mt12}>
          Activity you reported:{' '}
          {days
            .filter((d) => d.checkIn)
            .map((d) => `${d.isToday ? 'Today' : d.label} – ${ACTIVITY[d.checkIn!.activity] ?? d.checkIn!.activity}`)
            .join(' · ')}
        </AppText>
      ) : null}

      {!days[6]?.checkIn ? (
        <Button
          label="Do today’s check-in"
          icon="heart"
          fullWidth
          onPress={() => router.push('/daily-health-checkin')}
          style={styles.mt16}
        />
      ) : null}

      <AppText variant="caption" tone="subtle" align="center" style={styles.note}>
        This summary reflects what you logged. It isn’t a medical assessment.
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
});
