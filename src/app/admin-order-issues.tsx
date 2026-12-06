import React, { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { confirmAction, notify, promptText } from '@/components/admin/adminDialogs';
import { AdminIntro, Field, SoftEmpty, adminStyles, humanize, money } from '@/components/admin/AdminParts';
import {
  ISSUE_STATUS_LABEL,
  adminListOrderIssues,
  adminUpdateOrderIssue,
  reasonTitle,
  type AdminOrderIssue,
  type IssueStatus,
} from '@/services/orderIssueService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, Stat, StatusPill, space } from '@/ui';
import type { Tone } from '@/ui';

const STATUS_TONE: Record<IssueStatus, Tone> = { open: 'warning', in_progress: 'primary', resolved: 'success' };

function when(value: string) {
  try {
    return new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  } catch {
    return value;
  }
}

export default function AdminOrderIssues() {
  const router = useRouter();
  const [issues, setIssues] = useState<AdminOrderIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');

  const load = useCallback(async (refresh = false) => {
    try {
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError('');
      setIssues(await adminListOrderIssues());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load order problems.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const change = async (issue: AdminOrderIssue, status: IssueStatus) => {
    let note: string | undefined;
    if (status === 'resolved') {
      const answer = await promptText(
        `How was order ${issue.order_id} resolved? The customer sees this (for example: “Refund of ₹120 sent to your UPI.”).`,
      );
      if (answer === null) return;
      note = answer;
    } else if (status === 'in_progress') {
      const answer = await promptText('Optional message for the customer (for example: “We’re checking with the kitchen.”).');
      if (answer === null) return;
      note = answer;
    } else if (!(await confirmAction(`Reopen the problem on order ${issue.order_id}?`))) {
      return;
    }
    try {
      setWorking(issue.id + status);
      await adminUpdateOrderIssue(issue.id, status, note);
      await load(true);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update the problem.');
    } finally {
      setWorking('');
    }
  };

  const header = <ScreenHeader title="Order problems" subtitle="Admin" fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading order problems…" />
      </Screen>
    );
  }

  const openCount = issues.filter((i) => i.status === 'open').length;
  const inProgressCount = issues.filter((i) => i.status === 'in_progress').length;

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro
        eyebrow="Orders & delivery"
        title="Order problems"
        subtitle="Problems customers reported from Track order. Reply with a note they can read; for refunds, refund in Razorpay first."
      />

      {error ? (
        <Card>
          <ErrorState title="Couldn’t load order problems" message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label="New" icon="alert-circle" tone="warning" value={String(openCount)} />
            <Stat label="In progress" icon="time" tone="primary" value={String(inProgressCount)} />
          </View>
          <View style={[adminStyles.list, styles.mt16]}>
            {issues.length === 0 ? (
              <SoftEmpty text="No problems reported. 🎉" />
            ) : (
              issues.map((i) => (
                <Card key={i.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{reasonTitle(i.reason)}</AppText>
                      <AppText variant="caption" tone="muted">
                        {i.order_id} · {i.order_source === 'home_kitchen' ? 'Home kitchen' : 'Shop'} · {when(i.created_at)}
                      </AppText>
                    </View>
                    <StatusPill label={ISSUE_STATUS_LABEL[i.status]} tone={STATUS_TONE[i.status]} />
                  </View>
                  {i.details ? (
                    <View style={[adminStyles.box, styles.mt8]}>
                      <AppText variant="caption">{i.details}</AppText>
                    </View>
                  ) : null}
                  <View style={adminStyles.divider} />
                  <Field label="Customer" value={i.customer_name || '—'} />
                  <Field label="Phone" value={i.customer_phone || '—'} />
                  <Field label="Order status" value={humanize(i.order_status)} />
                  <Field label="Total" value={i.order_total != null ? money(Number(i.order_total)) : '—'} />
                  <Field label="Payment" value={`${humanize(i.payment_method)} · ${humanize(i.payment_status)}`} />
                  {i.staff_note ? <Field label="Our reply" value={i.staff_note} /> : null}
                  <View style={adminStyles.actions}>
                    {i.customer_phone ? (
                      <Button
                        label="Call"
                        size="sm"
                        icon="call"
                        variant="secondary"
                        onPress={() => Linking.openURL(`tel:${i.customer_phone}`)}
                      />
                    ) : null}
                    {i.order_source === 'shop' ? (
                      <Button label="Open order" size="sm" variant="secondary" onPress={() => router.push('/admin-orders')} />
                    ) : null}
                    {i.status === 'open' ? (
                      <Button
                        label="Start"
                        size="sm"
                        icon="play"
                        disabled={!!working}
                        loading={working === i.id + 'in_progress'}
                        onPress={() => change(i, 'in_progress')}
                      />
                    ) : null}
                    {i.status !== 'resolved' ? (
                      <Button
                        label="Resolve"
                        size="sm"
                        icon="checkmark"
                        disabled={!!working}
                        loading={working === i.id + 'resolved'}
                        onPress={() => change(i, 'resolved')}
                      />
                    ) : (
                      <Button
                        label="Reopen"
                        size="sm"
                        variant="ghost"
                        disabled={!!working}
                        loading={working === i.id + 'open'}
                        onPress={() => change(i, 'open')}
                      />
                    )}
                  </View>
                </Card>
              ))
            )}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  mt8: { marginTop: space.sm },
  mt16: { marginTop: space.lg },
});
