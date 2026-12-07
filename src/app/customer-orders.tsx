import React, { useCallback, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { isPifGiftOrder } from '@/services/pifGiftService';
import { useT, type Strings } from '@/lib/i18n';
import { paymentMethodWord, paymentStatusWord } from '@/lib/i18n/orderWords';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  SegmentedProgress,
  StatusPill,
  colors,
  radius,
  space,
} from '@/ui';
import type { Tone } from '@/ui';

type Order = {
  id?: string;
  orderId?: string;
  customer?: {
    name?: string;
  };
  products?: {
    id: string;
    name: string;
    price: number;
    emoji: string;
    quantity: number;
    total: number;
    community_listing_id?: string;
  }[];
  items?: number;
  total?: number;
  delivery?: string;
  status?: string;
  payment_method?: string | null;
  payment_status?: string | null;
  createdAt?: string;
  /** Pay It Forward basket bought for a neighbour: no delivery to the buyer. */
  isGift?: boolean;
};

const formatPaymentMethod = (t: Strings, value?: string | null) => {
  if (!value?.trim()) return t.orders.notAvailable;
  // Razorpay is shown as "Online payment" here; the status row says whether it was paid.
  if (value.trim().toLowerCase() === 'razorpay') return t.orders.paymentMethod.online;
  const word = paymentMethodWord(t, value);
  if (word) return word;

  return value
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
};

const formatPaymentStatus = (t: Strings, value?: string | null) => {
  if (!value?.trim()) return t.orders.notAvailable;
  const word = paymentStatusWord(t, value);
  if (word) return word;

  return value
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
};

const getStatusNumber = (status?: string) => {
  switch (status) {
    case 'Preparing':
      return 2;
    case 'Out for Delivery':
      return 3;
    case 'Delivered':
      return 4;
    case 'Completed':
      return 5;
    case 'Cancelled':
      return 0;
    default:
      return 1;
  }
};

const getStatusText = (t: Strings, status?: string) => {
  switch (status) {
    case 'Preparing':
      return t.orders.status.preparing;
    case 'Out for Delivery':
      return t.orders.status['out for delivery'];
    case 'Delivered':
      return t.orders.status.delivered;
    case 'Completed':
      return t.orders.status.completed;
    case 'Cancelled':
      return t.orders.status.cancelled;
    default:
      return t.orders.status['order received'];
  }
};

const getStatusEmoji = (status?: string) => {
  switch (status) {
    case 'Preparing':
      return '📦';
    case 'Out for Delivery':
      return '🛵';
    case 'Delivered':
      return '✓';
    case 'Completed':
      return '✓';
    case 'Cancelled':
      return '✕';
    default:
      return '✓';
  }
};

