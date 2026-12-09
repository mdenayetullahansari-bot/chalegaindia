import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AdminBusinessOverview, getAdminBusinessOverview } from '@/services/adminBusinessService';
import { AdminIntro, Field, money } from '@/components/admin/AdminParts';
import { getStrings, useT } from '@/lib/i18n';
import { Card, ErrorState, LoadingState, Screen, ScreenHeader, SectionHeader, Stat, space } from '@/ui';

export default function AdminBusiness() {
  const w = useT().adminBusiness;
  const [d, setD] = useState<AdminBusinessOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (r = false) => {
    try {
      if (r) setRefreshing(true);
      else setLoading(true);
      setError('');
      setD(await getAdminBusinessOverview());
    } catch (e: any) {
      setError(e?.message || getStrings().adminBusiness.loadFailed);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/admin" />;
  const n = (v: number | undefined) => (v || 0).toLocaleString('en-IN');

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro eyebrow={w.eyebrow} title={w.title} subtitle={w.introSub} />

      {error ? (
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={styles.grid}>
            <Stat label={w.customers} icon="people" tone="info" value={n(d?.customer_count)} />
            <Stat label={w.orders} icon="receipt" tone="primary" value={n(d?.order_count)} />
          </View>
          <View style={[styles.grid, styles.mt8]}>
            <Stat label={w.paidOrders} icon="checkmark-circle" tone="success" value={n(d?.paid_order_count)} />
            <Stat label={w.delivered} icon="bicycle" tone="success" value={n(d?.delivered_order_count)} />
          </View>

          <SectionHeader title={w.revenue} />
          <Card>
            <Field label={w.paidValue} value={money(d?.gross_order_value || 0)} />
            <Field label={w.deliveryRevenue} value={money(d?.delivery_revenue || 0)} />
            <Field label={w.revenue7} value={money(d?.revenue_last_7_days || 0)} />
            <Field label={w.orders7} value={n(d?.orders_last_7_days)} />
          </Card>

          <SectionHeader title={w.network} />
          <Card>
            <Field label={w.approvedPartners} value={n(d?.approved_partner_count)} />
            <Field label={w.onlinePartners} value={n(d?.online_partner_count)} />
            <Field label={w.busyPartners} value={n(d?.busy_partner_count)} />
            <Field label={w.activeJobs} value={n(d?.active_delivery_job_count)} />
          </Card>

          <SectionHeader title={w.payouts} />
          <Card>
            <Field label={w.pendingPayouts} value={money(d?.pending_payout_amount || 0)} />
            <Field label={w.pendingCount} value={n(d?.pending_payout_count)} />
            <Field label={w.paidPayouts} value={money(d?.paid_payout_amount || 0)} />
            <Field label={w.applicationsPending} value={n(d?.pending_partner_application_count)} />
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', gap: space.sm },
  mt8: { marginTop: space.sm },
});
