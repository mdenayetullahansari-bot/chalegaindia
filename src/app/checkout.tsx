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
import { useT } from '@/lib/i18n';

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
  const t = useT();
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
        throw new Error(t.checkout.locationPermission);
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
        t.checkout.locationPinned,
        t.checkout.locationPinnedBody
      );
    } catch (error: any) {
      Alert.alert(
        t.checkout.locationFailed,
        error?.message || t.checkout.locationOff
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
        t.checkout.emptyCartTitle,
        t.checkout.emptyCartBody,
      );
      return;
    }

    if (!name.trim()) {
      Alert.alert(
        t.checkout.missingInfo,
        t.checkout.enterNameAlert,
      );
      return;
    }

    if (phone.trim().length !== 10) {
      Alert.alert(
        t.checkout.invalidPhone,
        t.checkout.invalidPhoneBody,
      );
      return;
    }

    if (!address.trim()) {
      Alert.alert(
        t.checkout.missingAddress,
        t.checkout.missingAddressBody,
      );
      return;
    }

    if (!area.trim()) {
      Alert.alert(
        t.checkout.missingArea,
        t.checkout.missingAreaBody,
      );
      return;
    }

    if (pin.trim().length !== 6) {
      Alert.alert(
        t.checkout.invalidPin,
        t.checkout.invalidPinBody,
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
        t.checkout.orderFailed;

      if (
        message
          .toLowerCase()
          .includes('cancel')      ) {
        Alert.alert(
          t.checkout.paymentCancelled,
          t.checkout.paymentCancelledBody,
        );
      } else {
        Alert.alert(
          t.checkout.orderError,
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
    name: !name.trim() ? t.checkout.nameError : null,
    phone: phone.trim().length !== 10 ? t.checkout.phoneError : null,
    address: !address.trim() ? t.checkout.addressError : null,
    area: !area.trim() ? t.checkout.areaError : null,
    pin: pin.trim().length !== 6 ? t.checkout.pinError : null,
  };

  const showError = (field: keyof typeof fieldErrors) =>
    attempted || touched[field] ? fieldErrors[field] : null;

  const markTouched = (field: keyof typeof fieldErrors) =>
    setTouched((prev) => ({ ...prev, [field]: true }));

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
          <ScreenHeader title={t.checkout.title} onBack={() => router.replace('/shop')} />
        }
      >
        <Card>
          <EmptyState
            icon="cart-outline"
            title={t.checkout.nothingTitle}
            message={t.checkout.nothingBody}
            actionLabel={t.checkout.goToShop}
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
            title={t.checkout.title}
            subtitle={t.checkout.itemCount(itemCount)}
            onBack={() => router.replace('/shop')}
          />
        }
        footer={
          <View style={styles.footerBar}>
            <View style={styles.flex}>
              <AppText variant="caption" tone="muted">
                {paymentMethod === 'online' ? t.checkout.payNow : t.checkout.payOnDelivery}
              </AppText>
              <AppText variant="heading" style={styles.tabular}>
                {rupees(orderTotal)}
              </AppText>
            </View>
            <Button
              label={
                saving
                  ? paymentMethod === 'online'
                    ? t.checkout.processing
                    : t.checkout.saving
                  : paymentMethod === 'online'
                    ? t.checkout.payAndPlace
                    : t.checkout.placeOrder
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
                {t.checkout.confirmingPayment}
              </AppText>
            </View>
          </Card>
        ) : null}

        {/* Delivery details */}
        <SectionTitle title={t.checkout.deliveryDetails} first />
        <Card>
          <TextField
            label={t.checkout.fullName}
            value={name}
            onChangeText={setName}
            onBlur={() => markTouched('name')}
            placeholder={t.checkout.fullNamePlaceholder}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            error={showError('name')}
            editable={!saving}
          />
          <TextField
            label={t.checkout.mobile}
            value={phone}
            onChangeText={(text) => setPhone(text.replace(/\D/g, ''))}
            onBlur={() => markTouched('phone')}
            placeholder={t.checkout.mobilePlaceholder}
            keyboardType="number-pad"
            maxLength={10}
            autoComplete="tel"
            textContentType="telephoneNumber"
            error={showError('phone')}
            hint={t.checkout.mobileHint}
            editable={!saving}
          />
          <TextField
            label={t.checkout.address}
            value={address}
            onChangeText={setAddress}
            onBlur={() => markTouched('address')}
            placeholder={t.checkout.addressPlaceholder}
            multiline
            autoComplete="street-address"
            error={showError('address')}
            editable={!saving}
          />
          <View style={styles.twoCol}>
            <View style={styles.flex}>
              <TextField
                label={t.checkout.area}
                value={area}
                onChangeText={setArea}
                onBlur={() => markTouched('area')}
                placeholder={t.checkout.areaPlaceholder}
                autoCapitalize="words"
                error={showError('area')}
                editable={!saving}
              />
            </View>
            <View style={styles.pinCol}>
              <TextField
                label={t.checkout.pin}
                value={pin}
                onChangeText={(text) => setPin(text.replace(/\D/g, ''))}
                onBlur={() => markTouched('pin')}
                placeholder={t.checkout.pinPlaceholder}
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
                ? t.checkout.gettingLocation
                : deliveryLocation
                  ? t.checkout.locationUpdate
                  : t.checkout.useLocation
            }
            icon={deliveryLocation ? 'checkmark-circle' : 'locate'}
            variant="secondary"
            fullWidth
            loading={locating}
            disabled={locating || saving}
            onPress={pinCurrentLocation}
          />
          <AppText variant="caption" tone="subtle" style={styles.mt8}>
            {t.checkout.locationNote}
          </AppText>
        </Card>

        {/* Items */}
        <SectionTitle title={t.checkout.yourOrder} />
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
        <SectionTitle title={t.checkout.delivery} />
        <RadioOption
          title={t.checkout.deliveryTitle}
          description={t.checkout.deliveryBody}
          icon="bicycle"
          selected={delivery === 'Chalega 24-Hour'}
          onPress={() => setDelivery('Chalega 24-Hour')}
          disabled={saving}
        />

        {/* Payment */}
        <SectionTitle title={t.checkout.payment} />
        <View style={styles.options}>
          <RadioOption
            title={t.checkout.payOnline}
            description={t.checkout.payOnlineBody}
            icon="card"
            selected={paymentMethod === 'online'}
            onPress={() => setPaymentMethod('online')}
            disabled={saving}
          />
          <RadioOption
            title={t.checkout.cod}
            description={t.checkout.codBody}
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
              {t.checkout.secureNote}
            </AppText>
          </View>
        ) : null}

        {/* Summary */}
        <SectionTitle title={t.checkout.summary} />
        <Card>
          <SummaryRow label={t.checkout.itemsLine(itemCount)} value={rupees(subtotal)} />
          <SummaryRow
            label={t.checkout.delivery}
            value={deliveryFee === 0 ? t.checkout.free : rupees(deliveryFee)}
            highlight={deliveryFee === 0}
          />
          <AppText variant="caption" tone={subtotal >= FREE_DELIVERY_THRESHOLD ? 'success' : 'subtle'}>
            {subtotal >= FREE_DELIVERY_THRESHOLD
              ? t.checkout.freeUnlocked
              : t.checkout.addMoreForFree(rupees(FREE_DELIVERY_THRESHOLD - subtotal))}
          </AppText>
          <View style={styles.summaryDivider} />
          <SummaryRow label={t.checkout.total} value={rupees(orderTotal)} strong />
          <AppText variant="caption" tone="subtle" style={styles.mt8}>
            {t.checkout.serverNote}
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