export default function CustomerOrdersScreen() {
  const router = useRouter();
  const t = useT();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  const loadOrders = async () => {
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw userError;
      }

      if (!user) {
        setOrders([]);
        setLoadError(false);
        return;
      }

      const { data, error } = await supabase
        .from('orders')
        .select(
          'id, order_id, customer_name, products, total, delivery, status, created_at, payment_method, payment_status'
        )
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) {
        throw error;
      }

      const mappedOrders: Order[] = (data || []).map((row: any) => {
        const products = Array.isArray(row.products)
          ? row.products
          : [];

        const items = products.reduce(
          (sum: number, product: any) =>
            sum + Number(product?.quantity || 0),
          0
        );

        return {
          id: row.id,
          orderId: row.order_id || row.id,
          products,
          items,
          total: Number(row.total || 0),
          delivery: row.delivery || 'Standard',
          status: row.status || 'Order Received',
          payment_method: row.payment_method,
          payment_status: row.payment_status,
          createdAt: row.created_at,
          isGift: isPifGiftOrder(row),
        };
      });

      setOrders(mappedOrders);
      setLoadError(false);
    } catch (error) {
      console.log(
        'Could not load customer orders from Supabase:',
        error
      );

      setOrders([]);
      setLoadError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadOrders();
    }, [])
  );

  const refreshOrders = async () => {
    setRefreshing(true);
    await loadOrders();
  };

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

  const trackOrder = (order: Order) => {
    const orderId = order.orderId || order.id;

    if (!orderId) return;

    // Gift baskets are delivered to a neighbour; their progress is on Pay It Forward.
    if (order.isGift) {
      router.push('/pay-it-forward');
      return;
    }

    router.push({
      pathname: '/track-order',
      params: {
        orderId,
      },
    });
  };

  const cancelCommunityOrder = (order: Order) => {
    const orderId = order.orderId || order.id;
    if (!orderId || cancellingOrderId) return;

    const performCancellation = async () => {
      setCancellingOrderId(orderId);

      try {
        const { error } = await supabase.rpc(
          'cancel_my_community_order',
          { p_order_id: orderId }
        );

        if (error) throw error;

        await loadOrders();

        const message = t.orders.cancelledBody;

        if (Platform.OS === 'web') {
          window.alert(message);
        } else {
          Alert.alert(t.orders.cancelledTitle, message);
        }
      } catch (error: any) {
        const message =
          error?.message ||
          t.orders.cancelFailedBody;

        if (Platform.OS === 'web') {
          window.alert(`${t.orders.cancelFailed}: ${message}`);
        } else {
          Alert.alert(t.orders.cancelFailed, message);
        }
      } finally {
        setCancellingOrderId(null);
      }
    };

    const confirmCancellation = () => {
      void performCancellation();
    };

    if (Platform.OS === 'web') {
      const confirmed = window.confirm(
        t.orders.cancelConfirmWeb
      );

      if (confirmed) confirmCancellation();
      return;
    }

    Alert.alert(
      t.orders.cancelConfirmTitle,
      t.orders.cancelConfirmBody,
      [
        { text: t.orders.keepOrder, style: 'cancel' },
        {
          text: t.orders.cancelOrder,
          style: 'destructive',
          onPress: confirmCancellation,
        },
      ]
    );
  };

  /* ---------------------------------------------------------------- */
  /* UI — presentation only. Status and payment expressions below are */
  /* copied unchanged from the previous screen.                       */
  /* ---------------------------------------------------------------- */

  const header = <ScreenHeader title={t.orders.title} fallbackHref="/shop" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={t.orders.loading} />
      </Screen>
    );
  }

  return (
    <Screen
      edges={['top', 'bottom']}
      header={header}
      refreshing={refreshing}
      onRefresh={refreshOrders}
    >
      {loadError ? (
        <Card>
          <ErrorState
            title={t.orders.loadFailed}
            message={t.orders.loadFailedBody}
            onRetry={refreshOrders}
          />
        </Card>
      ) : orders.length === 0 ? (
        <Card>
          <EmptyState
            icon="bag-handle-outline"
            title={t.orders.empty}
            message={t.orders.emptyBody}
            actionLabel={t.orders.startShopping}
            onAction={() => router.replace('/shop')}
          />
        </Card>
      ) : (
        <View style={styles.list}>
          <AppText variant="caption" tone="muted">
            {t.orders.pullHint}
          </AppText>

          {orders.map((order, index) => {
            const orderId =
              order.orderId || order.id || 'Order';

            const rawStatus = order.status || 'Order Received';
            const normalizedStatus = rawStatus.trim().toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

            const status = normalizedStatus.replace(/\b\w/g, (character) => character.toUpperCase());

            const statusNumber =
              getStatusNumber(status);

            const paymentStatusText =
              (String(order.status || '').trim().toLowerCase() === 'cancelled' && String(order.payment_method || '').trim().toLowerCase() === 'cod' && String(order.payment_status || '').trim().toLowerCase() === 'pending') ? t.orders.notCollected : formatPaymentStatus(t, order.payment_status);

            const canCancel =
              status === 'Order Received' &&
              order.payment_method?.trim().toLowerCase() === 'cod' &&
              order.payment_status?.trim().toLowerCase() === 'pending' &&
              order.products?.some((product: any) => Boolean(product.community_listing_id));

            const statusTone: Tone =
              status === 'Cancelled'
                ? 'danger'
                : status === 'Delivered' || status === 'Completed'
                  ? 'success'
                  : 'primary';

            return (
              <Card
                key={`${orderId}-${index}`}
                onPress={() => trackOrder(order)}
                accessibilityLabel={
                  order.isGift
                    ? t.orders.giftLabel(orderId, `₹${Number(order.total || 0).toLocaleString('en-IN')}`)
                    : t.orders.orderLabel(orderId, getStatusText(t, status), `₹${Number(order.total || 0).toLocaleString('en-IN')}`)
                }
              >
                {/* Header */}
                <View style={styles.headRow}>
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong" numberOfLines={1} adjustsFontSizeToFit>
                      {orderId}
                    </AppText>
                    {order.createdAt ? (
                      <AppText variant="caption" tone="muted">
                        {t.orders.placed(formatDate(order.createdAt))}
                      </AppText>
                    ) : null}
                  </View>
                  {order.isGift ? (
                    <StatusPill label={t.orders.giftPill} tone="primary" icon="gift-outline" />
                  ) : (
                    <StatusPill label={getStatusText(t, status)} tone={statusTone} />
                  )}
                </View>

                {/* Progress */}
                {statusNumber > 0 && !order.isGift ? (
                  <View style={styles.mt12}>
                    <SegmentedProgress
                      total={5}
                      filled={statusNumber}
                      color={statusTone === 'success' ? colors.success : colors.primary}
                      accessibilityLabel={t.orders.progress}
                    />
                  </View>
                ) : null}

                {/* Key facts */}
                <View style={styles.facts}>
                  <Fact label={t.orders.items} value={String(order.items || 0)} />
                  <Fact label={t.orders.total} value={`₹${Number(order.total || 0).toLocaleString('en-IN')}`} strong />
                  <Fact
                    label={t.orders.delivery}
                    value={
                      order.isGift
                        ? t.orders.toNeighbour
                        : order.delivery === 'Chalega 24-Hour'
                          ? t.orders.delivery24
                          : order.delivery || 'Standard'
                    }
                  />
                </View>

                {/* Payment */}
                <View style={styles.payment}>
                  <View style={styles.payRow}>
                    <AppText variant="caption" tone="muted">
                      {t.orders.payment}
                    </AppText>
                    <AppText variant="caption" style={styles.bold}>
                      {formatPaymentMethod(t, order.payment_method)}
                    </AppText>
                  </View>
                  <View style={styles.payRow}>
                    <AppText variant="caption" tone="muted">
                      {t.orders.paymentStatusLabel}
                    </AppText>
                    <AppText variant="caption" style={styles.bold}>
                      {paymentStatusText}
                    </AppText>
                  </View>
                </View>

                {/* Products */}
                {order.products && order.products.length > 0 ? (
                  <View style={styles.products}>
                    {order.products.slice(0, 3).map((product) => (
                      <View key={product.id} style={styles.productRow}>
                        <AppText style={styles.emoji}>{product.emoji}</AppText>
                        <AppText variant="caption" numberOfLines={1} style={styles.flex}>
                          {product.name} × {product.quantity}
                        </AppText>
                        <AppText variant="caption" tone="muted" style={styles.tabular}>
                          ₹{(Number(product.price || 0) * Number(product.quantity || 0)).toLocaleString('en-IN')}
                        </AppText>
                      </View>
                    ))}
                    {order.products.length > 3 ? (
                      <AppText variant="caption" tone="subtle">
                        {t.orders.moreProducts(order.products.length - 3)}
                      </AppText>
                    ) : null}
                  </View>
                ) : null}

                {/* Actions */}
                <View style={styles.actions}>
                  <View style={styles.trackHint}>
                    <AppText variant="caption" tone="primary" style={styles.bold}>
                      {order.isGift ? t.orders.seeInPif : t.orders.track}
                    </AppText>
                    <Ionicons name="chevron-forward" size={14} color={colors.primary} />
                  </View>
                  {canCancel ? (
                    <Button
                      label={cancellingOrderId === orderId ? t.orders.cancelling : t.orders.cancelOrder}
                      variant="secondary"
                      size="sm"
                      icon="close-circle-outline"
                      loading={cancellingOrderId === orderId}
                      disabled={cancellingOrderId === orderId}
                      onPress={() => cancelCommunityOrder(order)}
                      accessibilityHint={t.orders.cancelHint}
                    />
                  ) : null}
                </View>
              </Card>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

function Fact({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.fact}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText
        variant={strong ? 'subheading' : 'bodyStrong'}
        numberOfLines={1}
        style={styles.tabular}
      >
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  mt12: { marginTop: space.md },
  list: { gap: space.md },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  facts: { flexDirection: 'row', gap: space.md, marginTop: space.lg },
  fact: { flex: 1, gap: 2 },
  payment: {
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    gap: space.xs,
  },
  payRow: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  products: { marginTop: space.md, gap: space.xs },
  productRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  emoji: { fontSize: 18, lineHeight: 24 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.md,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    minHeight: 44,
  },
  trackHint: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});
