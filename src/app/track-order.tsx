import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import { supabase } from '@/lib/supabase';
import { isPifGiftOrder } from '@/services/pifGiftService';
import { enableOrderUpdates, getPushPermission, type PushPermission } from '@/lib/pushNotifications';
import { OrderProblemCard } from '@/components/OrderProblemCard';
import { useT } from '@/lib/i18n';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconBadge,
  LoadingState,
  Screen,
  ScreenHeader,
  Timeline,
  colors,
  palette,
  radius,
  space,
  tones,
} from '@/ui';
import type { TimelineStep, Tone } from '@/ui';

type OrderProduct = {
  id: string;
  name: string;
  price: number;
  emoji: string;
  quantity: number;
  total?: number;
};

type Order = {
  id?: string;
  orderId?: string;

  customer?: {
    name?: string;
  };

  products?: OrderProduct[];

  items?: number;
  total?: number;
  delivery?: string;
  status?: string;
  createdAt?: string;
  /** Pay It Forward basket bought for a neighbour: not tracked here. */
  isGift?: boolean;
  /** Which table the order lives in (for Report a problem). */
  source: 'shop' | 'home_kitchen';
};

const STATUS = {
  RECEIVED: 'Order Received',
  PREPARING: 'Preparing',
  READY: 'Ready for Pickup',
  PICKED_UP: 'Picked Up',
  OUT_FOR_DELIVERY: 'Out for Delivery',
  DELIVERED: 'Delivered',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

/** Offers order notifications while an order is still on its way. */
function OrderUpdatesCard() {
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [busy, setBusy] = useState(false);
  const [justEnabled, setJustEnabled] = useState(false);
  const t = useT();

  useEffect(() => {
    getPushPermission()
      .then(setPermission)
      .catch(() => setPermission('unavailable'));
  }, []);

  if (justEnabled) {
    return (
      <Card variant="muted" style={styles.mt12}>
        <AppText variant="caption" tone="muted">
          {t.track.updatesDone}
        </AppText>
      </Card>
    );
  }

  if (permission !== 'undetermined') return null;

  const turnOn = async () => {
    setBusy(true);
    try {
      const result = await enableOrderUpdates();
      setPermission(result);
      if (result === 'granted') setJustEnabled(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={styles.mt12}>
      <View style={styles.updatesRow}>
        <IconBadge name="notifications" tone="primary" />
        <View style={styles.flex}>
          <AppText variant="bodyStrong">{t.track.updatesTitle}</AppText>
          <AppText variant="caption" tone="muted">
            {t.track.updatesBody}
          </AppText>
        </View>
      </View>
      <Button label={t.track.turnOn} variant="secondary" fullWidth loading={busy} onPress={turnOn} style={styles.mt12} />
    </Card>
  );
}

export default function TrackOrderScreen() {
  const router = useRouter();
  const t = useT();
  const params = useLocalSearchParams();

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const orderId =
    typeof params.orderId === 'string'
      ? params.orderId
      : '';

  const loadOrder = async () => {
    setLoadError(false);
    try {
      if (!orderId) {
        setOrder(null);
        return;
      }

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw userError;
      }

      if (!user) {
        setOrder(null);
        return;
      }

      const { data, error } = await supabase
        .from('orders')
        .select(
          'id, order_id, customer_name, products, total, delivery, status, created_at'
        )
        .eq('user_id', user.id)
        .eq('order_id', orderId)
        .maybeSingle();

      if (error) {
        throw error;
      }

      if (!data) {
        // Home Kitchen orders live in their own table.
        // Fall back here so the shared Track Order page can track them too.
        const {
          data: homeOrder,
          error: homeOrderError,
        } = await supabase
          .from('chalega_home_kitchen_orders')
          .select(
            'id, order_id, item_id, quantity, customer_name, total, delivery_fee, status, created_at'
          )
          .eq('customer_id', user.id)
          .eq('order_id', orderId)
          .maybeSingle();

        if (homeOrderError) {
          throw homeOrderError;
        }

        if (!homeOrder) {
          setOrder(null);
          return;
        }

        const {
          data: homeItem,
          error: homeItemError,
        } = await supabase
          .from('chalega_home_kitchen_items')
          .select('id, title, price, emoji')
          .eq('id', homeOrder.item_id)
          .maybeSingle();

        if (homeItemError) {
          throw homeItemError;
        }

        const homeStatus =
          homeOrder.status === 'preparing'
            ? STATUS.PREPARING
            : homeOrder.status === 'ready'
            ? STATUS.READY
            : homeOrder.status === 'picked_up'
            ? STATUS.PICKED_UP
            : homeOrder.status === 'out_for_delivery'
            ? STATUS.OUT_FOR_DELIVERY
            : homeOrder.status === 'delivered'
            ? STATUS.DELIVERED
            : homeOrder.status === 'completed'
            ? STATUS.COMPLETED
            : STATUS.RECEIVED;

        const homeProducts = homeItem
          ? [
              {
                id: homeItem.id,
                name: homeItem.title,
                price: Number(homeItem.price || 0),
                emoji: homeItem.emoji || '🍲',
                quantity: Number(homeOrder.quantity || 0),
              },
            ]
          : [];

        setOrder({
          id: homeOrder.id,
          orderId: homeOrder.order_id,
          customer: {
            name: homeOrder.customer_name || '',
          },
          products: homeProducts,
          items: Number(homeOrder.quantity || 0),
          total: Number(homeOrder.total || 0),
          delivery: 'Home Kitchen Delivery',
          status: homeStatus,
          createdAt: homeOrder.created_at,
          source: 'home_kitchen',
        });
        return;
      }

      const products = Array.isArray(data.products)
        ? data.products
        : [];

      const items = products.reduce(
        (sum: number, product: any) =>
          sum + Number(product?.quantity || 0),
        0
      );

      setOrder({
        id: data.id,
        orderId: data.order_id || data.id,
        customer: {
          name: data.customer_name || '',
        },
        products,
        items,
        total: Number(data.total || 0),
        delivery: data.delivery || 'Standard',
        status: data.status || STATUS.RECEIVED,
        createdAt: data.created_at,
        isGift: isPifGiftOrder(data),
        source: 'shop',
      });
    } catch (error) {
      console.log(
        'Could not load order from Supabase:',
        error
      );

      setOrder(null);
      setLoadError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadOrder();
      // eslint-disable-next-line react-hooks/exhaustive-deps -- reload on focus and when the order changes
    }, [orderId])
  );

  const refreshOrder = async () => {
    setRefreshing(true);
    await loadOrder();
  };

  const getStatusNumber = (
    currentStatus?: string
  ) => {
    switch (currentStatus) {
      case STATUS.PREPARING:
        return 2;

      case STATUS.READY:
        return 2;

      case STATUS.PICKED_UP:
      case STATUS.OUT_FOR_DELIVERY:
        return 3;

      case STATUS.DELIVERED:
        // Delivery is the final customer-facing milestone in the current
        // order model. COD collection settles the delivery while the order
        // remains stored as `delivered`, so show Completed as reached too.
        return 5;

      case STATUS.COMPLETED:
        return 5;

      case STATUS.CANCELLED:
        return 0;

      default:
        return 1;
    }
  };

  const status =
    order?.status || STATUS.RECEIVED;

  const deliveryLabel =
    order?.delivery && /delivery$/i.test(order.delivery)
      ? order.delivery
      : `${order?.delivery || 'Standard'} Delivery`;

  const statusNumber =
    getStatusNumber(status);

  const formatDate = (value?: string) => {
    if (!value) return '';

    try {
      return new Date(value).toLocaleString(
        'en-IN'
      );
    } catch {
      return value;
    }
  };

  /* ---------------------------------------------------------------- */
  /* UI — presentation only. Status mapping above is unchanged.       */
  /* ---------------------------------------------------------------- */

  const header = (
    <ScreenHeader
      title={t.track.title}
      subtitle={orderId || undefined}
      onBack={() => router.replace('/customer-orders')}
    />
  );

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={t.track.loading} />
      </Screen>
    );
  }

  if (!order) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          {loadError ? (
            <ErrorState
              title={t.track.loadFailed}
              message={t.track.loadFailedBody}
              onRetry={() => {
                setLoading(true);
                loadOrder();
              }}
            />
          ) : (
            <EmptyState
              icon="cube-outline"
              title={t.track.notFound}
              message={t.track.notFoundBody}
              actionLabel={t.track.goToOrders}
              onAction={() => router.replace('/customer-orders')}
            />
          )}
        </Card>
      </Screen>
    );
  }

  if (order.isGift) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="gift-outline"
            title={t.track.giftTitle}
            message={t.track.giftBody}
            actionLabel={t.track.openPif}
            onAction={() => router.replace('/pay-it-forward')}
          />
        </Card>
      </Screen>
    );
  }

  const isCancelled = status === STATUS.CANCELLED;

  const heroKey: keyof typeof t.track.hero =
    status === STATUS.CANCELLED
      ? 'cancelled'
      : status === STATUS.COMPLETED
      ? 'completed'
      : status === STATUS.DELIVERED
      ? 'delivered'
      : status === STATUS.OUT_FOR_DELIVERY
      ? 'outForDelivery'
      : status === STATUS.PICKED_UP
      ? 'pickedUp'
      : status === STATUS.READY
      ? 'ready'
      : status === STATUS.PREPARING
      ? 'preparing'
      : 'received';

  const heroTitle = t.track.hero[heroKey];
  const heroText = t.track.heroText[heroKey];

  const heroIcon: React.ComponentProps<typeof Ionicons>['name'] = isCancelled
    ? 'close'
    : statusNumber >= 4
      ? 'checkmark-done'
      : statusNumber >= 3
        ? 'bicycle'
        : statusNumber >= 2
          ? 'cube'
          : 'receipt';

  const heroTone: Tone = isCancelled ? 'danger' : statusNumber >= 4 ? 'success' : 'primary';

  const STEPS = [
    t.track.steps.received,
    t.track.steps.preparing,
    t.track.steps.outForDelivery,
    t.track.steps.delivered,
    t.track.steps.completed,
  ];

  const timeline: TimelineStep[] = isCancelled
    ? [
        {
          ...t.track.steps.cancelled,
          state: 'cancelled',
        },
      ]
    : STEPS.map((step, index) => {
        const n = index + 1;
        return {
          ...step,
          state:
            n < statusNumber || (n === 5 && statusNumber >= 5)
              ? 'done'
              : n === statusNumber
                ? 'current'
                : 'upcoming',
        };
      });

  return (
    <Screen
      edges={['top', 'bottom']}
      header={header}
      refreshing={refreshing}
      onRefresh={refreshOrder}
    >
      {/* Current status */}
      <Card variant="hero" style={styles.hero}>
        <View style={styles.heroRow}>
          <View
            style={[
              styles.heroIcon,
              { backgroundColor: isCancelled ? tones.danger.fg : heroTone === 'success' ? tones.success.fg : palette.tealBright },
            ]}
          >
            <Ionicons
              name={heroIcon}
              size={26}
              color={heroTone === 'primary' ? palette.midnight : palette.white}
            />
          </View>
          <View style={styles.flex}>
            <AppText variant="overline" tone="onDarkMuted">
              {t.track.currentStatus}
            </AppText>
            <AppText variant="heading" tone="onDark" accessibilityRole="header">
              {heroTitle}
            </AppText>
          </View>
        </View>
        <AppText tone="onDarkMuted" style={styles.mt12}>
          {heroText}
        </AppText>
        <View style={styles.heroMeta}>
          <AppText variant="caption" tone="onDarkMuted" selectable numberOfLines={1} style={styles.flex}>
            {order.orderId || order.id}
          </AppText>
          {order.createdAt ? (
            <AppText variant="caption" tone="onDarkMuted">
              {formatDate(order.createdAt)}
            </AppText>
          ) : null}
        </View>
      </Card>

      {!isCancelled && order.status !== STATUS.DELIVERED && order.status !== STATUS.COMPLETED ? (
        <OrderUpdatesCard />
      ) : null}

      {/* Timeline */}
      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {t.track.orderStatus}
      </AppText>
      <Card>
        <Timeline steps={timeline} />
      </Card>

      {/* Summary */}
      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {t.track.orderSummary}
      </AppText>
      <Card padded={false}>
        {order.products && order.products.length > 0 ? (
          order.products.map((product, index) => {
            const productTotal =
              Number(product.price || 0) *
              Number(product.quantity || 0);

            return (
              <View key={product.id} style={[styles.productRow, index > 0 && styles.divider]}>
                <View style={styles.thumb}>
                  <AppText style={styles.emoji}>{product.emoji}</AppText>
                </View>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" numberOfLines={1}>
                    {product.name}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {t.track.quantity(product.quantity)}
                  </AppText>
                </View>
                <AppText variant="bodyStrong" style={styles.tabular}>
                  ₹{productTotal.toLocaleString('en-IN')}
                </AppText>
              </View>
            );
          })
        ) : (
          <AppText tone="muted" style={styles.padded}>
            {t.track.noProducts}
          </AppText>
        )}

        <View style={[styles.totalRow, styles.divider]}>
          <AppText variant="subheading">{t.track.total}</AppText>
          <AppText variant="heading" style={styles.tabular}>
            ₹{Number(order.total || 0).toLocaleString('en-IN')}
          </AppText>
        </View>
      </Card>

      <Card style={styles.mt12}>
        <View style={styles.heroRow}>
          <IconBadge name="bicycle" tone="primary" />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">
              {order.delivery === 'Chalega 24-Hour'
                ? t.track.delivery24
                : order.delivery === 'Home Kitchen Delivery'
                  ? t.track.homeKitchenDelivery
                  : deliveryLabel}
            </AppText>
            <AppText variant="caption" tone="muted">
              {t.track.chalegaDelivery}
            </AppText>
          </View>
        </View>
      </Card>

      {order.orderId ? <OrderProblemCard source={order.source} orderId={order.orderId} /> : null}

      <View style={styles.actions}>
        <Button
          label={refreshing ? t.track.refreshing : t.track.refresh}
          icon="refresh"
          variant="secondary"
          fullWidth
          loading={refreshing}
          onPress={refreshOrder}
        />
        <Button label={t.track.continueShopping} variant="ghost" fullWidth onPress={() => router.replace('/shop')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  updatesRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tabular: { fontVariant: ['tabular-nums'] },
  mt12: { marginTop: space.md },
  hero: { padding: space.xl, borderRadius: radius.xl },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroMeta: {
    flexDirection: 'row',
    gap: space.md,
    marginTop: space.lg,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.midnight3,
  },
  section: { marginTop: space.xxl, marginBottom: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  productRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  thumb: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 22, lineHeight: 28 },
  padded: { padding: space.lg },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space.lg,
  },
  actions: { gap: space.sm, marginTop: space.xl },
});
