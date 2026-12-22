/**
 * Me: level (from walking days, so everyone can climb), badges and this
 * month's walking calendar. One server call (get_my_progress) on focus.
 */
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT } from '@/lib/i18n';
import { getMyProgress, type BadgeKey, type MyProgress } from '@/services/progressService';
import { AppText, Card, ProgressBar, SectionHeader, StatusPill, colors, palette, radius, space } from '@/ui';
import type { IconName, Tone } from '@/ui';

const BADGE_LOOK: Record<BadgeKey, { icon: IconName; tone: Tone }> = {
  firstWalk: { icon: 'footsteps', tone: 'primary' },
  week: { icon: 'flame', tone: 'points' },
  month20: { icon: 'calendar', tone: 'success' },
  tenK: { icon: 'rocket', tone: 'info' },
  laps10: { icon: 'navigate-circle', tone: 'primary' },
  festival: { icon: 'sparkles', tone: 'streak' },
  communityDay: { icon: 'sunny', tone: 'streak' },
  cause: { icon: 'heart', tone: 'danger' },
  friends3: { icon: 'people', tone: 'points' },
  shabash10: { icon: 'hand-left', tone: 'success' },
  family: { icon: 'home', tone: 'danger' },
  fitness: { icon: 'pulse', tone: 'info' },
};

const toneFg: Record<Tone, string> = {
  neutral: colors.textMuted,
  primary: colors.primary,
  points: colors.points,
  streak: colors.streak,
  success: colors.success,
  warning: colors.warning,
  danger: colors.danger,
  info: colors.info,
};
const toneBg: Record<Tone, string> = {
  neutral: colors.surfaceMuted,
  primary: colors.primarySoft,
  points: colors.pointsSoft,
  streak: colors.streakSoft,
  success: colors.successSoft,
  warning: colors.warningSoft,
  danger: colors.dangerSoft,
  info: colors.infoSoft,
};

export function MeProgress() {
  const t = useT();
  const w = t.me;
  const [data, setData] = useState<MyProgress | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getMyProgress()
        .then((d) => active && setData(d))
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, []),
  );

  if (!data) return null;
  const levelName = w.levels[data.level - 1] ?? w.levels[0];
  const nextName = data.levelTo != null ? w.levels[data.level] : null;
  const span = data.levelTo != null ? data.levelTo - data.levelFrom : 1;
  const progress = data.levelTo != null ? (data.walkingDays - data.levelFrom) / span : 1;
  const earned = data.badges.filter((b) => b.earned).length;

  // Calendar: blank cells before the 1st so weeks start on Monday.
  const first = data.month[0]?.day ? new Date(`${data.month[0].day}T00:00:00`) : null;
  const lead = first ? (first.getDay() + 6) % 7 : 0;

  return (
    <View>
      <Card style={styles.levelCard}>
        {data.ambassadorWard != null ? <StatusPill label={w.ambassadorBadge(data.ambassadorWard)} tone="points" icon="ribbon" /> : null}
        <View style={styles.rowBetween}>
          <AppText variant="subheading">{w.level(data.level, levelName)}</AppText>
          {nextName ? (
            <AppText variant="caption" tone="muted">
              {w.next(nextName)}
            </AppText>
          ) : null}
        </View>
        <ProgressBar value={Math.max(0, Math.min(1, progress))} accessibilityLabel={w.level(data.level, levelName)} />
        <AppText variant="caption" tone="muted">
          {data.levelTo != null ? w.toNext(data.levelTo - data.walkingDays) : w.topLevel}
        </AppText>
      </Card>

      <SectionHeader title={w.badgesTitle(earned, data.badges.length)} />
      <View style={styles.badges}>
        {data.badges.map((b) => {
          const look = BADGE_LOOK[b.key];
          return (
            <View
              key={b.key}
              style={styles.badge}
              accessible
              accessibilityLabel={`${w.badges[b.key]}: ${b.earned ? w.earned : w.locked}`}
            >
              <View
                style={[
                  styles.badgeIcon,
                  b.earned ? { backgroundColor: toneBg[look.tone] } : styles.badgeLocked,
                ]}
              >
                <Ionicons
                  name={b.earned ? look.icon : 'lock-closed'}
                  size={24}
                  color={b.earned ? toneFg[look.tone] : colors.textSubtle}
                />
              </View>
              <AppText variant="caption" tone={b.earned ? 'default' : 'muted'} align="center" numberOfLines={2}>
                {w.badges[b.key]}
              </AppText>
            </View>
          );
        })}
      </View>

      <SectionHeader title={w.monthTitle} />
      <Card>
        <View style={styles.weekRow}>
          {w.weekdays.map((d, i) => (
            <AppText key={`${d}-${i}`} variant="caption" tone="muted" align="center" style={styles.cell}>
              {d}
            </AppText>
          ))}
        </View>
        <View style={styles.grid}>
          {Array.from({ length: lead }).map((_, i) => (
            <View key={`b${i}`} style={styles.cell} />
          ))}
          {data.month.map((m) => {
            const future = m.day > data.today;
            const isToday = m.day === data.today;
            const bg = future
              ? 'transparent'
              : m.steps >= data.goal
                ? colors.primary
                : m.steps >= 2000
                  ? '#9FD9C8'
                  : colors.surfaceMuted;
            return (
              <View key={m.day} style={styles.cell}>
                <View
                  style={[
                    styles.day,
                    { backgroundColor: bg },
                    future ? styles.dayFuture : null,
                    isToday ? styles.dayToday : null,
                  ]}
                />
              </View>
            );
          })}
        </View>
        <AppText variant="caption" tone="muted" style={styles.legend}>
          {w.legend}
        </AppText>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  levelCard: { gap: space.sm, marginTop: space.md },
  rowBetween: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm, flexWrap: 'wrap' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md },
  badge: { width: '25%', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  badgeIcon: { width: 56, height: 56, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  badgeLocked: { backgroundColor: colors.surfaceMuted, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderStrong },
  weekRow: { flexDirection: 'row', marginBottom: space.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.2857%', padding: 3 },
  day: { aspectRatio: 1, borderRadius: 6 },
  dayFuture: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderStrong },
  dayToday: { borderWidth: 2, borderColor: palette.orangeBright },
  legend: { marginTop: space.sm },
});
