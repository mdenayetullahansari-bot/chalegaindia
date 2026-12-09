/**
 * Pay It Forward basket gifts: a customer buys a basket for a verified
 * neighbour as a normal Chalega sale (not a donation, not tax-deductible).
 *
 * Database functions: supabase/migrations/20261203110000_pif_basket_gifts.sql.
 * Payment uses the same Edge Functions as checkout (create-razorpay-order,
 * verify-razorpay-payment, recover-razorpay-payment). The payment steps are
 * copied from src/app/checkout.tsx rather than shared, so checkout is not
 * touched. Android/iOS app only: no web checkout for gifts.
 *
 * Only used while FEATURES.payItForwardPayments is on.
 */
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';
import { colors } from '@/ui';

const n = (v: unknown) => Number(v) || 0;

export const PIF_GIFT_MAX_QUANTITY = 5;

/** True for a Pay It Forward gift order row (works before and after the migration). */
export function isPifGiftOrder(row: { order_kind?: string | null; products?: unknown }): boolean {
  if (row.order_kind === 'pif_gift') return true;
  const first = Array.isArray(row.products) ? row.products[0] : null;
  return Boolean(first && typeof first === 'object' && (first as { pif_gift?: unknown }).pif_gift === true);
}

export type PifGiftSummary = {
  bought: number;
  bought_value: number;
  delivered: number;
  delivered_value: number;
  on_the_way: number;
  waiting: number;
  waiting_value: number;
};

export type MyPifGift = {
  order_id: string;
  created_at: string;
  basket_name: string;
  emoji: string;
  quantity: number;
  total: number;
  payment_status: 'pending' | 'paid' | 'failed' | 'refunded' | string;
  delivered: number;
  on_the_way: number;
  waiting: number;
};

export async function getPifGiftSummary(): Promise<PifGiftSummary> {
  const { data, error } = await supabase.rpc('get_pif_gift_summary');
  if (error) throw error;
  const r = ((data ?? [])[0] ?? {}) as Record<string, unknown>;
  return {
    bought: n(r.bought),
    bought_value: n(r.bought_value),
    delivered: n(r.delivered),
    delivered_value: n(r.delivered_value),
    on_the_way: n(r.on_the_way),
    waiting: n(r.waiting),
    waiting_value: n(r.waiting_value),
  };
}

export async function listMyPifGifts(): Promise<MyPifGift[]> {
  const { data, error } = await supabase.rpc('get_my_pif_gifts');
  if (error) throw error;
  return ((data ?? []) as MyPifGift[]).map((g) => ({
    ...g,
    quantity: n(g.quantity),
    total: n(g.total),
    delivered: n(g.delivered),
    on_the_way: n(g.on_the_way),
    waiting: n(g.waiting),
  }));
}

/** Admin: record a refund (only while every basket is waiting). The money is refunded in Razorpay. */
export async function adminMarkPifGiftRefunded(orderId: string) {
  const { data, error } = await supabase.rpc('admin_mark_pif_gift_refunded', { p_order_id: orderId });
  if (error) throw error;
  return (data ?? {}) as { order_id?: string; amount?: number; razorpay_payment_id?: string | null };
}

/* Buying ------------------------------------------------------------ */

export type PifGiftFailure = 'web' | 'guest' | 'start' | 'not_completed' | 'not_confirmed';

export class PifGiftError extends Error {
  kind: PifGiftFailure;
  orderId: string | null;
  constructor(kind: PifGiftFailure, message: string, orderId: string | null = null) {
    super(message);
    this.kind = kind;
    this.orderId = orderId;
  }
}

type RazorpayPaymentResult = {
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
};

type RazorpayOrderResponse = {
  id?: string;
  amount?: number;
  currency?: string;
  key_id?: string;
  keyId?: string;
};

/**
 * Creates the gift order, takes payment with Razorpay and confirms it on the
 * server. Resolves with the public order number once the payment is confirmed.
 */
