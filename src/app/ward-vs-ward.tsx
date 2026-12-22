/**
 * Ward vs ward: every Kolkata ward against the others, every month, with no
 * joining. Ranked by average daily steps per walker, so a small ward can beat
 * a big one; a ward needs 3 walkers to be ranked.
 */
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { ChipRow } from '@/components/bodol/BodolParts';
import { useT } from '@/lib/i18n';
import { getMyWardId } from '@/services/skillsService';
import { getWardVsWard, lastMonthDate, type WardRow } from '@/services/wardVsWardService';
import { AppText, Button, Card, EmptyState, ErrorState, LoadingState, Screen, ScreenHeader, StatusPill, colors, space } from '@/ui';

export default function WardVsWardScreen() {
  const w = useT().wardVsWard;
  const router = useRouter();
  const [period, setPeriod] = useState<'this' | 'last'>('this');
  const [rows, setRows] = useState<WardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [hasWard, setHasWard] = useState(true);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const table = await getWardVsWard(period === 'this' ? null : lastMonthDate());
      setRows(table.rows);
      if (period === 'this') {
        setHasWard((await getMyWardId()) !== null);
      }
    } catch (e) {
      console.warn('[WARD_VS_WARD] Load failed:', e);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const fmt = (n: number) => n.toLocaleString('en-IN');
  const name = (r: WardRow) => w.ward(r.wardNumber ?? r.wardId);
  const ranked = rows.filter((r) => r.rank !== null);
  const mine = rows.find((r) => r.isMine);
  const leader = ranked[0];
  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/para" />;

  const body = () => {
    if (loading) return <LoadingState label={w.loading} />;
    if (failed) {
      return (
        <Card>
          <ErrorState title={w.errorTitle} message={w.errorBody} onRetry={load} />
        </Card>
      );
    }
    return (
      <>
        {leader ? (
          <Card variant="hero" style={styles.gap}>
            <AppText variant="overline" tone="onDarkMuted">
              {period === 'this' ? w.leading : w.winner}
            </AppText>
            <AppText variant="title" tone="onDark">
              {`👑 ${name(leader)}`}
            </AppText>
            <AppText tone="onDarkMuted">{w.leaderLine(fmt(leader.avgDailySteps), leader.walkers)}</AppText>
          </Card>
        ) : null}

        {period === 'this' && !hasWard ? (
          <Card style={[styles.gap, styles.mt]}>
            <AppText variant="bodyStrong">{w.noWardTitle}</AppText>
            <AppText tone="muted">{w.noWardBody}</AppText>
            <Button label={w.findWard} icon="location" onPress={() => router.push('/kmc-ward')} />
          </Card>
        ) : mine ? (
          <Card style={[styles.gap, styles.mt]}>
            <AppText variant="overline" tone="muted">
              {w.yourWard}
            </AppText>
            <AppText variant="subheading">{name(mine)}</AppText>
            <AppText tone="muted">
              {mine.rank !== null ? w.yourRank(mine.rank, ranked.length) : w.needMore(Math.max(3 - mine.walkers, 1))}
            </AppText>
            <AppText variant="caption" tone="muted">
              {w.leaderLine(fmt(mine.avgDailySteps), mine.walkers)}
            </AppText>
            {mine.rank === null || mine.walkers < 10 ? (
              <Button label={w.invite} icon="person-add" variant="secondary" onPress={() => router.push('/invite')} />
            ) : null}
          </Card>
        ) : null}

        <AppText variant="heading" accessibilityRole="header" style={styles.section}>
          {w.tableTitle}
        </AppText>
        {ranked.length === 0 ? (
          <Card>
            <EmptyState icon="podium-outline" title={w.emptyTitle} message={w.emptyBody} />
          </Card>
        ) : (
          <Card padded={false}>
            {ranked.map((r, i) => (
              <View key={r.wardId} style={[styles.row, i > 0 && styles.divider, r.isMine && styles.mineRow]}>
                <AppText variant="bodyStrong" style={styles.rank}>
                  {r.rank}
                </AppText>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{name(r)}</AppText>
                  <AppText variant="caption" tone="muted">
                    {w.walkers(r.walkers)}
                  </AppText>
                </View>
                {r.isMine ? <StatusPill label={w.you} tone="primary" /> : null}
                <AppText variant="bodyStrong">{fmt(r.avgDailySteps)}</AppText>
              </View>
            ))}
          </Card>
        )}
        <AppText variant="caption" tone="muted" style={styles.mt}>
          {w.howItWorks}
        </AppText>
      </>
    );
  };

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <View style={styles.tabs}>
        <ChipRow
          scroll={false}
          options={[
            { key: 'this', label: w.thisMonth },
            { key: 'last', label: w.lastMonth },
          ]}
          value={period}
          onChange={(k) => {
            setLoading(true);
            setPeriod(k as 'this' | 'last');
          }}
        />
      </View>
      {body()}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { marginBottom: space.lg },
  gap: { gap: space.sm },
  mt: { marginTop: space.lg },
  section: { marginTop: space.xxl, marginBottom: space.md },
  flex: { flex: 1, gap: 2 },
  rank: { width: 28, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  mineRow: { backgroundColor: colors.primarySoft },
});
