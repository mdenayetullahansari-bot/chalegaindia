import { BRAND } from '@/lib/brand';
import React, { useEffect, useMemo, useState } from 'react';
import * as Location from 'expo-location';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  RadioOption,
  Screen,
  ScreenHeader,
  TextField,
  colors,
  radius,
  space,
} from '@/ui';
import {
  useLocalSearchParams,
  useRouter,
} from 'expo-router';

import { refreshCatalog, useCatalog } from '@/lib/catalog';
import { supabase } from '@/lib/supabase';
import { clearCart } from '@/lib/cart';

type Cart = Record<string, number>;

type DeliveryType = 'Chalega 24-Hour';

type PaymentMethod = 'cod' | 'online';

type RazorpayPaymentResult = {
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
};

type RazorpayOrderResponse = {
  success?: boolean;
  id?: string;
  entity?: string;
  amount?: number;
  amount_paid?: number;
  amount_due?: number;
  currency?: string;
  receipt?: string;
  status?: string;
  key_id?: string;
  keyId?: string;
  chalega_order_id?: string;
};

type SupabaseOrder = {
  id: string;
  order_id: string;
  delivery_deadline: string;
  subtotal: number;
  delivery_fee: number;
  total: number;
};
const FREE_DELIVERY_THRESHOLD = 499;

const getDeliveryFee = (subtotal: number) => {
  if (subtotal >= FREE_DELIVERY_THRESHOLD) {
    return 0;
  }

  if (subtotal >= 299) {
    return 29;
  }

  return 49;
};
const getDeliveryDeadline = (createdAt: string) => {
  const created = new Date(createdAt);

  const deadline = new Date(
    created.getTime() + 24 * 60 * 60 * 1000,
  );

  return deadline.toISOString();
};

const generatePublicOrderId = () => {
  const year = new Date().getFullYear();
  const timestamp = String(Date.now()).slice(-8);
  const random = Math.floor(Math.random() * 100)
    .toString()
    .padStart(2, '0');

  return `CI-${year}-${timestamp}${random}`;
};

