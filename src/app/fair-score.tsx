/**
 * Fair Score: one ward leaderboard that is fair to every age.
 *
 * Each walker's last 7 days of steps are measured against the healthy daily
 * target for their age, so a 74-year-old who walks 6,600 steps (110%) can
 * beat a 25-year-old who walks 8,000 (89%).
 */
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { useT } from '@/lib/i18n';
import { listWardFairScores, type FairScoreRow } from '@/services/fairScoreService';
import {
  AppText,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  ProgressBar,
  Screen,
  ScreenHeader,
  colors,
  radius,
  space,
} from '@/ui';

export default function FairScoreScreen() {
  const router = useRouter();
  const t = useT();
  const w = t.fairScore;

  const [rows, setRows] = useState<FairScoreRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      setRows(await listWardFairScores());
    } catch (e) {
      console.warn('[FAIR SCORE] Load failed:', e);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const header = <ScreenHeader title={w.title} fallbackHref="/competitions" />;
  const fmt = (n: number) => n.toLocaleString('en-IN');
  const me = rows.find((r) => r.isMe);
  const citywide = rows.length === 0 || rows[0].isCitywide;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (failed) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={w.errorTitle} message={w.errorBody} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card variant="hero" style={styles.hero}>
        <AppText variant="overline" tone="onDarkMuted">
          {w.yourScore}
        </AppText>
        <AppText variant="metric" tone="onDark" style={styles.tabular}>
          {me ? `${me.score}%` : '—'}
        </AppText>
        <AppText tone="onDarkMuted">
          {me ? w.yourLine(fmt(me.averageSteps), fmt(me.targetSteps), me.rank) : w.noScoreYet}
        </AppText>
      </Card>

      <Card variant="muted" style={styles.explain}>
        <AppText variant="bodyStrong">{w.howTitle}</AppText>
        <AppText tone="muted">{w.howBody}</AppText>
        <View style={styles.targets}>
          {w.targets.map((line) => (
            <AppText key={line} variant="caption" tone="muted">
              {line}
            </AppText>
          ))}
        </View>
      </Card>

      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {citywide ? w.boardTitleCity : w.boardTitle}
      </AppText>
      {citywide ? (
        <AppText variant="caption" tone="muted" style={styles.cityNote}>
          {w.citywideNote}
        </AppText>
      ) : null}

      <Card padded={false}>
        {rows.length === 0 ? (
          <EmptyState
            icon="walk-outline"
            title={w.emptyTitle}
            message={w.emptyBody}
            actionLabel={w.emptyAction}
            onAction={() => router.push('/profile-settings')}
          />
        ) : (
          rows.map((r, i) => (
            <View
              key={`${r.rank}-${r.name}`}
              style={[styles.row, i > 0 && styles.divider, r.isMe && styles.meRow]}
              accessible
              accessibilityLabel={w.rowLabel(r.rank, r.name, r.ageGroup, r.score)}
            >
              <AppText variant="bodyStrong" style={[styles.rank, styles.tabular]}>
                {r.rank}
              </AppText>
              <View style={styles.flex}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {r.isMe ? w.you(r.name) : r.name}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {w.rowDetail(r.ageGroup === 'Open' ? w.open : r.ageGroup, fmt(r.averageSteps), fmt(r.targetSteps))}
                </AppText>
                <ProgressBar value={Math.min(1, r.score / 100)} />
              </View>
              <AppText variant="bodyStrong" tone={r.score >= 100 ? 'success' : 'default'} style={styles.tabular}>
                {r.score}%
              </AppText>
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: space.xs },
  tabular: { fontVariant: ['tabular-nums'] },
  hero: { padding: space.xl, borderRadius: radius.xl, gap: space.xs },
  explain: { marginTop: space.md, gap: space.xs },
  targets: { marginTop: space.xs },
  section: { marginTop: space.xxl, marginBottom: space.md },
  cityNote: { marginTop: -space.sm, marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  meRow: { backgroundColor: colors.primarySoft },
  rank: { width: 28, textAlign: 'center' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
