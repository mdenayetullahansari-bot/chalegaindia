import React, { useCallback, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { supabase } from '@/lib/supabase';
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

// With basket gifts on, money in includes purchases, which are not donations.
const MONEY_IN_LABEL = FEATURES.payItForwardPayments ? 'Received' : 'Donated';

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
          <LedgerFigure label={MONEY_IN_LABEL} value={inr(summary.total_donated)} />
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
        <Stat label={FEATURES.payItForwardPayments ? 'Supporters' : 'Donors'} value={String(summary.donors)} icon="heart" tone="points" />
      </View>

      {!FEATURES.payItForwardPayments && impact && impact.donations > 0 ? (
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
            <AppText variant="caption" tone="muted">{MONEY_IN_LABEL}</AppText>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: colors.primary }]} />
            <AppText variant="caption" tone="muted">Given out</AppText>
          </View>
        </View>
        <View style={styles.chart} accessibilityLabel={`${MONEY_IN_LABEL} and given out for the last 6 months`}>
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
      <SectionHeader title="How it works" />
      <Card>
        {[
          { icon: 'basket' as IconName, title: 'Baskets, not cash', copy: FEATURES.payItForwardPayments
            ? 'Every basket bought here is filled with essentials from the Bazaar and delivered to the door by Chalega partners.'
            : 'Donations buy essentials from the Bazaar, delivered to the door by Chalega partners.' },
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

/* Buying a basket for a neighbour (FEATURES.payItForwardPayments) ----- */

const GIFT_TERMS =
  'This is a purchase from Chalega, not a donation, and it is not tax-deductible. ' +
  'Your basket waits for a verified neighbour and is delivered by a Chalega partner. ' +
  'You can ask for a refund while your baskets are still waiting; once a basket is on its way it can’t be refunded.';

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
        message: err?.message || 'Something went wrong. Please try again.',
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
            <AppText variant="subheading">Buy a basket for a neighbour</AppText>
            <AppText variant="caption" tone="muted">
              Pick a basket and how many (up to {PIF_GIFT_MAX_QUANTITY}). It’s paid like any Chalega order.
            </AppText>
          </View>
        </View>
        <AppText variant="caption" tone="muted" style={styles.mt8}>
          {GIFT_TERMS}
        </AppText>
        {Platform.OS === 'web' ? (
          <View style={styles.mt12}>
            <StatusPill label="Available in the Android app" icon="phone-portrait-outline" />
          </View>
        ) : isGuest ? (
          <AppText variant="caption" tone="muted" style={styles.mt12}>
            Create a Chalega account (More → Profile) to buy a basket. Guest accounts can’t pay online.
          </AppText>
        ) : null}
      </Card>

      {summary && summary.bought > 0 ? (
        <View style={[styles.statRow, styles.mt12]}>
          <Stat label="Bought" value={String(summary.bought)} icon="gift" tone="primary" />
          <Stat label="Delivered" value={String(summary.delivered)} icon="checkmark-done" tone="success" />
          <Stat
            label="Waiting"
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
              <AppText variant="subheading">Thank you</AppText>
              <AppText variant="caption" tone="muted">
                Your {result.quantity} × {result.basketName} {result.quantity === 1 ? 'is' : 'are'} paid (order{' '}
                {result.orderId}). We’ll show here when {result.quantity === 1 ? 'it is' : 'they are'} delivered.
              </AppText>
            </View>
          </View>
        </Card>
      ) : null}

      {result?.kind === 'error' ? (
        <Card style={styles.mt12}>
          <ErrorState
            title="Payment not confirmed"
            message={result.orderId ? `${result.message} Order ${result.orderId}.` : result.message}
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
                  label="Buy for a neighbour"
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
                    <AppText variant="bodyStrong">How many baskets?</AppText>
                    <QuantityStepper
                      value={quantity}
                      min={1}
                      label="Baskets"
                      disabled={paying}
                      onDecrement={() => setQuantity((q) => Math.max(1, q - 1))}
                      onIncrement={() => setQuantity((q) => Math.min(PIF_GIFT_MAX_QUANTITY, q + 1))}
                    />
                  </View>
                  <AppText variant="caption" tone="muted" style={styles.mt8}>
                    Total {inr(b.value * quantity)}, no delivery fee. Up to {PIF_GIFT_MAX_QUANTITY} per order.
                  </AppText>
                  <Button
                    label={`Pay ${inr(b.value * quantity)}`}
                    icon="card-outline"
                    fullWidth
                    loading={paying}
                    onPress={pay}
                    accessibilityHint="Opens Razorpay to pay for this purchase"
                    style={styles.mt12}
                  />
                  <Button
                    label="Not now"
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
          <SectionHeader title="Your gifts" />
          <Card padded={false}>
            {myGifts.map((g, index) => (
              <View key={g.order_id} style={[styles.categoryRow, index > 0 && styles.divider]}>
                <AppText style={styles.emoji}>{g.emoji}</AppText>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">
                    {g.quantity} × {g.basket_name}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {g.order_id} · {new Date(g.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} ·{' '}
                    {inr(g.total)}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {giftProgress(g)}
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

function giftProgress(g: MyPifGift) {
  if (g.payment_status === 'refunded') return 'Refunded';
  if (g.payment_status !== 'paid') return 'Payment not confirmed yet';
  const parts = [
    g.delivered > 0 ? `${g.delivered} delivered` : null,
    g.on_the_way > 0 ? `${g.on_the_way} on the way` : null,
    g.waiting > 0 ? `${g.waiting} waiting for a neighbour` : null,
  ].filter(Boolean);
  return parts.join(' · ') || 'Paid';
}

function GiftPill({ gift }: { gift: MyPifGift }) {
  if (gift.payment_status === 'refunded') return <StatusPill label="Refunded" />;
  if (gift.payment_status !== 'paid') return <StatusPill label="Pending" tone="warning" />;
  if (gift.waiting === 0 && gift.on_the_way === 0) return <StatusPill label="Delivered" tone="success" />;
  return <StatusPill label="Paid" tone="primary" />;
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
