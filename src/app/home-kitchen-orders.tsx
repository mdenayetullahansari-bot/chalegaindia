import { getMyCustomerHomeKitchenOrders } from '@/services/homeKitchenService';
import { useRouter } from 'expo-router';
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

  const header = <ScreenHeader title="My food orders" subtitle="Home Kitchens" fallbackHref="/home-kitchens" />;
  const rupees = (n: unknown) => `₹${Number(n ?? 0).toLocaleString('en-IN')}`;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your food orders…" />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={false} onRefresh={load}>
      {loadError ? (
        <Card>
          <ErrorState
            title="We couldn’t load your food orders"
            message="Your orders are safe. Check your connection and try again."
            onRetry={load}
          />
        </Card>
      ) : orders.length === 0 ? (
        <Card>
          <EmptyState
            icon="restaurant-outline"
            title="No Home Kitchen orders yet"
            message="Order home-cooked food from verified kitchens in your neighbourhood."
            actionLabel="Discover Home Kitchens"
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
                    {o.quantity} item{o.quantity === 1 ? '' : 's'} · {o.delivery_area || 'Kolkata'} · Cash on delivery
                  </AppText>
                </View>
                <StatusPill label={String(o.status).replaceAll('_', ' ')} tone={statusTone(String(o.status))} />
              </View>

              <View style={styles.breakdown}>
                <Row label="Food" value={rupees(o.food_total)} />
                <Row label="Chalega fee" value={rupees(o.platform_fee)} />
                <Row label="Delivery" value={rupees(o.delivery_fee)} />
                <View style={styles.divider} />
                <Row label="Total" value={rupees(o.total)} strong />
              </View>

              <Button
                label="Track order"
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
