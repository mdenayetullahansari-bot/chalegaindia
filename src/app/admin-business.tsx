import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AdminBusinessOverview, getAdminBusinessOverview } from '@/services/adminBusinessService';
import { AdminIntro, Field, money } from '@/components/admin/AdminParts';
import { Card, ErrorState, LoadingState, Screen, ScreenHeader, SectionHeader, Stat, space } from '@/ui';

export default function AdminBusiness() {
  const [d, setD] = useState<AdminBusinessOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (r = false) => {
    try {
      r ? setRefreshing(true) : setLoading(true);
      setError('');
      setD(await getAdminBusinessOverview());
    } catch (e: any) {
      setError(e?.message || 'Could not load business overview.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const header = <ScreenHeader title="Business overview" subtitle="Admin" fallbackHref="/admin" />;
  const n = (v: number | undefined) => (v || 0).toLocaleString('en-IN');

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading business overview…" />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro eyebrow="Business intelligence" title="Business overview" subtitle="Live operating metrics across customers, orders, delivery and payouts." />

      {error ? (
        <Card>
          <ErrorState title="Couldn’t load metrics" message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={styles.grid}>
            <Stat label="Customers" icon="people" tone="info" value={n(d?.customer_count)} />
            <Stat label="Orders" icon="receipt" tone="primary" value={n(d?.order_count)} />
          </View>
          <View style={[styles.grid, styles.mt8]}>
            <Stat label="Paid orders" icon="checkmark-circle" tone="success" value={n(d?.paid_order_count)} />
            <Stat label="Delivered" icon="bicycle" tone="success" value={n(d?.delivered_order_count)} />
          </View>

          <SectionHeader title="Revenue" />
          <Card>
            <Field label="Paid order value" value={money(d?.gross_order_value || 0)} />
            <Field label="Delivery revenue" value={money(d?.delivery_revenue || 0)} />
            <Field label="Revenue, 7 days" value={money(d?.revenue_last_7_days || 0)} />
            <Field label="Orders, 7 days" value={n(d?.orders_last_7_days)} />
          </Card>

          <SectionHeader title="Delivery network" />
          <Card>
            <Field label="Approved partners" value={n(d?.approved_partner_count)} />
            <Field label="Online partners" value={n(d?.online_partner_count)} />
            <Field label="Busy partners" value={n(d?.busy_partner_count)} />
            <Field label="Active jobs" value={n(d?.active_delivery_job_count)} />
          </Card>

          <SectionHeader title="Payouts & partners" />
          <Card>
            <Field label="Pending payouts" value={money(d?.pending_payout_amount || 0)} />
            <Field label="Pending count" value={n(d?.pending_payout_count)} />
            <Field label="Paid payouts" value={money(d?.paid_payout_amount || 0)} />
            <Field label="Applications pending" value={n(d?.pending_partner_application_count)} />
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
