import React, { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { confirmAction, notify, promptText } from '@/components/admin/adminDialogs';
import { getStrings, useT } from '@/lib/i18n';
import { AdminIntro, Field, SoftEmpty, adminStyles, humanize, money } from '@/components/admin/AdminParts';
import {
  adminListOrderIssues,
  adminUpdateOrderIssue,
  type AdminOrderIssue,
  type IssueStatus,
} from '@/services/orderIssueService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, Stat, StatusPill, space } from '@/ui';
import type { Tone } from '@/ui';

const STATUS_TONE: Record<IssueStatus, Tone> = { open: 'warning', in_progress: 'primary', resolved: 'success' };

/** Text for messages from handlers, read when they show. */
const ai = () => getStrings().adminIssues;

function when(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const dates = getStrings().dates;
  return dates.shortDayTime(d.getDate(), dates.monthsShort[d.getMonth()], dates.time(d.getHours(), d.getMinutes()));
}

export default function AdminOrderIssues() {
  const router = useRouter();
  const t = useT();
  const w = t.adminIssues;
  const statusName = (s: string | null | undefined) =>
    t.adminShared.status[String(s ?? '')] ?? t.deliveryDash.status[String(s ?? '')] ?? humanize(s);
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
      setError(e instanceof Error ? e.message : ai().loadFailed);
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
      const answer = await promptText(ai().resolvePrompt(issue.order_id));
      if (answer === null) return;
      note = answer;
    } else if (status === 'in_progress') {
      const answer = await promptText(ai().progressPrompt);
      if (answer === null) return;
      note = answer;
    } else if (!(await confirmAction(ai().reopenConfirm(issue.order_id)))) {
      return;
    }
    try {
      setWorking(issue.id + status);
      await adminUpdateOrderIssue(issue.id, status, note);
      await load(true);
    } catch (e) {
      notify(e instanceof Error ? e.message : ai().updateFailed);
    } finally {
      setWorking('');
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

  const openCount = issues.filter((i) => i.status === 'open').length;
  const inProgressCount = issues.filter((i) => i.status === 'in_progress').length;

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro
        eyebrow={w.eyebrow}
        title={w.title}
        subtitle={w.introSub}
      />

      {error ? (
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label={w.new} icon="alert-circle" tone="warning" value={String(openCount)} />
            <Stat label={w.inProgress} icon="time" tone="primary" value={String(inProgressCount)} />
          </View>
          <View style={[adminStyles.list, styles.mt16]}>
            {issues.length === 0 ? (
              <SoftEmpty text={w.none} />
            ) : (
              issues.map((i) => (
                <Card key={i.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{t.issue.reasons[i.reason]?.title ?? t.issue.problem}</AppText>
                      <AppText variant="caption" tone="muted">
                        {i.order_id} · {i.order_source === 'home_kitchen' ? w.homeKitchen : w.shop} · {when(i.created_at)}
                      </AppText>
                    </View>
                    <StatusPill label={t.issue.status[i.status]} tone={STATUS_TONE[i.status]} />
                  </View>
                  {i.details ? (
                    <View style={[adminStyles.box, styles.mt8]}>
                      <AppText variant="caption">{i.details}</AppText>
                    </View>
                  ) : null}
                  <View style={adminStyles.divider} />
                  <Field label={w.customer} value={i.customer_name || '—'} />
                  <Field label={w.phone} value={i.customer_phone || '—'} />
                  <Field label={w.orderStatus} value={statusName(i.order_status)} />
                  <Field label={w.total} value={i.order_total != null ? money(Number(i.order_total)) : '—'} />
                  <Field label={w.payment} value={`${humanize(i.payment_method)} · ${statusName(i.payment_status)}`} />
                  {i.staff_note ? <Field label={w.ourReply} value={i.staff_note} /> : null}
                  <View style={adminStyles.actions}>
                    {i.customer_phone ? (
                      <Button
                        label={w.call}
                        size="sm"
                        icon="call"
                        variant="secondary"
                        onPress={() => Linking.openURL(`tel:${i.customer_phone}`)}
                      />
                    ) : null}
                    {i.order_source === 'shop' ? (
                      <Button label={w.openOrder} size="sm" variant="secondary" onPress={() => router.push('/admin-orders')} />
                    ) : null}
                    {i.status === 'open' ? (
                      <Button
                        label={w.start}
                        size="sm"
                        icon="play"
                        disabled={!!working}
                        loading={working === i.id + 'in_progress'}
                        onPress={() => change(i, 'in_progress')}
                      />
                    ) : null}
                    {i.status !== 'resolved' ? (
                      <Button
                        label={w.resolve}
                        size="sm"
                        icon="checkmark"
                        disabled={!!working}
                        loading={working === i.id + 'resolved'}
                        onPress={() => change(i, 'resolved')}
                      />
                    ) : (
                      <Button
                        label={w.reopen}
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