export default function CheckoutScreen() {
  const router = useRouter();
  // Current catalogue: today's prices when FEATURES.remoteCatalog is on,
  // otherwise the built-in list (same as before). The server still
  // calculates the amount actually charged.
  const products = useCatalog();
  useEffect(() => {
    refreshCatalog(true);
  }, []);

  const {
    cart: cartParam,
    items: itemsParam,
  } = useLocalSearchParams<{
    cart?: string;    items?: string;
  }>();

  const cart = useMemo<Cart>(() => {
    if (!cartParam) {
      return {};
    }

    try {
      const parsed = JSON.parse(cartParam);

      if (
        !parsed ||
        typeof parsed !== 'object' ||
        Array.isArray(parsed)
      ) {
        return {};
      }

      const safeCart: Cart = {};

      for (const [productId, quantity] of Object.entries(parsed)) {
        if (
          typeof quantity === 'number' &&
          Number.isFinite(quantity) &&
          quantity > 0
        ) {
          safeCart[productId] = Math.floor(quantity);
        }
      }

      return safeCart;
    } catch {
      return {};
    }
  }, [cartParam]);

  const selectedProducts = useMemo(() => {
    return products
      .filter((product) => (cart[product.id] || 0) > 0)
      .map((product) => ({
        ...product,
        quantity: cart[product.id],
      }));
  }, [cart, products]);

  const itemCount = selectedProducts.reduce(
    (sum, product) => sum + (product.quantity || 0),
    0,
  );

  const subtotal = selectedProducts.reduce(
    (sum, product) =>
      sum + product.price * (product.quantity || 0),
    0,
  );

  const deliveryFee = getDeliveryFee(subtotal);
  const orderTotal = subtotal + deliveryFee;

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [area, setArea] = useState('');
  const [pin, setPin] = useState('');
  const [deliveryLocation, setDeliveryLocation] = useState<{
    latitude: number;
    longitude: number;
    accuracy: number | null;
  } | null>(null);
  const [locating, setLocating] = useState(false);

  const [delivery, setDelivery] =
    useState<DeliveryType>('Chalega 24-Hour');

  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>('cod');

  const [saving, setSaving] = useState(false);

  const pinCurrentLocation = async () => {
    try {
      setLocating(true);

      const permission = await Location.requestForegroundPermissionsAsync();

      if (!permission.granted) {
        throw new Error('Location permission is required to pin your delivery location.');
      }

      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
        mayShowUserSettingsDialog: true,
      });

      setDeliveryLocation({
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
        accuracy: current.coords.accuracy ?? null,
      });
      Alert.alert(
        'Location pinned',
        'Your current GPS location will be used for delivery matching.'
      );
    } catch (error: any) {
      Alert.alert(
        'Could not get location',
        error?.message || 'Please turn on Location Services and try again.'
      );
    } finally {
      setLocating(false);
    }
  };

  const finishOrder = async ({
    orderId,
    total,
    deliveryDeadline,
  }: {
    orderId: string;
    total: number;
    deliveryDeadline: string;
  }) => {
    await clearCart();

    router.replace({
      pathname: '/order-confirmed',
      params: {
        orderId,
        name: name.trim(),
        total: total.toString(),
        deliveryDeadline,
      },
    });
  };

  const createSupabaseOrder = async ({
    publicOrderId,
  }: {
    publicOrderId: string;
  }): Promise<SupabaseOrder> => {
    const cartItems = selectedProducts.map((product) => ({
      id: product.id,
      quantity: product.quantity || 1,
    }));

    const {
      data,
      error,
    } = await supabase.rpc(
      'create_chalega_order',
      {
        p_order_id: publicOrderId,
        p_customer_name: name.trim(),
        p_customer_phone: phone.trim(),
        p_address: address.trim(),
        p_area: area.trim(),
        p_pin: pin.trim(),
        p_items: cartItems,
        p_delivery: delivery,
        p_payment_method:
          paymentMethod === 'online'
            ? 'Razorpay'
            : 'COD',
        p_latitude: deliveryLocation?.latitude ?? null,
        p_longitude: deliveryLocation?.longitude ?? null,
      },
    );

    if (error) {
      console.error(
        'Secure order creation error:',
        error,
      );

      if (
        error.code === '23505' ||
        error.message?.toLowerCase().includes('duplicate')
      ) {
        throw new Error(
          'We could not create a unique order number. Please try again.',
        );
      }

      throw new Error(
        error.message ||
          'We could not save your order. Please try again.',
      );
    }

    const createdOrder = Array.isArray(data)
      ? data[0]
      : data;

    if (
      !createdOrder?.id ||
      !createdOrder?.order_id
    ) {
      throw new Error(        'The order was created but its database ID was missing.',
      );
    }

    return createdOrder as SupabaseOrder;
  };
  const startOnlinePayment = async ({
    chalegaOrderId,
    publicOrderId,
  }: {
    chalegaOrderId: string;
    publicOrderId: string;
  }) => {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      throw new Error(
        'Your session has expired. Please sign in again.',
      );
    }

    const {
      data: razorpayOrder,
      error: createOrderError,
    } = await supabase.functions.invoke(
      'create-razorpay-order',
      {
        body: {
          order_id: chalegaOrderId,
        },
      },
    );

    if (createOrderError) {
      console.error(
        'Razorpay order creation error:',
        createOrderError,
      );

      throw new Error(
        'We could not start the online payment. Please try again.',
      );
    }

    const order =
      razorpayOrder as RazorpayOrderResponse;

    if (!order?.id) {
      console.error(
        'Invalid Razorpay order response:',
        order,
      );

      throw new Error(
        'Payment order could not be created.',
      );
    }

    const razorpayKey =
      order.key_id || order.keyId;

    if (!razorpayKey) {
      console.error(
        'Razorpay key ID missing from Edge Function response.',
      );

      throw new Error(
        'Payment configuration is incomplete. Please try again later.',
      );
    }

    const serverAmount = Number(order.amount);

    if (
      !Number.isFinite(serverAmount) ||
      serverAmount <= 0
    ) {
      console.error(
        'Invalid server-side Razorpay amount:',
        order.amount,
      );

      throw new Error(
        'Payment amount could not be confirmed.',
      );
    }

    const paymentOptions = {
      key: razorpayKey,
      amount: serverAmount,
      currency: order.currency || 'INR',
      order_id: order.id,
      name: 'Chalega',
      description: 'Chalega Fresh order',
      prefill: {
        name: name.trim(),
        contact: phone.trim(),
      },
      notes: {
        chalega_order_id: publicOrderId,
        chalega_order_uuid: chalegaOrderId,
      },
      theme: {
        color: BRAND.teal,
      },
    };

    const recoverPayment = async () => {
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        const {
          data: recovery,
          error: recoveryError,
        } = await supabase.functions.invoke(
          'recover-razorpay-payment',
          {
            body: {
              chalega_order_id:
                chalegaOrderId,
              razorpay_order_id:
                order.id,
            },
          },
        );

        if (
          !recoveryError &&
          recovery?.success === true &&
          recovery?.recovered === true &&
          recovery?.captured === true &&
          recovery?.payment_record_saved === true
        ) {
          console.info(
            'Razorpay payment recovered from server-side order status.',
            recovery,
          );

          return {
            razorpayOrderId:
              recovery.payment?.razorpay_order_id ||
              order.id,
            razorpayPaymentId:
              recovery.payment?.razorpay_payment_id ||
              null,
          };
        }

        if (attempt < 3) {
          await new Promise((resolve) =>
            setTimeout(resolve, 1500),
          );
        }
      }

      return null;
    };

    let payment: RazorpayPaymentResult | undefined;

    try {
      if (Platform.OS === 'web') {
        await new Promise<void>((resolve, reject) => {
          let settled = false;

          const finish = (error?: Error) => {
            if (settled) return;
            settled = true;

            if (error) reject(error);
            else resolve();
          };

          const openCheckout = () => {
            const RazorpayWeb =
              (window as any).Razorpay;

            if (!RazorpayWeb) {
              finish(
                new Error(
                  'Online payment could not be loaded. Please refresh and try again.',
                ),
              );
              return;
            }

            const checkout =
              new RazorpayWeb({
                ...paymentOptions,
                handler: (
                  response: RazorpayPaymentResult,
                ) => {
                  payment = response;
                  finish();
                },
                modal: {
                  ondismiss: () =>
                    finish(
                      new Error(
                        'Payment cancelled by customer.',
                      ),
                    ),
                },
              });

            checkout.on(
              'payment.failed',
              () =>
                finish(
                  new Error(
                    'Payment failed. Please try again or choose Cash on Delivery.',
                  ),
                ),
            );

            checkout.open();
          };

          if ((window as any).Razorpay) {
            openCheckout();
            return;
          }

          const existingScript =
            document.querySelector(
              'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
            );

          if (existingScript) {
            existingScript.addEventListener(
              'load',
              openCheckout,
              { once: true },
            );
            existingScript.addEventListener(
              'error',
              () =>
                finish(
                  new Error(
                    'Online payment could not be loaded. Please refresh and try again.',
                  ),
                ),
              { once: true },
            );
            return;
          }

          const script =
            document.createElement('script');

          script.src =
            'https://checkout.razorpay.com/v1/checkout.js';
          script.async = true;
          script.onload = openCheckout;
          script.onerror = () =>
            finish(
              new Error(
                'Online payment could not be loaded. Please refresh and try again.',
              ),
            );

          document.body.appendChild(script);
        });
      } else {
        let RazorpayCheckout: any;

        try {
          const RazorpayModule =
            require('react-native-razorpay');

          RazorpayCheckout =
            RazorpayModule?.default ||
            RazorpayModule;
        } catch (error) {
          console.error(
            'Razorpay native module unavailable:',
            error,
          );

          throw new Error(
            'Online payment is not available in this app build.',
          );
        }

        if (
          !RazorpayCheckout ||
          typeof RazorpayCheckout.open !==
            'function'
        ) {
          throw new Error(
            'Razorpay payment module is not available in this app build.',
          );
        }

        payment =
          (await RazorpayCheckout.open(
            paymentOptions,
          )) as RazorpayPaymentResult;
      }
    } catch (paymentFlowError) {
      console.error(
        'Razorpay checkout flow ended before normal verification:',
        paymentFlowError,
      );

      const recovered =
        await recoverPayment();

      if (recovered) {
        return recovered;
      }

      throw paymentFlowError;
    }

    if (
      !payment?.razorpay_order_id ||
      !payment?.razorpay_payment_id ||
      !payment?.razorpay_signature
    ) {
      const recovered =
        await recoverPayment();

      if (recovered) {
        return recovered;
      }

      throw new Error(
        'Razorpay returned an incomplete payment response. No captured payment could be confirmed.',
      );
    }

    const {
      data: verification,
      error: verificationError,
    } = await supabase.functions.invoke(
      'verify-razorpay-payment',
      {
        body: {
          chalega_order_id:
            chalegaOrderId,
          razorpay_order_id:
            payment.razorpay_order_id,
          razorpay_payment_id:
            payment.razorpay_payment_id,
          razorpay_signature:
            payment.razorpay_signature,
        },
      },
    );

    if (verificationError) {
      console.error(
        'Payment verification error:',
        verificationError,
      );

      const recovered =
        await recoverPayment();

      if (recovered) {
        return recovered;
      }

      throw new Error(
        'Payment could not be verified. No captured payment could be confirmed. Please do not place another order until we confirm the payment.',
      );
    }

    if (
      !verification ||
      verification.verified !== true
    ) {
      console.error(
        'Payment verification failed:',
        verification,
      );

      const recovered =
        await recoverPayment();

      if (recovered) {
        return recovered;
      }

      throw new Error(
        verification?.error ||
          'Payment verification failed. Please contact Chalega support before trying again.',
      );
    }

    return {
      razorpayOrderId:
        payment.razorpay_order_id,
      razorpayPaymentId:
        payment.razorpay_payment_id,
    };
  };

  const placeOrder = async () => {
    if (selectedProducts.length === 0) {
      Alert.alert(
        'Your cart is empty',
        'Please return to Shop to Feed and add a product.',
      );
      return;
    }

    if (!name.trim()) {
      Alert.alert(
        'Missing information',
        'Please enter your name.',
      );
      return;
    }

    if (phone.trim().length !== 10) {
      Alert.alert(
        'Invalid mobile number',
        'Please enter a valid 10-digit mobile number.',
      );
      return;
    }

    if (!address.trim()) {
      Alert.alert(
        'Missing address',
        'Please enter your delivery address.',
      );
      return;
    }

    if (!area.trim()) {
      Alert.alert(
        'Missing area',
        'Please enter your area or locality.',
      );
      return;
    }

    if (pin.trim().length !== 6) {
      Alert.alert(
        'Invalid PIN code',
        'Please enter your 6-digit PIN code.',
      );
      return;
    }

    try {
      setSaving(true);

      const createdAt =
        new Date().toISOString();

      const deliveryDeadline =
        getDeliveryDeadline(createdAt);

      const orderId =
        generatePublicOrderId();

    const dbOrder =
  await createSupabaseOrder({
    publicOrderId: orderId,
  });

      if (paymentMethod === 'online') {
        await startOnlinePayment({
          chalegaOrderId: dbOrder.id,
          publicOrderId: dbOrder.order_id,
        });
      }

      await finishOrder({
        orderId: dbOrder.order_id,
        total: dbOrder.total,
        deliveryDeadline: dbOrder.delivery_deadline,
      });
    } catch (error: any) {
      console.error(
        'Order/payment error:',
        error,
      );
      const message =
        error?.message ||
        'We could not complete your order. Please try again.';

      if (
        message
          .toLowerCase()
          .includes('cancel')      ) {
        Alert.alert(
          'Payment Cancelled',
          'Payment was cancelled or could not be completed. Your order may still exist, and payment is not confirmed. Please check My Orders or contact Chalega support before trying again.',
        );
      } else {
        Alert.alert(
          'Order / Payment Error',
          message,
        );
      }
    } finally {
      setSaving(false);
    }
  };

  // Inline validation state (presentation only; placeOrder still validates).
  const [attempted, setAttempted] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  /* ---------------------------------------------------------------- */
  /* UI — presentation only. Order, payment and verification logic   */
  /* above is unchanged.                                              */
  /* ---------------------------------------------------------------- */

  const fieldErrors = {
    name: !name.trim() ? 'Enter your name.' : null,
    phone: phone.trim().length !== 10 ? 'Enter a 10-digit mobile number.' : null,
    address: !address.trim() ? 'Enter your delivery address.' : null,
    area: !area.trim() ? 'Enter your area or locality.' : null,
    pin: pin.trim().length !== 6 ? 'Enter your 6-digit PIN code.' : null,
  };

  const showError = (field: keyof typeof fieldErrors) =>
    attempted || touched[field] ? fieldErrors[field] : null;

  const markTouched = (field: keyof typeof fieldErrors) =>
    setTouched((t) => ({ ...t, [field]: true }));

  const onPlaceOrder = () => {
    setAttempted(true);
    placeOrder();
  };

  const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

  if (selectedProducts.length === 0) {
    return (
      <Screen
        edges={['top', 'bottom']}
        header={
          <ScreenHeader title="Checkout" onBack={() => router.replace('/shop')} />
        }
      >
        <Card>
          <EmptyState
            icon="cart-outline"
            title="Nothing to check out"
            message="Your cart is empty. Add something fresh from the Shop first."
            actionLabel="Go to Shop"
            onAction={() => router.replace('/shop')}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Screen
        edges={['top', 'bottom']}
        header={
          <ScreenHeader
            title="Checkout"
            subtitle={`${itemCount} item${itemCount === 1 ? '' : 's'}`}
            onBack={() => router.replace('/shop')}
          />
        }
        footer={
          <View style={styles.footerBar}>
            <View style={styles.flex}>
              <AppText variant="caption" tone="muted">
                {paymentMethod === 'online' ? 'Pay now' : 'Pay on delivery'}
              </AppText>
              <AppText variant="heading" style={styles.tabular}>
                {rupees(orderTotal)}
              </AppText>
            </View>
            <Button
              label={
                saving
                  ? paymentMethod === 'online'
                    ? 'Processing…'
                    : 'Saving…'
                  : paymentMethod === 'online'
                    ? 'Pay & place order'
                    : 'Place order'
              }
              icon={paymentMethod === 'online' ? 'lock-closed' : 'checkmark'}
              loading={saving}
              disabled={saving}
              onPress={onPlaceOrder}
            />
          </View>
        }
      >
        {saving && paymentMethod === 'online' ? (
          <Card style={styles.processing}>
            <View style={styles.rowGap}>
              <Ionicons name="time-outline" size={20} color={colors.info} />
              <AppText variant="caption" style={styles.flex}>
                We’re confirming your payment with Razorpay. Please keep the app open and don’t place
                another order.
              </AppText>
            </View>
          </Card>
        ) : null}

        {/* Delivery details */}
        <SectionTitle title="Delivery details" first />
        <Card>
          <TextField
            label="Full name"
            value={name}
            onChangeText={setName}
            onBlur={() => markTouched('name')}
            placeholder="Your full name"
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            error={showError('name')}
            editable={!saving}
          />
          <TextField
            label="Mobile number"
            value={phone}
            onChangeText={(text) => setPhone(text.replace(/\D/g, ''))}
            onBlur={() => markTouched('phone')}
            placeholder="10-digit mobile number"
            keyboardType="number-pad"
            maxLength={10}
            autoComplete="tel"
            textContentType="telephoneNumber"
            error={showError('phone')}
            hint="The delivery partner may call this number."
            editable={!saving}
          />
          <TextField
            label="Delivery address"
            value={address}
            onChangeText={setAddress}
            onBlur={() => markTouched('address')}
            placeholder="House / flat / street"
            multiline
            autoComplete="street-address"
            error={showError('address')}
            editable={!saving}
          />
          <View style={styles.twoCol}>
            <View style={styles.flex}>
              <TextField
                label="Area / locality"
                value={area}
                onChangeText={setArea}
                onBlur={() => markTouched('area')}
                placeholder="Area"
                autoCapitalize="words"
                error={showError('area')}
                editable={!saving}
              />
            </View>
            <View style={styles.pinCol}>
              <TextField
                label="PIN code"
                value={pin}
                onChangeText={(text) => setPin(text.replace(/\D/g, ''))}
                onBlur={() => markTouched('pin')}
                placeholder="6 digits"
                keyboardType="number-pad"
                maxLength={6}
                autoComplete="postal-code"
                error={showError('pin')}
                editable={!saving}
              />
            </View>
          </View>

          <Button
            label={
              locating
                ? 'Getting location…'
                : deliveryLocation
                  ? 'Location pinned · update'
                  : 'Use my current location'
            }
            icon={deliveryLocation ? 'checkmark-circle' : 'locate'}
            variant="secondary"
            fullWidth
            loading={locating}
            disabled={locating || saving}
            onPress={pinCurrentLocation}
          />
          <AppText variant="caption" tone="subtle" style={styles.mt8}>
            Optional. GPS helps match your order with nearby delivery partners.
          </AppText>
        </Card>

        {/* Items */}
        <SectionTitle title="Your order" />
        <Card padded={false}>
          {selectedProducts.map((product, index) => (
            <View key={product.id} style={[styles.itemRow, index > 0 && styles.divider]}>
              <View style={styles.thumb}>
                <AppText style={styles.emoji}>{product.emoji}</AppText>
              </View>
              <View style={styles.flex}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {product.name}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {product.quantity} × {rupees(product.price)} / {product.unit}
                </AppText>
              </View>
              <AppText variant="bodyStrong" style={styles.tabular}>
                {rupees(product.price * (product.quantity || 0))}
              </AppText>
            </View>
          ))}
        </Card>

        {/* Delivery */}
        <SectionTitle title="Delivery" />
        <RadioOption
          title="Chalega 24-hour delivery"
          description="Delivered within 24 hours of placing your order."
          icon="bicycle"
          selected={delivery === 'Chalega 24-Hour'}
          onPress={() => setDelivery('Chalega 24-Hour')}
          disabled={saving}
        />

        {/* Payment */}
        <SectionTitle title="Payment" />
        <View style={styles.options}>
          <RadioOption
            title="Pay online"
            description="UPI, cards, net banking and other Razorpay methods."
            icon="card"
            selected={paymentMethod === 'online'}
            onPress={() => setPaymentMethod('online')}
            disabled={saving}
          />
          <RadioOption
            title="Cash on delivery"
            description="Pay when your order arrives."
            icon="cash"
            selected={paymentMethod === 'cod'}
            onPress={() => setPaymentMethod('cod')}
            disabled={saving}
          />
        </View>
        {paymentMethod === 'online' ? (
          <View style={[styles.rowGap, styles.mt8]}>
            <Ionicons name="shield-checkmark" size={16} color={colors.success} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              Processed securely by Razorpay. Chalega verifies the payment before confirming your
              order.
            </AppText>
          </View>
        ) : null}

        {/* Summary */}
        <SectionTitle title="Summary" />
        <Card>
          <SummaryRow label={`Items (${itemCount})`} value={rupees(subtotal)} />
          <SummaryRow
            label="Delivery"
            value={deliveryFee === 0 ? 'Free' : rupees(deliveryFee)}
            highlight={deliveryFee === 0}
          />
          <AppText variant="caption" tone={subtotal >= FREE_DELIVERY_THRESHOLD ? 'success' : 'subtle'}>
            {subtotal >= FREE_DELIVERY_THRESHOLD
              ? 'You unlocked free delivery.'
              : `Add ${rupees(FREE_DELIVERY_THRESHOLD - subtotal)} more for free delivery.`}
          </AppText>
          <View style={styles.summaryDivider} />
          <SummaryRow label="Total" value={rupees(orderTotal)} strong />
          <AppText variant="caption" tone="subtle" style={styles.mt8}>
            The final amount is confirmed by our server when your order is created.
          </AppText>
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
}

function SectionTitle({ title, first = false }: { title: string; first?: boolean }) {
  return (
    <AppText
      variant="heading"
      accessibilityRole="header"
      style={first ? styles.sectionFirst : styles.section}
    >
      {title}
    </AppText>
  );
}

function SummaryRow({
  label,
  value,
  strong = false,
  highlight = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
  highlight?: boolean;
}) {
  return (
    <View style={styles.summaryRow}>
      <AppText variant={strong ? 'subheading' : 'body'} tone={strong ? 'default' : 'muted'}>
        {label}
      </AppText>
      <AppText
        variant={strong ? 'heading' : 'bodyStrong'}
        tone={highlight ? 'success' : 'default'}
        style={styles.tabular}
      >
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  mt8: { marginTop: space.sm },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  sectionFirst: { marginBottom: space.md },
  section: { marginTop: space.xxl, marginBottom: space.md },
  processing: { backgroundColor: colors.infoSoft, borderColor: colors.infoSoft, marginBottom: space.lg },
  twoCol: { flexDirection: 'row', gap: space.md },
  pinCol: { width: 120 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  thumb: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 22, lineHeight: 28 },
  options: { gap: space.sm },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.xs,
  },
  summaryDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: space.sm,
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.gutter,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
