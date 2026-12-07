/**
 * More → Connect your watch. A watch never talks to Chalega directly: it syncs
 * to its own phone app (Samsung Health, Garmin Connect, Fitbit, ...), that app
 * writes steps into Android's Health Connect, and Chalega reads them from
 * there. This screen shows where that chain stands and what to do next.
 * Read only: Chalega never writes health data.
 */
import React, { useCallback, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import {
  connectHealthConnect,
  disconnectHealthConnect,
  getHealthConnectStatus,
  openHealthConnectApp,
  readTodayStepSources,
  readTodayStepsFromHealthConnect,
  stepSourceName,
  type HealthConnectStatus,
} from '@/lib/healthConnect';
import { showNotice } from '@/lib/confirm';
import { useT } from '@/lib/i18n';
import { AppText, Button, Card, IconBadge, LoadingState, Screen, ScreenHeader, SectionHeader, colors, space } from '@/ui';

const HEALTH_CONNECT_STORE = 'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';

type Today = { steps: number | null; sources: string[] | null };

export default function ConnectWatchScreen() {
  const t = useT();
  const w = t.watch;
  const [status, setStatus] = useState<HealthConnectStatus | null>(null);
  const [today, setToday] = useState<Today>({ steps: null, sources: null });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const next = await getHealthConnectStatus();
    setStatus(next);
    if (next === 'connected') {
      const [steps, sources] = await Promise.all([readTodayStepsFromHealthConnect(), readTodayStepSources()]);
      setToday({ steps, sources });
    } else {
      setToday({ steps: null, sources: null });
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      // Coming back from Health Connect or a watch app may have changed things.
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') void load();
      });
      return () => sub.remove();
    }, [load]),
  );

  const connect = async () => {
    setBusy(true);
    try {
      const next = await connectHealthConnect();
      if (next === 'not_connected') showNotice(t.walk.hcNotConnectedTitle, t.walk.hcNotConnectedBody);
      await load();
    } catch (e) {
      console.log('Health Connect connect failed:', e);
      showNotice(t.walk.hcErrorTitle, t.walk.hcErrorBody);
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    await disconnectHealthConnect();
    await load();
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/more" />;

  if (status === null) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} onRefresh={load}>
      <Card>
        <AppText variant="bodyStrong">{w.howTitle}</AppText>
        <View style={styles.chain}>
          {[w.chainWatch, w.chainApp, w.chainHc, w.chainUs].map((step, i) => (
            <View key={step} style={styles.chainRow}>
              <View style={styles.chainDot}>
                <AppText variant="caption" tone="primary" style={styles.bold}>
                  {i + 1}
                </AppText>
              </View>
              <AppText style={styles.flex}>{step}</AppText>
            </View>
          ))}
        </View>
      </Card>

      <SectionHeader title={w.statusSection} />
      <StatusCard
        status={status}
        today={today}
        busy={busy}
        onConnect={connect}
        onTurnOff={turnOff}
      />

      <SectionHeader title={w.brandsSection} />
      <Card padded={false}>
        {w.brands.map((b, i) => (
          <View key={b.name} style={[styles.brand, i > 0 && styles.divider]}>
            <AppText variant="bodyStrong">{b.name}</AppText>
            <AppText variant="caption" tone="muted">
              {b.how}
            </AppText>
          </View>
        ))}
      </Card>

      <Card variant="outline" style={styles.mt12}>
        <View style={styles.row}>
          <IconBadge name="bulb-outline" tone="info" />
          <AppText variant="caption" tone="muted" style={styles.flex}>
            {w.tip}
          </AppText>
        </View>
      </Card>
    </Screen>
  );
}

function StatusCard({
  status,
  today,
  busy,
  onConnect,
  onTurnOff,
}: {
  status: HealthConnectStatus;
  today: Today;
  busy: boolean;
  onConnect: () => void;
  onTurnOff: () => void;
}) {
  const t = useT();
  const w = t.watch;

  if (status === 'unavailable') {
    return (
      <Card>
        <View style={styles.row}>
          <IconBadge name="watch-outline" tone="neutral" />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{w.unavailableTitle}</AppText>
            <AppText variant="caption" tone="muted">
              {Platform.OS === 'android' ? w.unavailableAndroid : w.unavailableOther}
            </AppText>
          </View>
        </View>
      </Card>
    );
  }

  if (status === 'needs_update') {
    return (
      <Card>
        <View style={styles.row}>
          <IconBadge name="download-outline" tone="warning" />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{w.needsTitle}</AppText>
            <AppText variant="caption" tone="muted">
              {t.walk.hcNeedsUpdate}
            </AppText>
          </View>
        </View>
        <Button label={t.walk.hcGet} fullWidth onPress={() => Linking.openURL(HEALTH_CONNECT_STORE)} style={styles.mt12} />
      </Card>
    );
  }

  if (status === 'not_connected') {
    return (
      <Card>
        <View style={styles.row}>
          <IconBadge name="link-outline" tone="primary" />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{w.notConnectedTitle}</AppText>
            <AppText variant="caption" tone="muted">
              {w.notConnectedBody}
            </AppText>
          </View>
        </View>
        <Button label={t.walk.hcConnect} fullWidth loading={busy} onPress={onConnect} style={styles.mt12} />
      </Card>
    );
  }

  const sources = (today.sources ?? []).map(stepSourceName);
  return (
    <Card>
      <View style={styles.row}>
        <IconBadge name="checkmark-circle" tone="success" />
        <View style={styles.flex}>
          <AppText variant="bodyStrong">{w.connectedTitle}</AppText>
          <AppText variant="caption" tone="muted">
            {today.steps === null ? w.stepsUnknown : w.stepsToday(today.steps.toLocaleString('en-IN'))}
          </AppText>
        </View>
      </View>
      <AppText variant="caption" tone="muted" style={styles.mt12}>
        {sources.length > 0 ? w.sourcesList(sources.join(', ')) : w.sourcesNone}
      </AppText>
      <Button label={w.openHc} variant="secondary" fullWidth onPress={openHealthConnectApp} style={styles.mt12} />
      <Button label={t.walk.hcTurnOff} variant="ghost" fullWidth onPress={onTurnOff} style={styles.mt8} />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  chain: { gap: space.sm, marginTop: space.md },
  chainRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  chainDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  brand: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
