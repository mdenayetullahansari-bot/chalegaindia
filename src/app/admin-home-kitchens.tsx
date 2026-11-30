import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import {
  getAdminHomeKitchens,
  getAdminHomeKitchenItems,
  getAdminHomeKitchenOrders,
  setAdminHomeKitchenStatus,
  setAdminHomeKitchenItemStatus,
  setAdminHomeKitchenOrderStatus,
  reviewHomeKitchenFssai,
  reviewHomeKitchenHygiene,
  collectHomeKitchenCodPayment,
  AdminKitchen,
  AdminKitchenItem,
  AdminHomeKitchenOrder,
} from '@/services/adminHomeKitchenService';
import { confirmAction, notify, promptText } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles, humanize, money } from '@/components/admin/AdminParts';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, SectionHeader, Stat, StatusPill, radius, space, tones } from '@/ui';

export default function AdminHomeKitchens() {
  const [k, setK] = useState<AdminKitchen[]>([]);
  const [i, setI] = useState<AdminKitchenItem[]>([]);
  const [o, setO] = useState<AdminHomeKitchenOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [a, b, c] = await Promise.all([getAdminHomeKitchens(), getAdminHomeKitchenItems(), getAdminHomeKitchenOrders()]);
      setK(a);
      setI(b);
      setO(c);
    } catch (e: any) {
      setError(e?.message || 'Could not load Home Kitchens');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Same calls and rules as before; dialogs now work on native as well as web.
  const verifyFssai = async (x: AdminKitchen) => {
    try {
      await reviewHomeKitchenFssai(x.id, 'verified');
      await load();
    } catch (e: any) {
      notify(e?.message || 'Could not verify FSSAI');
    }
  };
  const rejectFssai = async (x: AdminKitchen) => {
    const r = await promptText('Reason for FSSAI rejection?');
    if (r === null) return;
    try {
      await reviewHomeKitchenFssai(x.id, 'rejected', r || 'FSSAI verification failed');
      await load();
    } catch (e: any) {
      notify(e?.message || 'Could not reject FSSAI');
    }
  };
  const verifyHygiene = async (x: AdminKitchen) => {
    try {
      await reviewHomeKitchenHygiene(x.id, 'verified');
      await load();
    } catch (e: any) {
      notify(e?.message || 'Could not verify hygiene');
    }
  };
  const rejectHygiene = async (x: AdminKitchen) => {
    const r = await promptText('Reason for hygiene rejection?');
    if (r === null) return;
    try {
      await reviewHomeKitchenHygiene(x.id, 'rejected', r || 'Hygiene verification failed');
      await load();
    } catch (e: any) {
      notify(e?.message || 'Could not reject hygiene');
    }
  };
  const approve = async (x: AdminKitchen) => {
    if (x.fssai_status !== 'verified' || x.hygiene_status !== 'verified') {
      notify('Verify both FSSAI and hygiene before approving this kitchen.');
      return;
    }
    if (!(await confirmAction('Approve this kitchen and allow orders?', 'Approve'))) return;
    try {
      await setAdminHomeKitchenStatus(x.id, 'approved');
      await load();
    } catch (e: any) {
      notify(e?.message || 'Could not approve kitchen');
    }
  };
  const reject = async (x: AdminKitchen) => {
    if (!(await confirmAction('Reject this kitchen?', 'Reject'))) return;
    try {
      await setAdminHomeKitchenStatus(x.id, 'rejected', x.fssai_status, x.hygiene_status);
      await load();
    } catch (e: any) {
      notify(e?.message || 'Could not reject kitchen');
    }
  };
  const approveItem = async (x: AdminKitchenItem) => {
    if (!(await confirmAction('Approve this menu item?', 'Approve'))) return;
    try {
      await setAdminHomeKitchenItemStatus(x.id, 'approved');
      await load();
    } catch (e: any) {
      notify(e?.message || 'Could not approve item');
    }
  };
  const collectCod = async (x: AdminHomeKitchenOrder) => {
    if (!(await confirmAction(`Collect ₹${Number(x.total).toLocaleString('en-IN')} COD payment from the customer?`, 'Collected'))) return;
    try {
      await collectHomeKitchenCodPayment(x.order_id);
      await load();
    } catch (e: any) {
      notify(e?.message || 'Could not collect COD payment');
    }
  };
  const complete = async (x: AdminHomeKitchenOrder) => {
    if (!(await confirmAction('Complete this order after COD payment has been collected?', 'Complete'))) return;
    try {
      await setAdminHomeKitchenOrderStatus(x.order_id, 'completed');
      await load();
    } catch (e: any) {
      notify(e?.message || 'Could not complete order');
    }
  };

  const header = <ScreenHeader title="Home kitchens" subtitle="Admin" fallbackHref="/admin" />;

  if (loading && k.length === 0 && o.length === 0 && i.length === 0) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading Home Kitchens…" />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={false} onRefresh={load}>
      <AdminIntro eyebrow="Community commerce" title="Home kitchen control" subtitle="Verify kitchens and menu items before customers can order." />

      {error ? (
        <Card>
          <ErrorState title="Couldn’t load Home Kitchens" message={error} onRetry={load} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label="Kitchens" icon="restaurant" tone="points" value={String(k.length)} />
            <Stat label="Kitchen review" icon="time" tone="warning" value={String(k.filter((x) => x.status === 'pending').length)} />
            <Stat label="Menu review" icon="list" tone="warning" value={String(i.filter((x) => x.status === 'pending').length)} />
          </View>

          {/* Kitchens */}
          <SectionHeader title="Kitchens" />
          {k.length === 0 ? (
            <SoftEmpty text="No Home Kitchen applications." />
          ) : (
            <View style={adminStyles.list}>
              {k.map((x) => (
                <Card key={x.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{x.kitchen_name}</AppText>
                      <AppText variant="caption" tone="muted">
                        {x.display_name} · {x.locality || 'Kolkata'} · {x.item_count} menu items
                        {x.women_led ? ' · Women-led' : ''}
                      </AppText>
                    </View>
                    <AdminStatus status={x.status} />
                  </View>
                  <View style={styles.checks}>
                    <StatusPill label={`FSSAI: ${humanize(x.fssai_status)}`} tone={x.fssai_status === 'verified' ? 'success' : x.fssai_status === 'rejected' ? 'danger' : 'warning'} />
                    <StatusPill label={`Hygiene: ${humanize(x.hygiene_status)}`} tone={x.hygiene_status === 'verified' ? 'success' : x.hygiene_status === 'rejected' ? 'danger' : 'warning'} />
                  </View>
                  {x.fssai_number ? <Field label="FSSAI number" value={x.fssai_number} /> : null}
                  {x.fssai_document_ref ? <Field label="Document ref" value="Added" /> : null}

                  {x.status !== 'rejected' ? (
                    <View style={adminStyles.actions}>
                      {x.fssai_status !== 'verified' ? (
                        <>
                          <Button label="Verify FSSAI" size="sm" icon="shield-checkmark" onPress={() => verifyFssai(x)} />
                          <Button label="Reject FSSAI" size="sm" variant="secondary" onPress={() => rejectFssai(x)} />
                        </>
                      ) : null}
                      {x.hygiene_status !== 'verified' ? (
                        <>
                          <Button label="Verify hygiene" size="sm" icon="sparkles" onPress={() => verifyHygiene(x)} />
                          <Button label="Reject hygiene" size="sm" variant="secondary" onPress={() => rejectHygiene(x)} />
                        </>
                      ) : null}
                      {x.status !== 'approved' && x.fssai_status === 'verified' && x.hygiene_status === 'verified' ? (
                        <Button label="Approve kitchen" size="sm" icon="checkmark" onPress={() => approve(x)} />
                      ) : null}
                      {x.status === 'pending' ? <Button label="Reject kitchen" size="sm" variant="danger" onPress={() => reject(x)} /> : null}
                    </View>
                  ) : null}
                </Card>
              ))}
            </View>
          )}

          {/* Orders */}
          <SectionHeader title="Kitchen orders" />
          {o.length === 0 ? (
            <SoftEmpty text="No Home Kitchen orders." />
          ) : (
            <View style={adminStyles.list}>
              {o.map((x) => (
                <Card key={x.order_id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="bodyStrong" selectable>
                        {x.order_id}
                      </AppText>
                      <AppText variant="caption" tone="muted">
                        {x.kitchen_name} · {x.item_title} × {x.quantity}
                      </AppText>
                    </View>
                    <AdminStatus status={x.status} />
                  </View>
                  <View style={adminStyles.divider} />
                  <Field label="Customer" value={x.customer_name} />
                  <Field label="Area" value={x.delivery_area || 'Kolkata'} />
                  <Field label="Total" value={money(Number(x.total))} />
                  <Field label="Payment" value={`${x.payment_method.toUpperCase()} · ${humanize(x.payment_status)}`} />

                  {x.status === 'ready' ? (
                    <View style={[styles.note, { backgroundColor: tones.info.bg }]}>
                      <Ionicons name="bicycle" size={16} color={tones.info.fg} />
                      <AppText variant="caption" style={adminStyles.flex}>
                        Delivery network active, waiting for a partner.
                      </AppText>
                    </View>
                  ) : x.status === 'delivered' && x.payment_status !== 'collected' ? (
                    <Button label={`Collect COD ${money(Number(x.total))}`} size="sm" icon="cash-outline" fullWidth onPress={() => collectCod(x)} style={styles.mt12} />
                  ) : x.status === 'delivered' && x.payment_status === 'collected' ? (
                    <Button label="Mark completed" size="sm" icon="checkmark-done" fullWidth onPress={() => complete(x)} style={styles.mt12} />
                  ) : x.status === 'completed' && x.payment_status !== 'collected' ? (
                    <View style={[styles.note, { backgroundColor: tones.warning.bg }]}>
                      <Ionicons name="warning" size={16} color={tones.warning.fg} />
                      <AppText variant="caption" style={adminStyles.flex}>
                        Completed, but payment is still {humanize(x.payment_status).toLowerCase()}. Please review.
                      </AppText>
                    </View>
                  ) : null}
                </Card>
              ))}
            </View>
          )}

          {/* Menu */}
          <SectionHeader title="Menu items" />
          {i.length === 0 ? (
            <SoftEmpty text="No menu items awaiting review." />
          ) : (
            <View style={adminStyles.list}>
              {i.map((x) => (
                <Card key={x.id}>
                  <View style={adminStyles.head}>
                    <AppText style={styles.emoji}>{x.emoji}</AppText>
                    <View style={adminStyles.flex}>
                      <AppText variant="bodyStrong">{x.title}</AppText>
                      <AppText variant="caption" tone="muted">
                        {x.kitchen_name} · {money(Number(x.price))} / {x.unit} · {x.quantity_available} available
                      </AppText>
                    </View>
                    <AdminStatus status={x.status} />
                  </View>
                  {x.status === 'pending' ? (
                    <Button label="Approve menu item" size="sm" icon="checkmark" fullWidth onPress={() => approveItem(x)} style={styles.mt12} />
                  ) : null}
                </Card>
              ))}
            </View>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  mt12: { marginTop: space.md },
  emoji: { fontSize: 24, lineHeight: 30 },
  checks: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.md, marginBottom: space.xs },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.md,
  },
});
