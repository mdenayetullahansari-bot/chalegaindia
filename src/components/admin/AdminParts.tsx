import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT } from '@/lib/i18n';
import { AppText, Card, StatusPill, colors, radius, space } from '@/ui';
import type { IconName, Tone } from '@/ui';

/** Shared building blocks for admin screens. */

export const money = (n: number) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });

export const humanize = (s: string | null | undefined) =>
  String(s ?? '—').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/** Map common admin statuses to a colour tone. */
export function statusTone(status: string | null | undefined): Tone {
  const s = String(status ?? '').toLowerCase();
  if (['approved', 'active', 'verified', 'paid', 'delivered', 'completed', 'collected', 'issued', 'online', 'confirmed'].includes(s)) return 'success';
  if (['pending', 'under_review', 'eligible', 'offered', 'contacted', 'unverified', 'planned', 'review due'].includes(s)) return 'warning';
  if (['rejected', 'suspended', 'cancelled', 'failed', 'refunded'].includes(s)) return 'danger';
  if (['paused', 'offline', 'closed', 'sold_out'].includes(s)) return 'neutral';
  return 'info';
}

export function AdminStatus({ status }: { status: string | null | undefined }) {
  const names = useT().adminShared.status;
  return <StatusPill label={names[String(status ?? '')] ?? humanize(status)} tone={statusTone(status)} />;
}

export function AdminIntro({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle?: string }) {
  return (
    <View style={styles.intro}>
      <AppText variant="overline" tone="primary">
        {eyebrow}
      </AppText>
      <AppText variant="title" accessibilityRole="header" style={styles.mt4}>
        {title}
      </AppText>
      {subtitle ? (
        <AppText tone="muted" style={styles.mt4}>
          {subtitle}
        </AppText>
      ) : null}
    </View>
  );
}

/** Label/value line used inside admin cards. */
export function Field({ label, value, icon }: { label: string; value: string; icon?: IconName }) {
  return (
    <View style={styles.field}>
      {icon ? <Ionicons name={icon} size={15} color={colors.textMuted} /> : null}
      <AppText variant="caption" tone="muted" style={styles.fieldLabel}>
        {label}
      </AppText>
      <AppText variant="caption" style={styles.fieldValue} selectable>
        {value}
      </AppText>
    </View>
  );
}

export function SoftEmpty({ text }: { text: string }) {
  return (
    <Card variant="muted">
      <AppText variant="caption" tone="muted" align="center">
        {text}
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  mt4: { marginTop: space.xs },
  intro: { marginBottom: space.lg },
  field: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 3 },
  fieldLabel: { width: 120 },
  fieldValue: { flex: 1, fontWeight: '600', color: colors.text },
});

export const adminStyles = StyleSheet.create({
  list: { gap: space.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  flex: { flex: 1 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: space.md },
  statRow: { flexDirection: 'row', gap: space.sm },
  box: { padding: space.md, borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
});