export async function buyPifGift(basketId: string, quantity: number): Promise<{ orderId: string }> {
  if (Platform.OS === 'web') {
    throw new PifGiftError('web', 'Buying a basket is available in the Chalega Android app.');
  }

  // The sign-in saved on this phone, not a server round trip: on a slow
  // connection that call can fail and would look like "not signed in".
  // The server refuses guests itself (create_pif_gift_order).
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user || user.is_anonymous) {
    throw new PifGiftError('guest', 'Please create a Chalega account to buy a basket.');
  }

  // 1. The order: price comes from the server, never from the app.
  const { data: created, error: createError } = await supabase.rpc('create_pif_gift_order', {
    p_basket_id: basketId,
    p_quantity: quantity,
  });
  if (createError) {
    console.error('Pay It Forward: create order failed', createError);
    const slow = /abort|network request failed|failed to fetch|timed? ?out/i.test(createError.message || '');
    throw new PifGiftError(
      'start',
      slow
        ? 'The connection is slow or offline. Nothing was charged. Please try again.'
        : createError.message || 'We could not start your order. Please try again.',
    );
  }
  const row = ((created ?? [])[0] ?? null) as { id?: string; order_id?: string; total?: number } | null;
  if (!row?.id || !row.order_id) {
    throw new PifGiftError('start', 'We could not start your order. Please try again.');
  }
  const chalegaOrderId = row.id;
  const publicOrderId = row.order_id;
  const expectedPaise = Math.round(n(row.total) * 100);

  // 2. Razorpay order (same Edge Function as checkout).
  const { data: rpData, error: rpError } = await supabase.functions.invoke('create-razorpay-order', {
    body: { order_id: chalegaOrderId },
  });
  const rpOrder = rpData as RazorpayOrderResponse | null;
  const key = rpOrder?.key_id || rpOrder?.keyId;
  if (rpError || !rpOrder?.id || !key || Number(rpOrder.amount) !== expectedPaise) {
    let detail: unknown = rpOrder;
    const response = (rpError as { context?: { json?: () => Promise<unknown> } } | null)?.context;
    if (response?.json) {
      try {
        detail = await response.json();
      } catch {
        // No JSON body.
      }
    }
    console.error('Pay It Forward: Razorpay order failed', rpError?.message ?? '', detail);
    throw new PifGiftError('start', 'We could not start the online payment. Please try again.', publicOrderId);
  }
  const razorpayOrderId = rpOrder.id;

  const recover = async (): Promise<boolean> => {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const { data: recovery, error } = await supabase.functions.invoke('recover-razorpay-payment', {
        body: { chalega_order_id: chalegaOrderId, razorpay_order_id: razorpayOrderId },
      });
      if (
        !error &&
        recovery?.success === true &&
        recovery?.recovered === true &&
        recovery?.captured === true &&
        recovery?.payment_record_saved === true
      ) {
        return true;
      }
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    return false;
  };

  // 3. Razorpay checkout (native module, already in the dev build).
  let payment: RazorpayPaymentResult | undefined;
  try {
    let RazorpayCheckout: any;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy load: the native module may be missing
      const mod = require('react-native-razorpay');
      RazorpayCheckout = mod?.default || mod;
    } catch (e) {
      console.error('Pay It Forward: Razorpay module unavailable', e);
    }
    if (!RazorpayCheckout || typeof RazorpayCheckout.open !== 'function') {
      throw new PifGiftError('start', 'Online payment is not available in this app build.', publicOrderId);
    }

    payment = (await RazorpayCheckout.open({
      key,
      amount: expectedPaise,
      currency: rpOrder.currency || 'INR',
      order_id: razorpayOrderId,
      name: 'Chalega',
      description: 'Pay It Forward basket (purchase)',
      notes: { chalega_order_id: publicOrderId, chalega_order_uuid: chalegaOrderId },
      theme: { color: colors.primary },
    })) as RazorpayPaymentResult;
  } catch (flowError) {
    if (flowError instanceof PifGiftError) throw flowError;
    console.log('Pay It Forward: checkout ended before verification', flowError);
    if (await recover()) return { orderId: publicOrderId };
    throw new PifGiftError(
      'not_completed',
      'The payment was not completed. If money left your account, it will show under Your gifts once confirmed.',
      publicOrderId,
    );
  }

  if (!payment?.razorpay_order_id || !payment.razorpay_payment_id || !payment.razorpay_signature) {
    if (await recover()) return { orderId: publicOrderId };
    throw new PifGiftError('not_confirmed', 'We could not confirm the payment yet.', publicOrderId);
  }

  // 4. Server-side verification (signature, captured, exact amount).
  const { data: verification, error: verifyError } = await supabase.functions.invoke('verify-razorpay-payment', {
    body: {
      chalega_order_id: chalegaOrderId,
      razorpay_order_id: payment.razorpay_order_id,
      razorpay_payment_id: payment.razorpay_payment_id,
      razorpay_signature: payment.razorpay_signature,
    },
  });

  if (verifyError || verification?.verified !== true) {
    console.error('Pay It Forward: verification failed', verifyError ?? verification);
    if (await recover()) return { orderId: publicOrderId };
    throw new PifGiftError(
      'not_confirmed',
      'We could not confirm the payment yet. Please don’t pay again; check Your gifts in a few minutes.',
      publicOrderId,
    );
  }

  return { orderId: publicOrderId };
}
