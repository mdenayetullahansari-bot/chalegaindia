/**
 * Maidan Legends: for each pilot maidan, whoever walked it on the most days in
 * the last 90 days holds the crown. Showing up beats speed.
 */
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT } from '@/lib/i18n';
import { distanceLabel, durationLabel, listMaidanLegends, listMyRecordedWalks, type MaidanLegend, type RecordedWalk } from '@/services/maidanService';
import { AppText, Button, Card, EmptyState, ErrorState, LoadingState, Screen, ScreenHeader, colors, space } from '@/ui';

export default function MaidanLegendsScreen() {
  const router = useRouter();
  const t = useT();
  const w = t.maidanLegends;
  const [legends, setLegends] = useState<MaidanLegend[]>([]);
  const [walks, setWalks] = useState<RecordedWalk[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [l, mine] = await Promise.all([listMaidanLegends(), listMyRecordedWalks(10)]);
      setLegends(l);
      setWalks(mine);
    } catch (e) {
      console.warn('[MAIDAN LEGENDS] Load failed:', e);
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

  const header = <ScreenHeader title={w.title} fallbackHref="/walking" />;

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

  const day = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${t.dates.monthsShort[d.getMonth()]}`;
  };

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <AppText tone="muted" style={styles.intro}>
        {w.intro}
      </AppText>
      <Button label={w.record} icon="play" fullWidth onPress={() => router.push('/record-walk')} />
      <Button label={t.more.maidanChallenge} icon="flag" variant="secondary" fullWidth onPress={() => router.push('/maidan-challenge')} style={styles.mt8} />

      <View style={styles.list}>
        {legends.length === 0 ? (
          <Card padded={false}>
            <EmptyState icon="leaf-outline" title={w.emptyTitle} message={w.emptyBody} />
          </Card>
        ) : (
          legends.map((m) => {
            const toCrown = m.legendIsMe ? 0 : m.legendDays - m.myDays + 1;
            return (
              <Card key={m.id} style={styles.card}>
                <View style={styles.head}>
                  <Ionicons name="trophy" size={22} color={m.legendName ? colors.streak : colors.textSubtle} />
                  <View style={styles.flex}>
                    <AppText variant="subheading">{m.name}</AppText>
                    {m.area ? (
                      <AppText variant="caption" tone="muted">
                        {m.area}
                      </AppText>
                    ) : null}
                  </View>
                </View>
                <AppText variant="bodyStrong">
                  {m.legendName ? w.legend(m.legendIsMe ? w.you : m.legendName, m.legendDays) : w.noLegend}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {m.legendIsMe ? w.youHoldIt(m.myDays) : m.legendName ? w.toTake(m.myDays, toCrown) : w.beFirst}
                </AppText>
                <AppText variant="caption" tone="subtle">
                  {w.walkers(m.walkers)}
                </AppText>
              </Card>
            );
          })
        )}
      </View>

      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {w.myWalks}
      </AppText>
      <Card padded={false}>
        {walks.length === 0 ? (
          <EmptyState icon="walk-outline" title={w.noWalksTitle} message={w.noWalksBody} />
        ) : (
          walks.map((wk, i) => (
            <View key={wk.id} style={[styles.row, i > 0 && styles.divider]}>
              <View style={styles.flex}>
                <AppText variant="bodyStrong">
                  {distanceLabel(wk.distanceM)} · {durationLabel(wk.durationS)}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {day(wk.startedAt)}
                  {wk.placeName ? ` · ${wk.placeName} · ${w.lapsShort(wk.laps)}` : ''}
                </AppText>
              </View>
              {wk.countsForLegend ? <Ionicons name="trophy-outline" size={18} color={colors.streak} /> : null}
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  intro: { marginBottom: space.md },
  mt8: { marginTop: space.sm },
  list: { gap: space.md, marginTop: space.lg },
  card: { gap: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  section: { marginTop: space.xxl, marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
