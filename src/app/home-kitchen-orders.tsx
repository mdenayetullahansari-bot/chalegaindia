import { getMyCustomerHomeKitchenOrders } from '@/services/homeKitchenService';
import { useRouter } from 'expo-router';
import { useT } from '@/lib/i18n';
import { orderStatusWord } from '@/lib/i18n/orderWords';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  StatusPill,
  colors,
  radius,
  space,
} from '@/ui';
import type { Tone } from '@/ui';

const statusTone = (s: string): Tone =>
  s === 'cancelled' || s === 'rejected'
    ? 'danger'
    : s === 'delivered' || s === 'completed'
      ? 'success'
      : 'primary';

export default function HomeKitchenOrders() {
  const router = useRouter();
  const t = useT();
  const w = t.kitchens;
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const load = async () => {
    setLoadError(false);
    try {
      setOrders(await getMyCustomerHomeKitchenOrders());
    } catch (e) {
      console.log(e);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const header = <ScreenHeader title={w.ordersTitle} subtitle={w.title} fallbackHref="/home-kitchens" />;
  const rupees = (n: unknown) => `₹${Number(n ?? 0).toLocaleString('en-IN')}`;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.ordersLoading} />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={false} onRefresh={load}>
      {loadError ? (
        <Card>
          <ErrorState
            title={w.ordersError}
            message={w.ordersErrorBody}
            onRetry={load}
          />
        </Card>
      ) : orders.length === 0 ? (
        <Card>
          <EmptyState
            icon="restaurant-outline"
            title={w.ordersEmptyTitle}
            message={w.ordersEmptyBody}
            actionLabel={w.discover}
            onAction={() => router.push('/home-kitchens')}
          />
        </Card>
      ) : (
        <View style={styles.list}>
          {orders.map((o) => (
            <Card key={o.order_id}>
              <View style={styles.head}>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" selectable numberOfLines={1}>
                    {o.order_id}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {w.items(Number(o.quantity))} · {o.delivery_area || w.kolkata} · {w.cod}
                  </AppText>
                </View>
                <StatusPill label={orderStatusWord(t, String(o.status))} tone={statusTone(String(o.status))} />
              </View>

              <View style={styles.breakdown}>
                <Row label={w.food} value={rupees(o.food_total)} />
                <Row label={w.fee} value={rupees(o.platform_fee)} />
                <Row label={w.delivery} value={rupees(o.delivery_fee)} />
                <View style={styles.divider} />
                <Row label={w.total} value={rupees(o.total)} strong />
              </View>

              <Button
                label={w.track}
                variant="secondary"
                size="sm"
                icon="navigate"
                onPress={() => router.push({ pathname: '/track-order', params: { orderId: o.order_id } })}
                style={styles.track}
              />
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <AppText variant={strong ? 'bodyStrong' : 'caption'} tone={strong ? 'default' : 'muted'}>
        {label}
      </AppText>
      <AppText variant={strong ? 'subheading' : 'caption'} style={styles.tabular}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  list: { gap: space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  breakdown: {
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    gap: space.xs,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong, marginVertical: space.xs },
  track: { marginTop: space.md },
});
