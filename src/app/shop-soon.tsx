/**
 * Shopping preview: where checkout (and the market, kitchens and Pay It
 * Forward) lead while ordering is not open yet. Says so plainly and lets the
 * person ask to be told when it opens. Nothing is ordered or paid.
 */
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT } from '@/lib/i18n';
import { rupees } from '@/components/shop/shopData';
import { amIOnShopWaitlist, joinShopWaitlist } from '@/services/shopWaitlistService';
import { AppText, Button, Card, Screen, ScreenHeader, StatusPill, colors, radius, space, tones } from '@/ui';

export default function ShopSoon() {
  const t = useT();
  const s = t.shopSoon;
  const router = useRouter();
  const params = useLocalSearchParams<{ items?: string; total?: string }>();
  const items = Number(params.items ?? 0) || 0;
  const total = Number(params.total ?? 0) || 0;

  const [joined, setJoined] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      amIOnShopWaitlist()
        .then((on) => active && setJoined(on))
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, []),
  );

  const join = async () => {
    setSaving(true);
    setError('');
    try {
      const n = await joinShopWaitlist(items, total);
      setCount(n);
      setJoined(true);
    } catch {
      setError(s.failed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title={s.title} fallbackHref="/shop" />}>
      <Card variant="hero">
        <View style={styles.iconWrap}>
          <Ionicons name="bag-handle" size={30} color={colors.textOnDark} />
        </View>
        <StatusPill label={s.pill} tone="streak" />
        <AppText variant="title" tone="onDark" style={styles.mt}>
          {s.title}
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt}>
          {s.body}
        </AppText>
        {items > 0 ? (
          <AppText variant="bodyStrong" tone="onDark" style={styles.mt}>
            {s.basketLine(items, rupees(total))}
          </AppText>
        ) : null}
      </Card>

      <Card>
        {joined ? (
          <View style={styles.row}>
            <Ionicons name="checkmark-circle" size={22} color={tones.success.fg} />
            <AppText style={styles.flex}>{s.notified}</AppText>
          </View>
        ) : (
          <Button label={s.notify} icon="notifications" onPress={join} loading={saving} />
        )}
        {count && count > 1 ? (
          <AppText variant="caption" tone="muted" style={styles.mt}>
            {s.waiting(count)}
          </AppText>
        ) : null}
        {error ? (
          <AppText variant="caption" tone="danger" style={styles.mt}>
            {error}
          </AppText>
        ) : null}
      </Card>

      <Button label={s.back} variant="secondary" icon="arrow-back" onPress={() => router.replace('/shop')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    marginBottom: space.md,
  },
  mt: { marginTop: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
});
