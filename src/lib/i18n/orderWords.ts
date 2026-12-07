/**
 * Words for order values stored in the database (status, payment method,
 * payment status). Unknown values are shown as stored, so a new status
 * never disappears from the screen.
 */
import type { Strings } from './en';

const key = (value?: string | null) =>
  String(value ?? '').trim().toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ');

export function orderStatusWord(t: Strings, value?: string | null): string {
  return t.orders.status[key(value)] ?? String(value ?? '').trim();
}

export function paymentMethodWord(t: Strings, value?: string | null): string | null {
  return t.orders.paymentMethod[key(value)] ?? null;
}

export function paymentStatusWord(t: Strings, value?: string | null): string | null {
  return t.orders.paymentStatus[key(value)] ?? null;
}
