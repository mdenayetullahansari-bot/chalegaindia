import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AdminDeliveryPayout, getAdminDeliveryPayouts, isChalegaAdmin, markDeliveryPayoutPaid } from '@/services/adminService';
import { notify } from '@/components/admin/adminDialogs';
import { getStrings, useT } from '@/lib/i18n';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles, humanize, money } from '@/components/admin/AdminParts';
import { AppText, Button, Card, EmptyState, ErrorState, LoadingState, Screen, ScreenHeader, SectionHeader, Stat, colors, space } from '@/ui';

/** Text for messages from handlers, read when they show. */
const apo = () => getStrings().adminPayouts;

export default function AdminPayouts() {
  const t = useT();
  const w = t.adminPayouts;
  const statusName = (s: string) => t.adminShared.status[s] ?? t.deliveryDash.status[s] ?? humanize(s);
  const [payouts, setPayouts] = useState<AdminDeliveryPayout[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [error, setError] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [payingId, setPayingId] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      setLoadFailed(false);
      const allowed = await isChalegaAdmin();
      setAdmin(allowed);

      if (!allowed) {
        setPayouts([]);
        return;
      }

      setPayouts(await getAdminDeliveryPayouts());
    } catch (e: any) {
      setError(e?.message || apo().loadFailed);
      setLoadFailed(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = () => {
    setRefreshing(true);
    load();
  };

  const markPaid = async (payout: AdminDeliveryPayout) => {
    if (payout.status !== 'pending' || payingId) return;

    try {
      setPayingId(payout.id);
      setError('');
      await markDeliveryPayoutPaid(payout.id);
      await load();
      notify(apo().markedBody(Number(payout.amount || 0).toFixed(0)), apo().markedTitle);
    } catch (e: any) {
      const message = e?.message || apo().markFailed;
      setError(message);
      notify(message, apo().markFailedTitle);
    } finally {
      setPayingId('');
    }
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  // A failed load used to show "Admin access required"; now it's a retryable error.
  if (loadFailed) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <ErrorState title={w.loadError} message={error} onRetry={load} />
      </Screen>
    );
  }

  if (!admin) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <EmptyState icon="lock-closed" title={w.accessTitle} message={w.accessBody} />
      </Screen>
    );
  }

  const pending = payouts.filter((item) => item.status === 'pending');
  const paid = payouts.filter((item) => item.status === 'paid');
  const pendingTotal = pending.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const paidTotal = paid.reduce((sum, item) => sum + Number(item.amount || 0), 0);

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={refresh}>
      <AdminIntro eyebrow={w.eyebrow} title={w.title} subtitle={w.introSub} />

      {error ? (
        <View style={styles.errorBox}>
          <AppText variant="caption" tone="danger">
            {error}
          </AppText>
        </View>
      ) : null}

      <View style={adminStyles.statRow}>
        <Stat label={w.pending} icon="time" tone="warning" value={String(pending.length)} />
        <Stat label={w.toPay} icon="cash" tone="points" value={money(pendingTotal)} />
        <Stat label={w.paid} icon="checkmark-done" tone="success" value={money(paidTotal)} />
      </View>

      <SectionHeader title={w.pendingTitle} />
      {pending.length === 0 ? (
        <Card>
          <EmptyState icon="checkmark-done-circle" title={w.noPendingTitle} message={w.noPendingBody} />
        </Card>
      ) : (
        <View style={adminStyles.list}>
          {pending.map((item) => (
            <Card key={item.id}>
              <View style={adminStyles.head}>
                <View style={adminStyles.flex}>
                  <AppText variant="heading">{money(Number(item.amount || 0))}</AppText>
                  <AppText variant="caption" tone="muted">
                    {new Date(item.created_at).toLocaleDateString('en-IN')}
                  </AppText>
                </View>
                <AdminStatus status={item.status} />
              </View>
              <View style={adminStyles.divider} />
              <Field label={w.order} value={item.order_id || '—'} />
              <Field label={w.delivery} value={item.job_status ? statusName(item.job_status) : '—'} />
              <Field label={w.partnerArea} value={item.partner_area || '—'} />
              <Field label={w.vehicle} value={item.vehicle_number || '—'} />
              <Field label={w.dropArea} value={item.drop_area || '—'} />
              <Field label={w.pin} value={item.drop_pin || '—'} />
              <Button
                label={w.markPaid}
                icon="cash-outline"
                size="sm"
                fullWidth
                disabled={!!payingId}
                loading={payingId === item.id}
                onPress={() => markPaid(item)}
                style={styles.mt12}
              />
            </Card>
          ))}
        </View>
      )}

      <SectionHeader title={w.recentPaid} />
      {paid.length === 0 ? (
        <SoftEmpty text={w.noPaid} />
      ) : (
        <Card padded={false}>
          {paid.slice(0, 10).map((item, idx) => (
            <View key={item.id} style={[styles.row, idx > 0 && styles.divider]}>
              <View style={adminStyles.flex}>
                <AppText variant="bodyStrong">{money(Number(item.amount || 0))}</AppText>
                <AppText variant="caption" tone="muted" selectable>
                  {item.order_id || '—'}
                </AppText>
              </View>
              <AppText variant="caption" tone="muted">
                {item.paid_at ? new Date(item.paid_at).toLocaleDateString('en-IN') : '—'}
              </AppText>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  mt12: { marginTop: space.md },
  errorBox: { padding: space.md, borderRadius: 12, backgroundColor: colors.dangerSoft, marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
