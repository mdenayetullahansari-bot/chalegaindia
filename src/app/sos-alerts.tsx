/**
 * SOS alerts from your family circle in the last 24 hours, with a map link.
 * Opened by tapping an SOS notification.
 */
import React, { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT } from '@/lib/i18n';
import { listFamilySos, mapLink, type SosAlert } from '@/services/sosService';
import { AppText, Button, Card, EmptyState, ErrorState, LoadingState, Screen, ScreenHeader, colors, space } from '@/ui';

export default function SosAlertsScreen() {
  const t = useT();
  const w = t.sos;
  const [alerts, setAlerts] = useState<SosAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setAlerts(await listFamilySos());
    } catch (e) {
      console.warn('[SOS ALERTS] Load failed:', e);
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

  const header = <ScreenHeader title={w.alertsTitle} fallbackHref="/" />;
  const when = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : t.dates.time(d.getHours(), d.getMinutes());
  };

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      {failed ? (
        <Card>
          <ErrorState title={w.loadFailed} message={w.loadFailedBody} onRetry={load} />
        </Card>
      ) : alerts.length === 0 ? (
        <Card padded={false}>
          <EmptyState icon="shield-checkmark-outline" title={w.noneTitle} message={w.noneBody} />
        </Card>
      ) : (
        <View style={styles.list}>
          {alerts.map((a) => (
            <Card key={a.id} style={styles.card}>
              <View style={styles.head}>
                <Ionicons name="alert-circle" size={24} color={colors.danger} />
                <View style={styles.flex}>
                  <AppText variant="subheading">{a.isMe ? w.fromYou : w.from(a.name)}</AppText>
                  <AppText variant="caption" tone="muted">
                    {when(a.createdAt)}
                  </AppText>
                </View>
              </View>
              {a.latitude !== null && a.longitude !== null ? (
                <Button
                  label={w.openMap}
                  icon="map"
                  variant="secondary"
                  onPress={() => Linking.openURL(mapLink(a.latitude as number, a.longitude as number)).catch(() => undefined)}
                />
              ) : (
                <AppText variant="caption" tone="muted">
                  {w.noLocation}
                </AppText>
              )}
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { gap: space.md },
  card: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
