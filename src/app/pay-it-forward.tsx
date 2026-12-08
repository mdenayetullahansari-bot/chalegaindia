import React, { useCallback, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { supabase } from '@/lib/supabase';
import { getStrings, useT } from '@/lib/i18n';
import type { Strings } from '@/lib/i18n';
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
  MyPifGift,
  PIF_GIFT_MAX_QUANTITY,
  PifGiftError,
  PifGiftSummary,
  buyPifGift,
  getPifGiftSummary,
  listMyPifGifts,
} from '@/services/pifGiftService';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  IconBadge,
  LoadingState,
  QuantityStepper,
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

type PifText = Strings['payItForward'];

const monthLabel = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? '' : getStrings().dates.monthsShort[d.getMonth()];
};

const dayMonth = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${getStrings().dates.monthsShort[d.getMonth()]}`;
};

export default function PayItForwardScreen() {
  const w = useT().payItForward;
  if (!FEATURES.payItForward) return <FeatureUnavailable title={w.title} fallbackHref="/" />;
  return <PayItForward />;
}

function PayItForward() {
  const w = useT().payItForward;
  // With basket gifts on, money in includes purchases, which are not donations.
  const MONEY_IN_LABEL = FEATURES.payItForwardPayments ? w.received : w.donated;
  const [summary, setSummary] = useState<PifSummary | null>(null);
  const [months, setMonths] = useState<PifMonth[]>([]);
  const [deliveries, setDeliveries] = useState<PifDelivery[]>([]);
  const [baskets, setBaskets] = useState<PifBasket[]>([]);
  const [impact, setImpact] = useState<{ total: number; donations: number } | null>(null);
  const [giftSummary, setGiftSummary] = useState<PifGiftSummary | null>(null);
  const [myGifts, setMyGifts] = useState<MyPifGift[]>([]);
  const [isGuest, setIsGuest] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const gifts = FEATURES.payItForwardPayments;
      const [s, m, d, b, i, gs, mg, u] = await Promise.all([
        getPifSummary(),
        getPifMonthly(),
        listPifRecentDeliveries(15),
        listPifBaskets(),
        getMyPifImpact().catch(() => null),
        gifts ? getPifGiftSummary().catch(() => null) : Promise.resolve(null),
        gifts ? listMyPifGifts().catch(() => []) : Promise.resolve([]),
        // Saved sign-in, so a slow connection doesn't make a member look like a guest.
        gifts ? supabase.auth.getSession().then((r) => r.data.session?.user ?? null).catch(() => null) : Promise.resolve(null),
      ]);
      setSummary(s);
      setMonths(m);
      setDeliveries(d);
      setBaskets(b);
      setImpact(i);
      setGiftSummary(gs);
      setMyGifts(mg);
      setIsGuest(gifts ? !u || Boolean(u.is_anonymous) : false);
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

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/" />;

  if (state === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (state === 'error' || !summary) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={w.loadError} onRetry={() => { setState('loading'); load(); }} />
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
          {w.ledger}
        </AppText>
        <AppText variant="title" tone="onDark" style={styles.mt8}>
          {w.ledgerTitle}
        </AppText>
        <View style={styles.ledger}>
          <LedgerFigure label={MONEY_IN_LABEL} value={inr(summary.total_donated)} />
          <LedgerFigure label={w.givenOut} value={inr(summary.total_given)} accent />
          <LedgerFigure label={w.inHand} value={inr(summary.balance)} />
        </View>
        {summary.committed > 0 ? (
          <AppText variant="caption" tone="onDarkMuted" style={styles.mt12}>
            {w.committed(inr(summary.committed))}
          </AppText>
        ) : null}
        <AppText variant="caption" tone="onDarkMuted" style={styles.mt8}>
          {w.givenNote}
        </AppText>
      </Card>

      <View style={[styles.statRow, styles.mt12]}>
        <Stat label={w.basketsDelivered} value={String(summary.baskets_delivered)} icon="basket" tone="success" />
        <Stat label={w.householdsHelped} value={String(summary.households_supported)} icon="home" tone="primary" />
        <Stat label={FEATURES.payItForwardPayments ? w.supporters : w.donors} value={String(summary.donors)} icon="heart" tone="points" />
      </View>

      {!FEATURES.payItForwardPayments && impact && impact.donations > 0 ? (
        <Card style={styles.mt12}>
          <View style={styles.row}>
            <IconBadge name="sparkles" tone="points" />
            <View style={styles.flex}>
              <AppText variant="subheading">{w.yourGiving(inr(impact.total))}</AppText>
              <AppText variant="caption" tone="muted">
                {w.across(impact.donations)}
              </AppText>
            </View>
          </View>
        </Card>
      ) : null}

      {/* Who it reached */}
      <SectionHeader title={w.reached} />
      <Card padded={false}>
        {(Object.keys(CATEGORY_LABEL) as PifCategory[]).map((c, index) => (
          <View key={c} style={[styles.categoryRow, index > 0 && styles.divider]}>
            <IconBadge name={CATEGORY_META[c].icon} tone={CATEGORY_META[c].tone} size="sm" />
            <AppText style={styles.flex}>{w.categories[c]}</AppText>
            <AppText variant="bodyStrong" style={styles.tabular}>
              {w.baskets(summary[c])}
            </AppText>
          </View>
        ))}
      </Card>

      {/* Month by month */}
      <SectionHeader title={w.chartTitle} />
      <Card>
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: palette.ink3 }]} />
            <AppText variant="caption" tone="muted">{MONEY_IN_LABEL}</AppText>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: colors.primary }]} />
            <AppText variant="caption" tone="muted">{w.givenOut}</AppText>
          </View>
        </View>
        <View style={styles.chart} accessibilityLabel={w.chartLabel(MONEY_IN_LABEL)}>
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
      <SectionHeader title={w.recent} />
      <Card padded={false}>
        {deliveries.length === 0 ? (
          <View style={styles.pad}>
            <AppText variant="caption" tone="muted">
              {w.noDeliveries}
            </AppText>
          </View>
        ) : (
          deliveries.map((d, index) => (
            <View key={`${d.delivered_at}-${index}`} style={[styles.categoryRow, index > 0 && styles.divider]}>
              <IconBadge name={CATEGORY_META[d.category].icon} tone={CATEGORY_META[d.category].tone} size="sm" />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{d.basket_name}</AppText>
                <AppText variant="caption" tone="muted">
                  {d.ward_id ? `${w.ward(d.ward_id)} · ` : ''}
                  {w.categories[d.category] ?? CATEGORY_LABEL[d.category]} ·{' '}
                  {dayMonth(d.delivered_at)}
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
      <SectionHeader title={w.waysToGive} />
      {!FEATURES.payItForwardPayments ? (
        <Card variant="muted">
          <View style={styles.rowBetween}>
            <AppText variant="bodyStrong">{w.givingInApp}</AppText>
            <StatusPill label={w.opensSoon} />
          </View>
          <AppText variant="caption" tone="muted" style={styles.mt8}>
            {w.givingSoon}
          </AppText>
        </Card>
      ) : null}
      {FEATURES.payItForwardPayments ? (
        <GiftSection
          baskets={baskets}
          summary={giftSummary}
          myGifts={myGifts}
          isGuest={isGuest}
          onBought={load}
        />
      ) : (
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
      )}

      {/* How it works */}
      <SectionHeader title={w.howTitle} />
      <Card>
        {[
          { icon: 'basket' as IconName, title: w.basketsTitle, copy: FEATURES.payItForwardPayments
            ? w.basketsGifts
            : w.basketsDonations },
          { icon: 'shield-checkmark' as IconName, ...w.how[0] },
          { icon: 'eye-off' as IconName, ...w.how[1] },
          { icon: 'key' as IconName, ...w.how[2] },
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

/* Buying a basket for a neighbour (FEATURES.payItForwardPayments) ----- */

type BuyResult =
  | { kind: 'done'; orderId: string; quantity: number; basketName: string }
  | { kind: 'error'; message: string; orderId: string | null };

function GiftSection({
  baskets,
  summary,
  myGifts,
  isGuest,
  onBought,
}: {
  baskets: PifBasket[];
  summary: PifGiftSummary | null;
  myGifts: MyPifGift[];
  isGuest: boolean;
  onBought: () => Promise<void>;
}) {
  const w = useT().payItForward;
  const [selected, setSelected] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [paying, setPaying] = useState(false);
  const [result, setResult] = useState<BuyResult | null>(null);

  const basket = baskets.find((b) => b.id === selected) ?? null;
  const canBuy = Platform.OS !== 'web' && !isGuest;

  const pay = async () => {
    if (!basket || paying) return;
    setPaying(true);
    setResult(null);
    try {
      const { orderId } = await buyPifGift(basket.id, quantity);
      setResult({ kind: 'done', orderId, quantity, basketName: basket.name });
      setSelected(null);
      setQuantity(1);
      await onBought();
    } catch (e) {
      const err = e instanceof PifGiftError ? e : null;
      setResult({
        kind: 'error',
        message: err?.message || getStrings().payItForward.errorFallback,
        orderId: err?.orderId ?? null,
      });
      if (err?.orderId) await onBought();
    } finally {
      setPaying(false);
    }
  };

  return (
    <View>
      <Card>
        <View style={styles.row}>
          <IconBadge name="gift" tone="primary" />
          <View style={styles.flex}>
            <AppText variant="subheading">{w.buyTitle}</AppText>
            <AppText variant="caption" tone="muted">
              {w.buyIntro(PIF_GIFT_MAX_QUANTITY)}
            </AppText>
          </View>
        </View>
        <AppText variant="caption" tone="muted" style={styles.mt8}>
          {w.giftTerms}
        </AppText>
        {Platform.OS === 'web' ? (
          <View style={styles.mt12}>
            <StatusPill label={w.androidOnly} icon="phone-portrait-outline" />
          </View>
        ) : isGuest ? (
          <AppText variant="caption" tone="muted" style={styles.mt12}>
            {w.guestNote}
          </AppText>
        ) : null}
      </Card>

      {summary && summary.bought > 0 ? (
        <View style={[styles.statRow, styles.mt12]}>
          <Stat label={w.bought} value={String(summary.bought)} icon="gift" tone="primary" />
          <Stat label={w.delivered} value={String(summary.delivered)} icon="checkmark-done" tone="success" />
          <Stat
            label={w.waiting}
            value={String(summary.waiting)}
            icon="time"
            tone="info"
            hint={summary.waiting > 0 ? inr(summary.waiting_value) : undefined}
          />
        </View>
      ) : null}

      {result?.kind === 'done' ? (
        <Card style={styles.mt12}>
          <View style={styles.row}>
            <IconBadge name="checkmark-circle" tone="success" />
            <View style={styles.flex}>
              <AppText variant="subheading">{w.thanks}</AppText>
              <AppText variant="caption" tone="muted">
                {w.paidBody(result.quantity, result.basketName, result.orderId)}
              </AppText>
            </View>
          </View>
        </Card>
      ) : null}

      {result?.kind === 'error' ? (
        <Card style={styles.mt12}>
          <ErrorState
            title={w.notConfirmed}
            message={result.orderId ? w.withOrder(result.message, result.orderId) : result.message}
          />
        </Card>
      ) : null}

      <View style={styles.list}>
        {baskets.map((b) => {
          const isSelected = b.id === selected;
          return (
            <Card key={b.id} variant={isSelected ? 'outline' : 'default'}>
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

              {canBuy && !isSelected ? (
                <Button
                  label={w.buyFor}
                  icon="gift-outline"
                  variant="secondary"
                  size="sm"
                  fullWidth
                  disabled={paying}
                  onPress={() => {
                    setSelected(b.id);
                    setQuantity(1);
                    setResult(null);
                  }}
                  style={styles.mt12}
                />
              ) : null}

              {canBuy && isSelected ? (
                <View style={styles.mt12}>
                  <View style={styles.rowBetween}>
                    <AppText variant="bodyStrong">{w.howMany}</AppText>
                    <QuantityStepper
                      value={quantity}
                      min={1}
                      label={w.basketsLabel}
                      disabled={paying}
                      onDecrement={() => setQuantity((q) => Math.max(1, q - 1))}
                      onIncrement={() => setQuantity((q) => Math.min(PIF_GIFT_MAX_QUANTITY, q + 1))}
                    />
                  </View>
                  <AppText variant="caption" tone="muted" style={styles.mt8}>
                    {w.total(inr(b.value * quantity), PIF_GIFT_MAX_QUANTITY)}
                  </AppText>
                  <Button
                    label={w.pay(inr(b.value * quantity))}
                    icon="card-outline"
                    fullWidth
                    loading={paying}
                    onPress={pay}
                    accessibilityHint={w.payHint}
                    style={styles.mt12}
                  />
                  <Button
                    label={w.notNow}
                    variant="ghost"
                    size="sm"
                    fullWidth
                    disabled={paying}
                    onPress={() => setSelected(null)}
                    style={styles.mt8}
                  />
                </View>
              ) : null}
            </Card>
          );
        })}
      </View>

      {myGifts.length > 0 ? (
        <>
          <SectionHeader title={w.yourGifts} />
          <Card padded={false}>
            {myGifts.map((g, index) => (
              <View key={g.order_id} style={[styles.categoryRow, index > 0 && styles.divider]}>
                <AppText style={styles.emoji}>{g.emoji}</AppText>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">
                    {g.quantity} × {g.basket_name}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {g.order_id} · {dayMonth(g.created_at)} ·{' '}
                    {inr(g.total)}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {giftProgress(g, w)}
                  </AppText>
                </View>
                <GiftPill gift={g} />
              </View>
            ))}
          </Card>
        </>
      ) : null}
    </View>
  );
}

function giftProgress(g: MyPifGift, w: PifText) {
  if (g.payment_status === 'refunded') return w.refunded;
  if (g.payment_status !== 'paid') return w.notPaidYet;
  const parts = [
    g.delivered > 0 ? w.deliveredN(g.delivered) : null,
    g.on_the_way > 0 ? w.onTheWayN(g.on_the_way) : null,
    g.waiting > 0 ? w.waitingN(g.waiting) : null,
  ].filter(Boolean);
  return parts.join(' · ') || w.paid;
}

function GiftPill({ gift }: { gift: MyPifGift }) {
  const w = useT().payItForward;
  if (gift.payment_status === 'refunded') return <StatusPill label={w.refunded} />;
  if (gift.payment_status !== 'paid') return <StatusPill label={w.pending} tone="warning" />;
  if (gift.waiting === 0 && gift.on_the_way === 0) return <StatusPill label={w.delivered} tone="success" />;
  return <StatusPill label={w.paid} tone="primary" />;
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
