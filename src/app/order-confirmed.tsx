import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import { supabase } from '@/lib/supabase';
import {
  AppText,
  Button,
  Card,
  Screen,
  StatusPill,
  Timeline,
  colors,
  palette,
  space,
  tones,
} from '@/ui';
import type { Tone } from '@/ui';

type VerificationState = 'loading' | 'verified' | 'unavailable';


type VerifiedOrder = {
  order_id: string;
  customer_name: string | null;
  status: string | null;
  total: number | string | null;
  payment_method: string | null;
  payment_status: string | null;
  delivery_deadline?: string | null;
};

const TIMELINE = [
  {
    title: 'Order Received',
    description: 'We have received your order.',
  },
  {
    title: 'Preparing Your Order',
    description: 'Your products are being prepared.',
  },
  {
    title: 'Ready for Delivery',
    description: 'Your order is ready for the delivery process.',
  },
  {
    title: 'Out for Delivery',
    description: 'Your order is on its way to you.',
  },
  {
    title: 'Delivered',
    description: 'Your order has been delivered.',
  },
];


function getStatusStep(status: string): number {
  const value = status.trim().toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ');

  if (value.includes('cancel') || value.includes('fail')) return -1;
  if (value.includes('out for delivery')) return 3;
  if (value.includes('deliver') || value.includes('complete')) return 4;
  if (value.includes('ready') || value.includes('picked up')) return 2;
  if (value.includes('prepar')) return 1;

  return 0;
}
export default function OrderConfirmedScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();

    const orderId =
    typeof params.orderId === 'string' ? params.orderId : '';

  const [verification, setVerification] =
    useState<VerificationState>('loading');
  const [order, setOrder] = useState<VerifiedOrder | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const formattedDeliveryDeadline = (() => {
    const deadline = order?.delivery_deadline;
    if (!deadline) return '';

    const date = new Date(deadline);
    if (Number.isNaN(date.getTime())) return '';

    return date.toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  })();


  const verifyOrder = useCallback(async (isActive: () => boolean = () => true) => {
    if (isActive()) {
      setVerification('loading');
      setOrder(null);
    }

    if (!orderId.trim()) {
      if (isActive()) setVerification('unavailable');
      return;
    }

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user) throw new Error('Sign-in required');

      const { data, error } = await supabase
        .from('orders')
        .select(
  'order_id, customer_name, status, total, payment_method, payment_status, delivery_deadline',
)
        .eq('user_id', user.id)
        .eq('order_id', orderId)
        .maybeSingle();

      if (error) throw error;

      let verifiedOrder: VerifiedOrder | null = data
        ? (data as VerifiedOrder)
        : null;

      if (!verifiedOrder) {
        const { data: homeOrder, error: homeError } = await supabase
          .from('chalega_home_kitchen_orders')
          .select(
            'order_id, customer_name, status, total, payment_method, payment_status',
          )
          .eq('customer_id', user.id)
          .eq('order_id', orderId)
          .maybeSingle();

        if (homeError) throw homeError;
        if (homeOrder) verifiedOrder = homeOrder as VerifiedOrder;
      }

      if (!verifiedOrder) throw new Error('Order not found');

      if (!isActive()) return;
      setOrder(verifiedOrder);
      setVerification('verified');
    } catch (error) {
      console.warn(
        'Could not verify order confirmation:',
        error instanceof Error ? error.message : error,
      );
      if (isActive()) {
        setOrder(null);
        setVerification('unavailable');
      }
    }
  }, [orderId]);

  useEffect(() => {
    let active = true;
    void verifyOrder(() => active);

    return () => {
      active = false;
    };
  }, [verifyOrder, retryCount]);

  const orderStatus = String(order?.status || 'Order Received');
  const normalizedStatus = orderStatus.trim().toLowerCase();
  const statusKey = normalizedStatus.replace(/_/g, ' ').replace(/\s+/g, ' ');
  const paymentMethod = String(order?.payment_method || '').trim().toLowerCase();
  const paymentStatus = String(order?.payment_status || '').trim().toLowerCase();

  const validOrderStatuses = [
  'order received',
  'preparing',
  'ready',
  'ready for delivery',
  'ready for pickup',
  'out for delivery',
  'delivered',
  'completed',
  'pending',
  'accepted',
  'picked up',
];


  const isCancelled =
    verification === 'verified' &&
    (normalizedStatus.includes('cancel') ||
      normalizedStatus.includes('fail'));

  const paymentFailed =
    paymentStatus === 'failed' ||
    paymentStatus === 'refunded';

  const validOrderStatus = validOrderStatuses.includes(statusKey);

  const isCod =
    paymentMethod === 'cod' ||
    paymentMethod === 'cash on delivery';

  const isRazorpay = paymentMethod === 'razorpay';

  const validPaymentState = isCod
    ? ['pending', 'paid', 'collected'].includes(paymentStatus)
    : isRazorpay && paymentStatus === 'paid';

  const isSuccessful =
    verification === 'verified' &&
    validOrderStatus &&
    !isCancelled &&
    !paymentFailed &&
    validPaymentState;

  const statusStep = getStatusStep(orderStatus);
  const verifiedTotal =
    order?.total !== null && order?.total !== undefined
      ? Number(order.total)
      : null;

  const showTotal =
    isSuccessful &&
    verifiedTotal !== null &&
    Number.isFinite(verifiedTotal);

  const title =
    verification === 'loading'
      ? 'Checking Your Order'
      : verification === 'unavailable'
        ? 'Order Status Unavailable'
        : isCancelled
          ? 'Order Cancelled'
          : paymentFailed
            ? paymentStatus === 'refunded'
              ? 'Payment Refunded'
              : 'Payment Failed'
            : !isSuccessful
              ? 'Payment Pending'
              : statusKey.includes('out for delivery')
                ? 'Order On The Way'
                : statusKey.includes('deliver')
                  ? 'Order Delivered'
                  : statusKey.includes('complete')
                    ? 'Order Completed'
                    : 'Order Confirmed!';

  const subtitle =
    verification === 'loading'
      ? 'Please wait while we verify your order.'
      : verification === 'unavailable'
        ? 'We could not verify this order right now. It may still exist. Please retry or check My Orders.'
        : isCancelled
          ? 'This order has been cancelled. Please check your order history for details.'
          : `Current order status: ${orderStatus}.`;

  const trackOrder = () => {
    if (!orderId) {
      router.replace('/shop');
      return;
    }

    router.push({
      pathname: '/track-order',
      params: { orderId },
    });
  };

  /* ---------------------------------------------------------------- */
  /* UI — presentation only. Verification logic above is unchanged.  */
  /* ---------------------------------------------------------------- */

  const tone: Tone =
    verification === 'loading'
      ? 'neutral'
      : verification === 'unavailable'
        ? 'warning'
        : isCancelled || paymentFailed
          ? 'danger'
          : !isSuccessful
            ? 'warning'
            : 'success';

  const icon: React.ComponentProps<typeof Ionicons>['name'] =
    verification === 'unavailable'
      ? 'help'
      : isCancelled
        ? 'close'
        : paymentFailed
          ? 'alert'
          : !isSuccessful
            ? 'time'
            : 'checkmark';

  const paymentLabel = isCod ? 'Cash on delivery' : isRazorpay ? 'Paid online' : null;

  return (
    <Screen edges={['top', 'bottom']}>
      {/* Status */}
      <View style={styles.statusBlock} accessibilityLiveRegion="polite">
        <View style={[styles.statusCircle, { backgroundColor: tones[tone].bg }]}>
          {verification === 'loading' ? (
            <ActivityIndicator size="large" color={colors.primary} />
          ) : (
            <View style={[styles.statusInner, { backgroundColor: tones[tone].fg }]}>
              <Ionicons name={icon} size={34} color={palette.white} />
            </View>
          )}
        </View>

        <AppText variant="title" align="center" accessibilityRole="header" style={styles.mt16}>
          {title}
        </AppText>
        <AppText tone="muted" align="center" style={styles.mt4}>
          {subtitle}
        </AppText>

        {isSuccessful && order?.customer_name ? (
          <AppText variant="bodyStrong" tone="primary" align="center" style={styles.mt8}>
            Thank you, {order.customer_name}!
          </AppText>
        ) : null}
      </View>

      {/* Order details */}
      <Card>
        <AppText variant="overline" tone="muted">
          Order number
        </AppText>
        <AppText
          variant="heading"
          selectable
          numberOfLines={1}
          adjustsFontSizeToFit
          style={styles.mt4}
        >
          {orderId || 'Unavailable'}
        </AppText>

        <View style={styles.pills}>
          <StatusPill
            tone={tone}
            label={
              verification === 'loading'
                ? 'Checking…'
                : verification === 'unavailable'
                  ? 'Not verified'
                  : orderStatus
            }
          />
          {verification === 'verified' && paymentLabel ? (
            <StatusPill tone="neutral" icon={isCod ? 'cash-outline' : 'card-outline'} label={paymentLabel} />
          ) : null}
        </View>

        {verification === 'verified' && formattedDeliveryDeadline ? (
          <DetailRow icon="time-outline" label="Delivery by" value={formattedDeliveryDeadline} />
        ) : null}

        {showTotal ? (
          <DetailRow
            icon="receipt-outline"
            label="Verified total"
            value={`₹${verifiedTotal!.toLocaleString('en-IN')}`}
            strong
          />
        ) : null}
      </Card>

      {/* Actions */}
      <View style={styles.actions}>
        <Button
          label="Track my order"
          icon="navigate"
          fullWidth
          onPress={trackOrder}
          accessibilityHint="Opens live order status"
        />
        {verification === 'unavailable' ? (
          <Button
            label="Retry status check"
            icon="refresh"
            variant="secondary"
            fullWidth
            onPress={() => setRetryCount((count) => count + 1)}
          />
        ) : null}
      </View>

      {/* Progress */}
      {isSuccessful ? (
        <>
          <AppText variant="heading" accessibilityRole="header" style={styles.section}>
            Order progress
          </AppText>
          <Card>
            <Timeline
              steps={TIMELINE.map((stage, index) => ({
                title: stage.title,
                description: stage.description,
                state:
                  statusStep >= 0 && index < statusStep
                    ? 'done'
                    : statusStep >= 0 && index === statusStep
                      ? 'current'
                      : 'upcoming',
              }))}
            />
          </Card>
        </>
      ) : null}

      <View style={styles.actions}>
        <Button
          label="Continue shopping"
          variant="secondary"
          fullWidth
          onPress={() => router.replace('/shop')}
        />
        <Button label="Go to Home" variant="ghost" fullWidth onPress={() => router.replace('/')} />
      </View>
    </Screen>
  );
}

function DetailRow({
  icon,
  label,
  value,
  strong = false,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <View style={styles.detailRow}>
      <Ionicons name={icon} size={18} color={colors.textMuted} />
      <AppText tone="muted" style={styles.flex}>
        {label}
      </AppText>
      <AppText variant={strong ? 'heading' : 'bodyStrong'} style={styles.tabular}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt16: { marginTop: space.lg },
  statusBlock: { alignItems: 'center', paddingTop: space.xl, paddingBottom: space.xxl },
  statusCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.md,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  actions: { gap: space.sm, marginTop: space.lg },
  section: { marginTop: space.xxl, marginBottom: space.md },
});
