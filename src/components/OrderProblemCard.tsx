/**
 * "Something wrong with this order?" on Track order (launch item 5).
 * Shows the latest reported problem and its status, or lets the customer
 * report one. See src/services/orderIssueService.ts.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import {
  ISSUE_REASONS,
  ISSUE_STATUS_LABEL,
  getMyIssueForOrder,
  reasonTitle,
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
      setError('Please choose what went wrong.');
      return;
    }
    if (reason === 'other' && !details.trim()) {
      setError('Please describe the problem.');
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
      setError(e instanceof Error ? e.message : 'Could not send. Please try again.');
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
            <AppText variant="bodyStrong">{reasonTitle(issue.reason)}</AppText>
            <AppText variant="caption" tone="muted">
              Reported {formatDay(issue.created_at)}
            </AppText>
          </View>
          <StatusPill label={ISSUE_STATUS_LABEL[issue.status]} tone={STATUS_TONE[issue.status]} />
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
              ? 'We’ve marked this as resolved.'
              : 'Thanks for telling us. Our team will look at it and reply here, usually within a day.'}
        </AppText>
        {unresolved ? (
          <>
            {whatsAppUrl ? (
              <Button
                label="WhatsApp us about it"
                icon="logo-whatsapp"
                variant="secondary"
                fullWidth
                onPress={() => Linking.openURL(whatsAppUrl)}
                style={styles.mt}
              />
            ) : null}
            {emailUrl ? (
              <Button
                label="Email us about it"
                icon="mail-outline"
                variant="ghost"
                fullWidth
                onPress={() => Linking.openURL(emailUrl)}
                style={whatsAppUrl ? styles.mtSm : styles.mt}
              />
            ) : null}
          </>
        ) : (
          <Button label="Report another problem" variant="ghost" fullWidth onPress={() => setOpen(true)} style={styles.mt} />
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
            <AppText variant="bodyStrong">Something wrong with this order?</AppText>
            <AppText variant="caption" tone="muted">
              Missing, wrong or damaged items, delivery or refunds.
            </AppText>
          </View>
        </View>
        <Button label="Report a problem" variant="secondary" fullWidth onPress={() => setOpen(true)} style={styles.mt} />
      </Card>
    );
  }

  return (
    <Card style={styles.card}>
      <AppText variant="subheading" accessibilityRole="header">
        What went wrong?
      </AppText>
      <View style={styles.reasons}>
        {ISSUE_REASONS.map((r) => (
          <RadioOption
            key={r.value}
            title={r.title}
            description={r.description}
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
        label={reason === 'other' ? 'Describe the problem' : 'Anything else we should know? (optional)'}
        value={details}
        onChangeText={(t) => {
          setDetails(t);
          setError(null);
        }}
        multiline
        maxLength={1000}
        editable={!busy}
        error={error}
      />
      <Button label="Send" fullWidth loading={busy} onPress={submit} />
      <Button
        label="Cancel"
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
