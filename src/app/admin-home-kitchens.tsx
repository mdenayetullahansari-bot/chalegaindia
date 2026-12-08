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
import { getStrings, useT } from '@/lib/i18n';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles, humanize, money } from '@/components/admin/AdminParts';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, SectionHeader, Stat, StatusPill, radius, space, tones } from '@/ui';

/** Text for messages from handlers, read when they show. */
const ak = () => getStrings().adminKitchens;

export default function AdminHomeKitchens() {
  const t = useT();
  const w = t.adminKitchens;
  const statusName = (s: string) => t.adminShared.status[s] ?? humanize(s);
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
      setError(e?.message || ak().loadFailed);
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
      notify(e?.message || ak().verifyFssaiFailed);
    }
  };
  const rejectFssai = async (x: AdminKitchen) => {
    const r = await promptText(ak().fssaiPrompt);
    if (r === null) return;
    try {
      await reviewHomeKitchenFssai(x.id, 'rejected', r || 'FSSAI verification failed');
      await load();
    } catch (e: any) {
      notify(e?.message || ak().rejectFssaiFailed);
    }
  };
  const verifyHygiene = async (x: AdminKitchen) => {
    try {
      await reviewHomeKitchenHygiene(x.id, 'verified');
      await load();
    } catch (e: any) {
      notify(e?.message || ak().verifyHygieneFailed);
    }
  };
  const rejectHygiene = async (x: AdminKitchen) => {
    const r = await promptText(ak().hygienePrompt);
    if (r === null) return;
    try {
      await reviewHomeKitchenHygiene(x.id, 'rejected', r || 'Hygiene verification failed');
      await load();
    } catch (e: any) {
      notify(e?.message || ak().rejectHygieneFailed);
    }
  };
  const approve = async (x: AdminKitchen) => {
    if (x.fssai_status !== 'verified' || x.hygiene_status !== 'verified') {
      notify(ak().verifyBoth);
      return;
    }
    if (!(await confirmAction(ak().approveConfirm, ak().approve))) return;
    try {
      await setAdminHomeKitchenStatus(x.id, 'approved');
      await load();
    } catch (e: any) {
      notify(e?.message || ak().approveFailed);
    }
  };
  const reject = async (x: AdminKitchen) => {
    if (!(await confirmAction(ak().rejectConfirm, ak().reject))) return;
    try {
      await setAdminHomeKitchenStatus(x.id, 'rejected', x.fssai_status, x.hygiene_status);
      await load();
    } catch (e: any) {
      notify(e?.message || ak().rejectFailed);
    }
  };
  const approveItem = async (x: AdminKitchenItem) => {
    if (!(await confirmAction(ak().approveItemConfirm, ak().approve))) return;
    try {
      await setAdminHomeKitchenItemStatus(x.id, 'approved');
      await load();
    } catch (e: any) {
      notify(e?.message || ak().approveItemFailed);
    }
  };
  const collectCod = async (x: AdminHomeKitchenOrder) => {
    if (!(await confirmAction(ak().codConfirm(Number(x.total).toLocaleString('en-IN')), ak().collected))) return;
    try {
      await collectHomeKitchenCodPayment(x.order_id);
      await load();
    } catch (e: any) {
      notify(e?.message || ak().codFailed);
    }
  };
  const complete = async (x: AdminHomeKitchenOrder) => {
    if (!(await confirmAction(ak().completeConfirm, ak().complete))) return;
    try {
      await setAdminHomeKitchenOrderStatus(x.order_id, 'completed');
      await load();
    } catch (e: any) {
      notify(e?.message || ak().completeFailed);
    }
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/admin" />;

  if (loading && k.length === 0 && o.length === 0 && i.length === 0) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={false} onRefresh={load}>
      <AdminIntro eyebrow={w.eyebrow} title={w.introTitle} subtitle={w.introSub} />

      {error ? (
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={load} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label={w.kitchens} icon="restaurant" tone="points" value={String(k.length)} />
            <Stat label={w.kitchenReview} icon="time" tone="warning" value={String(k.filter((x) => x.status === 'pending').length)} />
            <Stat label={w.menuReview} icon="list" tone="warning" value={String(i.filter((x) => x.status === 'pending').length)} />
          </View>

          {/* Kitchens */}
          <SectionHeader title={w.kitchens} />
          {k.length === 0 ? (
            <SoftEmpty text={w.noKitchens} />
          ) : (
            <View style={adminStyles.list}>
              {k.map((x) => (
                <Card key={x.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{x.kitchen_name}</AppText>
                      <AppText variant="caption" tone="muted">
                        {x.display_name} · {x.locality || 'Kolkata'} · {w.menuItemCount(x.item_count)}
                        {x.women_led ? w.womenLed : ''}
                      </AppText>
                    </View>
                    <AdminStatus status={x.status} />
                  </View>
                  <View style={styles.checks}>
                    <StatusPill label={w.fssaiPill(statusName(x.fssai_status))} tone={x.fssai_status === 'verified' ? 'success' : x.fssai_status === 'rejected' ? 'danger' : 'warning'} />
                    <StatusPill label={w.hygienePill(statusName(x.hygiene_status))} tone={x.hygiene_status === 'verified' ? 'success' : x.hygiene_status === 'rejected' ? 'danger' : 'warning'} />
                  </View>
                  {x.fssai_number ? <Field label={w.fssaiNumber} value={x.fssai_number} /> : null}
                  {x.fssai_document_ref ? <Field label={w.documentRef} value={w.added} /> : null}

                  {x.status !== 'rejected' ? (
                    <View style={adminStyles.actions}>
                      {x.fssai_status !== 'verified' ? (
                        <>
                          <Button label={w.verifyFssai} size="sm" icon="shield-checkmark" onPress={() => verifyFssai(x)} />
                          <Button label={w.rejectFssai} size="sm" variant="secondary" onPress={() => rejectFssai(x)} />
                        </>
                      ) : null}
                      {x.hygiene_status !== 'verified' ? (
                        <>
                          <Button label={w.verifyHygiene} size="sm" icon="sparkles" onPress={() => verifyHygiene(x)} />
                          <Button label={w.rejectHygiene} size="sm" variant="secondary" onPress={() => rejectHygiene(x)} />
                        </>
                      ) : null}
                      {x.status !== 'approved' && x.fssai_status === 'verified' && x.hygiene_status === 'verified' ? (
                        <Button label={w.approveKitchen} size="sm" icon="checkmark" onPress={() => approve(x)} />
                      ) : null}
                      {x.status === 'pending' ? <Button label={w.rejectKitchen} size="sm" variant="danger" onPress={() => reject(x)} /> : null}
                    </View>
                  ) : null}
                </Card>
              ))}
            </View>
          )}

          {/* Orders */}
          <SectionHeader title={w.ordersTitle} />
          {o.length === 0 ? (
            <SoftEmpty text={w.noOrders} />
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
                  <Field label={w.customer} value={x.customer_name} />
                  <Field label={w.area} value={x.delivery_area || 'Kolkata'} />
                  <Field label={w.total} value={money(Number(x.total))} />
                  <Field label={w.payment} value={`${x.payment_method.toUpperCase()} · ${statusName(x.payment_status)}`} />

                  {x.status === 'ready' ? (
                    <View style={[styles.note, { backgroundColor: tones.info.bg }]}>
                      <Ionicons name="bicycle" size={16} color={tones.info.fg} />
                      <AppText variant="caption" style={adminStyles.flex}>
                        {w.waitingPartner}
                      </AppText>
                    </View>
                  ) : x.status === 'delivered' && x.payment_status !== 'collected' ? (
                    <Button label={w.collectCod(money(Number(x.total)))} size="sm" icon="cash-outline" fullWidth onPress={() => collectCod(x)} style={styles.mt12} />
                  ) : x.status === 'delivered' && x.payment_status === 'collected' ? (
                    <Button label={w.markCompleted} size="sm" icon="checkmark-done" fullWidth onPress={() => complete(x)} style={styles.mt12} />
                  ) : x.status === 'completed' && x.payment_status !== 'collected' ? (
                    <View style={[styles.note, { backgroundColor: tones.warning.bg }]}>
                      <Ionicons name="warning" size={16} color={tones.warning.fg} />
                      <AppText variant="caption" style={adminStyles.flex}>
                        {w.unpaidWarning(t.adminShared.status[x.payment_status] ?? humanize(x.payment_status).toLowerCase())}
                      </AppText>
                    </View>
                  ) : null}
                </Card>
              ))}
            </View>
          )}

          {/* Menu */}
          <SectionHeader title={w.menuTitle} />
          {i.length === 0 ? (
            <SoftEmpty text={w.noItems} />
          ) : (
            <View style={adminStyles.list}>
              {i.map((x) => (
                <Card key={x.id}>
                  <View style={adminStyles.head}>
                    <AppText style={styles.emoji}>{x.emoji}</AppText>
                    <View style={adminStyles.flex}>
                      <AppText variant="bodyStrong">{x.title}</AppText>
                      <AppText variant="caption" tone="muted">
                        {x.kitchen_name} · {money(Number(x.price))} / {x.unit} · {w.available(x.quantity_available)}
                      </AppText>
                    </View>
                    <AdminStatus status={x.status} />
                  </View>
                  {x.status === 'pending' ? (
                    <Button label={w.approveItem} size="sm" icon="checkmark" fullWidth onPress={() => approveItem(x)} style={styles.mt12} />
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
