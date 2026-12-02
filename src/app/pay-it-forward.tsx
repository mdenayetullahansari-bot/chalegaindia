import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import {
  CATEGORY_LABEL,
  PifBasket,
  PifCategory,
  PifDelivery,
  PifMonth,
  PifSummary,
  getMyPifImpact,
  getPifMonthly,
  getPifSummary,
  inr,
  listPifBaskets,
  listPifRecentDeliveries,
} from '@/services/payItForwardService';
import {
  AppText,
  Card,
  ErrorState,
  IconBadge,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  Stat,
  StatusPill,
  colors,
  palette,
  radius,
  space,
} from '@/ui';
import type { IconName, Tone } from '@/ui';

const CATEGORY_META: Record<PifCategory, { icon: IconName; tone: Tone }> = {
  bpl: { icon: 'home', tone: 'primary' },
  disability: { icon: 'accessibility', tone: 'info' },
  widow: { icon: 'heart', tone: 'points' },
  orphanage: { icon: 'people', tone: 'success' },
};

const monthLabel = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { month: 'short' });

export default function PayItForwardScreen() {
  if (!FEATURES.payItForward) return <FeatureUnavailable title="Pay It Forward" fallbackHref="/" />;
  return <PayItForward />;
}

function PayItForward() {
  const [summary, setSummary] = useState<PifSummary | null>(null);
  const [months, setMonths] = useState<PifMonth[]>([]);
  const [deliveries, setDeliveries] = useState<PifDelivery[]>([]);
  const [baskets, setBaskets] = useState<PifBasket[]>([]);
  const [impact, setImpact] = useState<{ total: number; donations: number } | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, m, d, b, i] = await Promise.all([
        getPifSummary(),
        getPifMonthly(),
        listPifRecentDeliveries(15),
        listPifBaskets(),
        getMyPifImpact().catch(() => null),
      ]);
      setSummary(s);
      setMonths(m);
      setDeliveries(d);
      setBaskets(b);
      setImpact(i);
      setState('ready');
    } catch (e) {
      console.log('Pay It Forward: load failed', e);
      setState('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const maxMonth = useMemo(() => Math.max(1, ...months.map((m) => Math.max(m.donated, m.given))), [months]);

  const header = <ScreenHeader title="Pay It Forward" subtitle="আগে এগিয়ে দিন" fallbackHref="/" />;

  if (state === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading the community ledger…" />
      </Screen>
    );
  }

  if (state === 'error' || !summary) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title="We couldn’t load Pay It Forward" onRetry={() => { setState('loading'); load(); }} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      edges={['top', 'bottom']}
      header={header}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
    >
      {/* The ledger: always shown together */}
      <Card variant="hero">
        <AppText variant="overline" tone="onDarkMuted">
          Community ledger
        </AppText>
        <AppText variant="title" tone="onDark" style={styles.mt8}>
          Neighbours feeding neighbours
        </AppText>
        <View style={styles.ledger}>
          <LedgerFigure label="Donated" value={inr(summary.total_donated)} />
          <LedgerFigure label="Given out" value={inr(summary.total_given)} accent />
          <LedgerFigure label="In hand" value={inr(summary.balance)} />
        </View>
        {summary.committed > 0 ? (
          <AppText variant="caption" tone="onDarkMuted" style={styles.mt12}>
            Another {inr(summary.committed)} is set aside for baskets on their way.
          </AppText>
        ) : null}
        <AppText variant="caption" tone="onDarkMuted" style={styles.mt8}>
          “Given out” counts only baskets confirmed as received with the recipient’s code.
        </AppText>
      </Card>

      <View style={[styles.statRow, styles.mt12]}>
        <Stat label="Baskets delivered" value={String(summary.baskets_delivered)} icon="basket" tone="success" />
        <Stat label="Households helped" value={String(summary.households_supported)} icon="home" tone="primary" />
        <Stat label="Donors" value={String(summary.donors)} icon="heart" tone="points" />
      </View>

      {impact && impact.donations > 0 ? (
        <Card style={styles.mt12}>
          <View style={styles.row}>
            <IconBadge name="sparkles" tone="points" />
            <View style={styles.flex}>
              <AppText variant="subheading">Your giving: {inr(impact.total)}</AppText>
              <AppText variant="caption" tone="muted">
                Across {impact.donations} {impact.donations === 1 ? 'donation' : 'donations'}. Thank you.
              </AppText>
            </View>
          </View>
        </Card>
      ) : null}

      {/* Who it reached */}
      <SectionHeader title="Who it reached" />
      <Card padded={false}>
        {(Object.keys(CATEGORY_LABEL) as PifCategory[]).map((c, index) => (
          <View key={c} style={[styles.categoryRow, index > 0 && styles.divider]}>
            <IconBadge name={CATEGORY_META[c].icon} tone={CATEGORY_META[c].tone} size="sm" />
            <AppText style={styles.flex}>{CATEGORY_LABEL[c]}</AppText>
            <AppText variant="bodyStrong" style={styles.tabular}>
              {summary[c]} {summary[c] === 1 ? 'basket' : 'baskets'}
            </AppText>
          </View>
        ))}
      </Card>

      {/* Month by month */}
      <SectionHeader title="Money in and baskets out" />
      <Card>
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: palette.ink3 }]} />
            <AppText variant="caption" tone="muted">Donated</AppText>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: colors.primary }]} />
            <AppText variant="caption" tone="muted">Given out</AppText>
          </View>
        </View>
        <View style={styles.chart} accessibilityLabel="Donated and given out for the last 6 months">
          {months.map((m) => (
            <View key={m.month} style={styles.chartCol}>
              <View style={styles.bars}>
                <View style={[styles.bar, { height: `${(m.donated / maxMonth) * 100}%`, backgroundColor: palette.ink3 }]} />
                <View style={[styles.bar, { height: `${(m.given / maxMonth) * 100}%`, backgroundColor: colors.primary }]} />
              </View>
              <AppText variant="caption" tone="muted">
                {monthLabel(m.month)}
              </AppText>
            </View>
          ))}
        </View>
      </Card>

      {/* Recent deliveries, anonymous */}
      <SectionHeader title="Recent deliveries" />
      <Card padded={false}>
        {deliveries.length === 0 ? (
          <View style={styles.pad}>
            <AppText variant="caption" tone="muted">
              No deliveries yet. They’ll appear here, without names, as baskets are received.
            </AppText>
          </View>
        ) : (
          deliveries.map((d, index) => (
            <View key={`${d.delivered_at}-${index}`} style={[styles.categoryRow, index > 0 && styles.divider]}>
              <IconBadge name={CATEGORY_META[d.category].icon} tone={CATEGORY_META[d.category].tone} size="sm" />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{d.basket_name}</AppText>
                <AppText variant="caption" tone="muted">
                  {d.ward_id ? `Ward ${d.ward_id} · ` : ''}
                  {CATEGORY_LABEL[d.category]} ·{' '}
                  {new Date(d.delivered_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                </AppText>
              </View>
              <AppText variant="bodyStrong" style={styles.tabular}>
                {inr(d.value)}
              </AppText>
            </View>
          ))
        )}
      </Card>

      {/* Ways to give */}
      <SectionHeader title="Ways to give" />
      {!FEATURES.payItForwardPayments ? (
        <Card variant="muted">
          <View style={styles.rowBetween}>
            <AppText variant="bodyStrong">Giving in the app</AppText>
            <StatusPill label="Opens soon" />
          </View>
          <AppText variant="caption" tone="muted" style={styles.mt8}>
            Soon you’ll be able to round up at checkout, gift a basket or give any amount. For now,
            donations are received by our partner and recorded here once they arrive.
          </AppText>
        </Card>
      ) : null}
      <View style={styles.list}>
        {baskets.map((b) => (
          <Card key={b.id}>
            <View style={styles.row}>
              <AppText style={styles.emoji}>{b.emoji}</AppText>
              <View style={styles.flex}>
                <AppText variant="subheading">
                  {b.name} <AppText variant="caption" tone="muted">{b.name_bn}</AppText>
                </AppText>
                <AppText variant="caption" tone="muted">
                  {b.contents}
                </AppText>
              </View>
              <AppText variant="subheading" style={styles.tabular}>
                {inr(b.value)}
              </AppText>
            </View>
          </Card>
        ))}
      </View>

      {/* How it works */}
      <SectionHeader title="How it works" />
      <Card>
        {[
          { icon: 'basket' as IconName, title: 'Baskets, not cash', copy: 'Donations buy essentials from the Bazaar, delivered to the door by Chalega partners.' },
          { icon: 'shield-checkmark' as IconName, title: 'Verified, not self-declared', copy: 'BPL ration cards, UDID disability cards, widow pension cards and children’s home registrations are checked before anyone is helped.' },
          { icon: 'eye-off' as IconName, title: 'Dignity first', copy: 'We never show names or photos of the people who receive help. Only totals are public.' },
          { icon: 'key' as IconName, title: 'Confirmed on delivery', copy: 'Each basket counts as given only when the recipient shares their 4-digit code.' },
        ].map((item, index) => (
          <View key={item.title} style={[styles.row, index > 0 && styles.mt12]}>
            <Ionicons name={item.icon} size={20} color={colors.primary} />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{item.title}</AppText>
              <AppText variant="caption" tone="muted">
                {item.copy}
              </AppText>
            </View>
          </View>
        ))}
      </Card>
    </Screen>
  );
}

function LedgerFigure({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={[styles.figure, accent && styles.figureAccent]}>
      <AppText variant="caption" tone="onDarkMuted">
        {label}
      </AppText>
      <AppText variant="metricSm" tone={accent ? 'onDarkAccent' : 'onDark'} style={styles.tabular} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  statRow: { flexDirection: 'row', gap: space.sm },
  list: { gap: space.md, marginTop: space.md },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  pad: { padding: space.lg },
  ledger: { flexDirection: 'row', gap: space.sm, marginTop: space.lg },
  figure: { flex: 1, padding: space.md, borderRadius: radius.md, backgroundColor: palette.midnight3 },
  figureAccent: { borderWidth: 1, borderColor: palette.tealBright },
  categoryRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  legend: { flexDirection: 'row', gap: space.lg },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, height: 140, marginTop: space.md },
  chartCol: { flex: 1, alignItems: 'center', gap: space.xs, height: '100%', justifyContent: 'flex-end' },
  bars: { flex: 1, width: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 3 },
  bar: { width: 10, minHeight: 2, borderRadius: 3 },
  emoji: { fontSize: 28 },
});
