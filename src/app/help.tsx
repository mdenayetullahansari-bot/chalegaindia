import React, { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { LEGAL_CONTACT } from '@/lib/legal';
import {
  ISSUE_STATUS_LABEL,
  listMyIssues,
  reasonTitle,
  supportEmailUrl,
  supportWhatsAppUrl,
  type OrderIssue,
} from '@/services/orderIssueService';
import { AppText, Button, Card, IconBadge, ListRow, LoadingState, Screen, ScreenHeader, SectionHeader, StatusPill, space } from '@/ui';
import type { Tone } from '@/ui';

const STATUS_TONE: Record<OrderIssue['status'], Tone> = { open: 'points', in_progress: 'primary', resolved: 'success' };

export default function HelpScreen() {
  const router = useRouter();
  const [issues, setIssues] = useState<OrderIssue[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      listMyIssues()
        .then(setIssues)
        .catch(() => setIssues([]));
    }, []),
  );

  const emailUrl = supportEmailUrl();
  const whatsAppUrl = supportWhatsAppUrl();

  return (
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title="Help & support" fallbackHref="/more" />}>
      <Card>
        <View style={styles.row}>
          <IconBadge name="receipt" tone="primary" />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">Problem with an order?</AppText>
            <AppText variant="caption" tone="muted">
              Open the order and tap “Report a problem”. You’ll see our reply there.
            </AppText>
          </View>
        </View>
        <Button
          label="Go to My orders"
          variant="secondary"
          fullWidth
          onPress={() => router.push('/customer-orders')}
          style={styles.mt}
        />
      </Card>

      {emailUrl || whatsAppUrl ? (
        <Card style={styles.mt}>
          <View style={styles.row}>
            <IconBadge name="mail" tone="info" />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">Anything else</AppText>
              <AppText variant="caption" tone="muted" selectable>
                {whatsAppUrl ? 'WhatsApp or email' : 'Email'} us
                {LEGAL_CONTACT.email ? ` at ${LEGAL_CONTACT.email}` : ''}. We usually reply within a day.
              </AppText>
            </View>
          </View>
          {whatsAppUrl ? (
            <Button
              label="WhatsApp us"
              icon="logo-whatsapp"
              variant="secondary"
              fullWidth
              onPress={() => Linking.openURL(whatsAppUrl)}
              style={styles.mt}
            />
          ) : null}
          {emailUrl ? (
            <Button
              label="Email us"
              icon="mail-outline"
              variant="ghost"
              fullWidth
              onPress={() => Linking.openURL(emailUrl)}
              style={styles.mtSm}
            />
          ) : null}
        </Card>
      ) : null}

      <SectionHeader title="Problems you reported" />
      {issues === null ? (
        <LoadingState label="Loading…" />
      ) : issues.length === 0 ? (
        <Card variant="muted">
          <AppText variant="caption" tone="muted">
            You haven’t reported any problems.
          </AppText>
        </Card>
      ) : (
        <Card padded={false}>
          {issues.map((issue, index) => (
            <ListRow
              key={issue.id}
              divider={index > 0}
              icon="chatbubble-ellipses"
              tone={STATUS_TONE[issue.status]}
              title={reasonTitle(issue.reason)}
              subtitle={issue.staff_note ? `${issue.order_id} · ${issue.staff_note}` : issue.order_id}
              trailing={<StatusPill label={ISSUE_STATUS_LABEL[issue.status]} tone={STATUS_TONE[issue.status]} />}
              onPress={() =>
                router.push({ pathname: '/track-order', params: { orderId: issue.order_id } })
              }
            />
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  mt: { marginTop: space.md },
  mtSm: { marginTop: space.sm },
});
