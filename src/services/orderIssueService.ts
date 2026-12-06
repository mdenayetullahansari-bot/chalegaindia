/**
 * Order problems ("Report a problem", launch item 5).
 *
 * Customers report a problem with one of their own orders; staff (admins and
 * order managers) work through the queue in Admin → Order problems.
 * Database: supabase/migrations/20261207090000_order_issues.sql.
 */
import { LEGAL_CONTACT } from '@/lib/legal';
import { supabase } from '@/lib/supabase';

export type OrderSource = 'shop' | 'home_kitchen';
export type IssueReason =
  | 'not_delivered'
  | 'wrong_item'
  | 'damaged'
  | 'missing_item'
  | 'payment_refund'
  | 'other';
export type IssueStatus = 'open' | 'in_progress' | 'resolved';

export const ISSUE_REASONS: { value: IssueReason; title: string; description: string }[] = [
  { value: 'not_delivered', title: 'Not delivered', description: 'The order hasn’t arrived.' },
  { value: 'missing_item', title: 'Something is missing', description: 'One or more items weren’t in the order.' },
  { value: 'wrong_item', title: 'Wrong item', description: 'I got something I didn’t order.' },
  { value: 'damaged', title: 'Damaged or spoiled', description: 'An item was broken, leaking or not fresh.' },
  { value: 'payment_refund', title: 'Payment or refund', description: 'Charged wrongly, or waiting for a refund.' },
  { value: 'other', title: 'Something else', description: 'Tell us in your own words.' },
];

export const ISSUE_STATUS_LABEL: Record<IssueStatus, string> = {
  open: 'Reported',
  in_progress: 'Being looked at',
  resolved: 'Resolved',
};

export function reasonTitle(reason: string): string {
  return ISSUE_REASONS.find((r) => r.value === reason)?.title ?? 'Problem';
}

export type OrderIssue = {
  id: string;
  order_source: OrderSource;
  order_id: string;
  reason: IssueReason;
  details: string | null;
  status: IssueStatus;
  staff_note: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
};

export type AdminOrderIssue = OrderIssue & {
  customer_name: string | null;
  customer_phone: string | null;
  order_status: string | null;
  order_total: number | null;
  payment_method: string | null;
  payment_status: string | null;
};

const COLUMNS =
  'id, order_source, order_id, reason, details, status, staff_note, created_at, updated_at, resolved_at';

/** The latest problem the signed-in person reported for this order, if any. */
export async function getMyIssueForOrder(source: OrderSource, orderId: string): Promise<OrderIssue | null> {
  const { data, error } = await supabase
    .from('chalega_order_issues')
    .select(COLUMNS)
    .eq('order_source', source)
    .eq('order_id', orderId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as OrderIssue | null) ?? null;
}

/** Every problem the signed-in person has reported, newest first. */
export async function listMyIssues(): Promise<OrderIssue[]> {
  const { data, error } = await supabase
    .from('chalega_order_issues')
    .select(COLUMNS)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data as OrderIssue[]) ?? [];
}

export async function reportOrderIssue(input: {
  source: OrderSource;
  orderId: string;
  reason: IssueReason;
  details?: string;
}): Promise<OrderIssue> {
  const { data, error } = await supabase.rpc('report_order_issue', {
    p_order_source: input.source,
    p_order_id: input.orderId,
    p_reason: input.reason,
    p_details: input.details?.trim() || null,
  });
  if (error) throw new Error(error.message);
  return data as OrderIssue;
}

export async function adminListOrderIssues(status?: IssueStatus): Promise<AdminOrderIssue[]> {
  const { data, error } = await supabase.rpc('admin_list_order_issues', { p_status: status ?? null });
  if (error) throw new Error(error.message);
  return (data as AdminOrderIssue[]) ?? [];
}

export async function adminUpdateOrderIssue(id: string, status: IssueStatus, note?: string): Promise<OrderIssue> {
  const { data, error } = await supabase.rpc('admin_update_order_issue', {
    p_issue_id: id,
    p_status: status,
    p_note: note?.trim() || null,
  });
  if (error) throw new Error(error.message);
  return data as OrderIssue;
}

/** WhatsApp chat link to support, with the order number in the message. */
export function supportWhatsAppUrl(orderId?: string): string | null {
  const number = LEGAL_CONTACT.whatsapp.replace(/\D/g, '');
  if (!number) return null;
  const text = orderId ? `Hi, I need help with my Chalega Kolkata order ${orderId}.` : 'Hi, I need help with Chalega Kolkata.';
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

/** mailto: link to support, with the order number in the subject. */
export function supportEmailUrl(orderId?: string): string | null {
  const email = LEGAL_CONTACT.email;
  if (!email) return null;
  const subject = orderId ? `Help with order ${orderId}` : 'Help with Chalega Kolkata';
  return `mailto:${email}?subject=${encodeURIComponent(subject)}`;
}
