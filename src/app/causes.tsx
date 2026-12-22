/**
 * Walk for a cause: join a cause and every kilometre you walk raises money
 * for it, paid by the sponsor. Chalega never holds the money.
 */
import React, { useCallback, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { getStrings, useT } from '@/lib/i18n';
import { joinCause, listCauses, rupees, type CauseCampaign } from '@/services/causeService';
import { AppText, Button, Card, EmptyState, ErrorState, LoadingState, ProgressBar, Screen, ScreenHeader, StatusPill, colors, space } from '@/ui';

const cw = () => getStrings().causes;

export default function CausesScreen() {
  const t = useT();
  const w = t.causes;
  const [causes, setCauses] = useState<CauseCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [joining, setJoining] = useState('');

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setCauses(await listCauses());
    } catch (e) {
      console.warn('[CAUSES] Load failed:', e);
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

  const join = async (c: CauseCampaign) => {
    try {
      setJoining(c.id);
      await joinCause(c.id);
      await load();
    } catch (e) {
      console.warn('[CAUSES] Join failed:', e);
      if (Platform.OS === 'web') window.alert(cw().joinFailed);
      else Alert.alert(cw().title, cw().joinFailed);
    } finally {
      setJoining('');
    }
  };

  const day = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return y ? `${d} ${t.dates.monthsShort[m - 1]}` : '';
  };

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

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <AppText tone="muted" style={styles.intro}>
        {w.intro}
      </AppText>
      {causes.length === 0 ? (
        <Card padded={false}>
          <EmptyState icon="heart-outline" title={w.emptyTitle} message={w.emptyBody} />
        </Card>
      ) : (
        <View style={styles.list}>
          {causes.map((c) => (
            <Card key={c.id} style={styles.card}>
              <View style={styles.head}>
                <AppText style={styles.emoji}>{c.emoji}</AppText>
                <View style={styles.flex}>
                  <AppText variant="subheading">{c.title}</AppText>
                  <AppText variant="caption" tone="muted">
                    {w.forPartner(c.causePartner)}
                  </AppText>
                </View>
                {c.joined ? <StatusPill label={w.joined} tone="success" icon="checkmark" /> : null}
              </View>
              {c.description ? <AppText tone="muted">{c.description}</AppText> : null}
              <AppText variant="bodyStrong">{w.raised(rupees(c.raisedRupees), rupees(c.budgetRupees))}</AppText>
              <ProgressBar value={c.budgetRupees > 0 ? c.raisedRupees / c.budgetRupees : 0} color={colors.success} />
              <AppText variant="caption" tone="muted">
                {w.sponsorLine(c.sponsorName, rupees(c.rupeesPerKm))}
              </AppText>
              <AppText variant="caption" tone="muted">
                {w.stats(c.supporters, c.totalKm.toLocaleString('en-IN'), day(c.startsOn), day(c.endsOn))}
              </AppText>
              {c.joined ? (
                <AppText variant="caption" tone="primary">
                  {w.mine(c.myKm.toLocaleString('en-IN'), rupees(c.myKm * c.rupeesPerKm))}
                </AppText>
              ) : (
                <Button label={w.join} icon="heart" loading={joining === c.id} disabled={!!joining} onPress={() => join(c)} />
              )}
            </Card>
          ))}
        </View>
      )}
      <AppText variant="caption" tone="subtle" style={styles.note}>
        {w.note}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  intro: { marginBottom: space.md },
  list: { gap: space.md },
  card: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  emoji: { fontSize: 28 },
  note: { marginTop: space.lg },
});
