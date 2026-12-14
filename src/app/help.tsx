import React, { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { LEGAL_CONTACT } from '@/lib/legal';
import { FEATURES } from '@/lib/features';
import { useT } from '@/lib/i18n';
import {
  listMyIssues,
  supportEmailUrl,
  supportWhatsAppUrl,
  type OrderIssue,
} from '@/services/orderIssueService';
import { AppText, Button, Card, IconBadge, ListRow, LoadingState, Screen, ScreenHeader, SectionHeader, StatusPill, space } from '@/ui';
import type { Tone } from '@/ui';

const STATUS_TONE: Record<OrderIssue['status'], Tone> = { open: 'points', in_progress: 'primary', resolved: 'success' };

export default function HelpScreen() {
  const router = useRouter();
  const t = useT();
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
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title={t.help.title} fallbackHref="/more" />}>
      {FEATURES.shopping ? (
        <Card>
          <View style={styles.row}>
            <IconBadge name="receipt" tone="primary" />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{t.help.orderProblem}</AppText>
              <AppText variant="caption" tone="muted">
                {t.help.orderProblemBody}
              </AppText>
            </View>
          </View>
          <Button
            label={t.help.goToOrders}
            variant="secondary"
            fullWidth
            onPress={() => router.push('/customer-orders')}
            style={styles.mt}
          />
        </Card>
      ) : null}

      {emailUrl || whatsAppUrl ? (
        <Card style={styles.mt}>
          <View style={styles.row}>
            <IconBadge name="mail" tone="info" />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{t.help.anythingElse}</AppText>
              <AppText variant="caption" tone="muted" selectable>
                {t.help.contactBody(Boolean(whatsAppUrl), LEGAL_CONTACT.email ?? '')}
              </AppText>
            </View>
          </View>
          {whatsAppUrl ? (
            <Button
              label={t.help.whatsApp}
              icon="logo-whatsapp"
              variant="secondary"
              fullWidth
              onPress={() => Linking.openURL(whatsAppUrl)}
              style={styles.mt}
            />
          ) : null}
          {emailUrl ? (
            <Button
              label={t.help.email}
              icon="mail-outline"
              variant="ghost"
              fullWidth
              onPress={() => Linking.openURL(emailUrl)}
              style={styles.mtSm}
            />
          ) : null}
        </Card>
      ) : null}

      {FEATURES.shopping ? (
        <>
          <SectionHeader title={t.help.reported} />
          {issues === null ? (
            <LoadingState />
          ) : issues.length === 0 ? (
            <Card variant="muted">
              <AppText variant="caption" tone="muted">
                {t.help.noneReported}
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
                  title={t.issue.reasons[issue.reason]?.title ?? t.issue.problem}
                  subtitle={issue.staff_note ? `${issue.order_id} · ${issue.staff_note}` : issue.order_id}
                  trailing={<StatusPill label={t.issue.status[issue.status]} tone={STATUS_TONE[issue.status]} />}
                  onPress={() =>
                    router.push({ pathname: '/track-order', params: { orderId: issue.order_id } })
                  }
                />
              ))}
            </Card>
          )}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  mt: { marginTop: space.md },
  mtSm: { marginTop: space.sm },
});
