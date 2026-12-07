/**
 * "Something wrong with this order?" on Track order (launch item 5).
 * Shows the latest reported problem and its status, or lets the customer
 * report one. See src/services/orderIssueService.ts.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { useT } from '@/lib/i18n';
import {
  ISSUE_REASONS,
  getMyIssueForOrder,
  reportOrderIssue,
  supportEmailUrl,
  supportWhatsAppUrl,
  type IssueReason,
  type OrderIssue,
  type OrderSource,
} from '@/services/orderIssueService';
import { AppText, Button, Card, IconBadge, RadioOption, StatusPill, TextField, space } from '@/ui';
import type { Tone } from '@/ui';

const STATUS_TONE: Record<OrderIssue['status'], Tone> = {
  open: 'points',
  in_progress: 'primary',
  resolved: 'success',
};

function formatDay(value: string): string {
  try {
    return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
}

export function OrderProblemCard({ source, orderId }: { source: OrderSource; orderId: string }) {
  const t = useT();
  const [issue, setIssue] = useState<OrderIssue | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<IssueReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setIssue(await getMyIssueForOrder(source, orderId));
    } catch {
      // Leave the button available; reporting itself will show any error.
    } finally {
      setLoaded(true);
    }
  }, [source, orderId]);

  useEffect(() => {
    load();
  }, [load]);

  const emailUrl = supportEmailUrl(orderId);
  const whatsAppUrl = supportWhatsAppUrl(orderId);

  const submit = async () => {
    if (!reason) {
      setError(t.issue.chooseReason);
      return;
    }
    if (reason === 'other' && !details.trim()) {
      setError(t.issue.describeError);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await reportOrderIssue({ source, orderId, reason, details });
      setIssue(saved);
      setOpen(false);
      setReason(null);
      setDetails('');
    } catch (e) {
      setError(e instanceof Error ? e.message : t.issue.sendFailed);
    } finally {
      setBusy(false);
    }
  };

  if (!loaded) return null;

  const unresolved = issue && issue.status !== 'resolved';

  if (issue && !open) {
    return (
      <Card style={styles.card}>
        <View style={styles.row}>
          <IconBadge name="chatbubble-ellipses" tone={STATUS_TONE[issue.status]} />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{t.issue.reasons[issue.reason]?.title ?? t.issue.problem}</AppText>
            <AppText variant="caption" tone="muted">
              {t.issue.reported(formatDay(issue.created_at))}
            </AppText>
          </View>
          <StatusPill label={t.issue.status[issue.status]} tone={STATUS_TONE[issue.status]} />
        </View>
        {issue.details ? (
          <AppText variant="caption" tone="muted" style={styles.mt}>
            “{issue.details}”
          </AppText>
        ) : null}
        <AppText style={styles.mt}>
          {issue.staff_note
            ? issue.staff_note
            : issue.status === 'resolved'
              ? t.issue.resolvedNote
              : t.issue.thanksNote}
        </AppText>
        {unresolved ? (
          <>
            {whatsAppUrl ? (
              <Button
                label={t.issue.whatsApp}
                icon="logo-whatsapp"
                variant="secondary"
                fullWidth
                onPress={() => Linking.openURL(whatsAppUrl)}
                style={styles.mt}
              />
            ) : null}
            {emailUrl ? (
              <Button
                label={t.issue.email}
                icon="mail-outline"
                variant="ghost"
                fullWidth
                onPress={() => Linking.openURL(emailUrl)}
                style={whatsAppUrl ? styles.mtSm : styles.mt}
              />
            ) : null}
          </>
        ) : (
          <Button label={t.issue.reportAnother} variant="ghost" fullWidth onPress={() => setOpen(true)} style={styles.mt} />
        )}
      </Card>
    );
  }

  if (!open) {
    return (
      <Card style={styles.card}>
        <View style={styles.row}>
          <IconBadge name="help-buoy" tone="neutral" />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{t.issue.title}</AppText>
            <AppText variant="caption" tone="muted">
              {t.issue.body}
            </AppText>
          </View>
        </View>
        <Button label={t.issue.report} variant="secondary" fullWidth onPress={() => setOpen(true)} style={styles.mt} />
      </Card>
    );
  }

  return (
    <Card style={styles.card}>
      <AppText variant="subheading" accessibilityRole="header">
        {t.issue.whatWrong}
      </AppText>
      <View style={styles.reasons}>
        {ISSUE_REASONS.map((r) => (
          <RadioOption
            key={r.value}
            title={t.issue.reasons[r.value]?.title ?? r.title}
            description={t.issue.reasons[r.value]?.description ?? r.description}
            selected={reason === r.value}
            onPress={() => {
              setReason(r.value);
              setError(null);
            }}
            disabled={busy}
          />
        ))}
      </View>
      <TextField
        label={reason === 'other' ? t.issue.describe : t.issue.anythingElse}
        value={details}
        onChangeText={(text) => {
          setDetails(text);
          setError(null);
        }}
        multiline
        maxLength={1000}
        editable={!busy}
        error={error}
      />
      <Button label={t.issue.send} fullWidth loading={busy} onPress={submit} />
      <Button
        label={t.issue.cancel}
        variant="ghost"
        fullWidth
        disabled={busy}
        onPress={() => {
          setOpen(false);
          setError(null);
        }}
        style={styles.mtSm}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  mt: { marginTop: space.md },
  mtSm: { marginTop: space.sm },
  reasons: { gap: space.sm, marginTop: space.md, marginBottom: space.lg },
});
