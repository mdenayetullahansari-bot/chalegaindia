/**
 * Elder SOS: press and hold the big button to alert your family circle with
 * your location. Also offers to call 112. Chalega is not an emergency service.
 */
import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT } from '@/lib/i18n';
import { enableOrderUpdates } from '@/lib/pushNotifications';
import { sendSos, type SosResult } from '@/services/sosService';
import { AppText, Button, Card, Screen, ScreenHeader, colors, palette, radius, space } from '@/ui';

/** A location fix within 8 seconds, or null. Never blocks the alert for long. */
async function quickPosition(): Promise<{ lat: number; lng: number; accuracy: number | null } | null> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const last = await Location.getLastKnownPositionAsync().catch(() => null);
    const fresh = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
    ]);
    const pos = fresh ?? last;
    return pos ? { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? null } : null;
  } catch {
    return null;
  }
}

export default function SosScreen() {
  const router = useRouter();
  const w = useT().sos;
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SosResult | null>(null);
  const [error, setError] = useState('');
  const [alertsOn, setAlertsOn] = useState('');

  const send = async () => {
    if (sending) return;
    setSending(true);
    setError('');
    setResult(null);
    try {
      const pos = await quickPosition();
      setResult(await sendSos(pos));
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setError(msg.includes('less than a minute') ? w.tooSoon : w.failed);
    } finally {
      setSending(false);
    }
  };

  const turnOnAlerts = async () => {
    const p = await enableOrderUpdates();
    setAlertsOn(p === 'granted' ? w.alertsOn : p === 'unavailable' ? w.alertsUnavailable : w.alertsDenied);
  };

  const header = <ScreenHeader title={w.title} fallbackHref="/" />;

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <AppText tone="muted" style={styles.intro}>
        {w.intro}
      </AppText>

      <View style={styles.center}>
        <Pressable
          onLongPress={send}
          delayLongPress={1500}
          accessibilityRole="button"
          accessibilityLabel={w.buttonLabel}
          accessibilityHint={w.holdHint}
          style={({ pressed }) => [styles.sos, pressed && styles.sosPressed]}
        >
          <Ionicons name="alert" size={56} color={palette.white} />
          <AppText variant="title" style={styles.sosText}>
            {sending ? w.sending : w.sos}
          </AppText>
        </Pressable>
        <AppText variant="caption" tone="muted" align="center">
          {w.holdHint}
        </AppText>
      </View>

      {result ? (
        <Card style={styles.gap}>
          <AppText variant="subheading">
            {result.family === 0 ? w.noFamily : result.phones > 0 ? w.sent(result.phones) : w.sentNoPhones}
          </AppText>
          {result.family === 0 ? (
            <Button label={w.setUpFamily} variant="secondary" icon="people" onPress={() => router.push('/family-circle')} />
          ) : null}
        </Card>
      ) : null}
      {error ? (
        <AppText tone="danger" style={styles.gap}>
          {error}
        </AppText>
      ) : null}

      <Button
        label={w.call112}
        icon="call"
        variant="danger"
        fullWidth
        onPress={() => Linking.openURL('tel:112').catch(() => undefined)}
        style={styles.mt16}
      />

      <Card variant="muted" style={[styles.gap, styles.mt16]}>
        <AppText variant="bodyStrong">{w.familyTitle}</AppText>
        <AppText variant="caption" tone="muted">
          {w.familyBody}
        </AppText>
        <Button label={w.turnOnAlerts} icon="notifications" variant="secondary" onPress={turnOnAlerts} />
        {alertsOn ? (
          <AppText variant="caption" tone="muted">
            {alertsOn}
          </AppText>
        ) : null}
        <Button label={w.seeAlerts} variant="ghost" onPress={() => router.push('/sos-alerts')} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { marginBottom: space.lg },
  center: { alignItems: 'center', gap: space.md, marginBottom: space.lg },
  sos: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  sosPressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  sosText: { color: palette.white },
  gap: { gap: space.sm },
  mt16: { marginTop: space.lg },
  card: { borderRadius: radius.lg },
});
