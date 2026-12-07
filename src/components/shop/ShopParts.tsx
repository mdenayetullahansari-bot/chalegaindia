import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Product } from '@/data/products';
import { useT } from '@/lib/i18n';
import { AppText, Button, QuantityStepper, colors, elevation, palette, radius, space, tones } from '@/ui';

import {
  AISLE_META,
  FREE_DELIVERY_THRESHOLD,
  ResolvedBasket,
  rupees,
  toneFor,
} from './shopData';

/* ------------------------------------------------------------------ */
/* Product tile                                                        */
/* ------------------------------------------------------------------ */

type CardActions = {
  quantity: number;
  favourite: boolean;
  onOpen: () => void;
  onAdd: () => void;
  onRemove: () => void;
  onToggleFavourite: () => void;
};

export function ProductCard({
  product,
  width,
  quantity,
  favourite,
  onOpen,
  onAdd,
  onRemove,
  onToggleFavourite,
}: CardActions & { product: Product; width?: number }) {
  const t = tones[toneFor(product)];
  const tr = useT();
  return (
    <View style={[styles.card, width ? { width } : styles.cardFlex]}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={tr.shop.productLabel(product.name, rupees(product.price), product.unit)}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <View style={[styles.cardArt, { backgroundColor: t.bg }]}>
          <AppText style={styles.cardEmoji} accessibilityElementsHidden importantForAccessibility="no">
            {product.emoji}
          </AppText>
          {product.featuredToday ? (
            <Tag label={tr.shop.tagToday} bg={palette.midnight} fg={palette.white} />
          ) : product.seasonal ? (
            <Tag label={tr.shop.tagSeasonal} bg={palette.white} fg={colors.success} />
          ) : null}
        </View>
        <View style={styles.cardBody}>
          <AppText variant="bodyStrong" numberOfLines={2}>
            {product.name}
          </AppText>
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {tr.shop.perUnit(product.unit)}
          </AppText>
        </View>
      </Pressable>
      <HeartButton active={favourite} name={product.name} onPress={onToggleFavourite} style={styles.heart} />
      <View style={styles.cardFoot}>
        <AppText variant="subheading" style={styles.tabular}>
          {rupees(product.price)}
        </AppText>
        {quantity === 0 ? (
          <Pressable
            onPress={onAdd}
            accessibilityRole="button"
            accessibilityLabel={tr.shop.addToCart(product.name)}
            hitSlop={6}
            style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={20} color={palette.white} />
          </Pressable>
        ) : (
          <QuantityStepper size="sm" value={quantity} onDecrement={onRemove} onIncrement={onAdd} label={product.name} />
        )}
      </View>
    </View>
  );
}

function Tag({ label, bg, fg }: { label: string; bg: string; fg: string }) {
  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      <AppText variant="caption" style={[styles.tagText, { color: fg }]}>
        {label}
      </AppText>
    </View>
  );
}

export function HeartButton({
  active,
  name,
  onPress,
  style,
  size = 18,
}: {
  active: boolean;
  name: string;
  onPress: () => void;
  style?: object;
  size?: number;
}) {
  const tr = useT();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={active ? tr.shop.unsave(name) : tr.shop.save(name)}
      accessibilityState={{ selected: active }}
      aria-pressed={active}
      style={({ pressed }) => [styles.heartBtn, style, pressed && styles.pressed]}
    >
      <Ionicons name={active ? 'heart' : 'heart-outline'} size={size} color={active ? colors.danger : colors.textMuted} />
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */
/* Horizontal rail                                                     */
/* ------------------------------------------------------------------ */

export function Rail({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.rail} contentContainerStyle={styles.railContent}>
      {children}
    </ScrollView>
  );
}

export function RailHeader({ title, caption, actionLabel, onAction }: { title: string; caption?: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={styles.railHeader}>
      <View style={styles.flex}>
        <AppText variant="heading" accessibilityRole="header">
          {title}
        </AppText>
        {caption ? (
          <AppText variant="caption" tone="muted">
            {caption}
          </AppText>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
          <AppText variant="caption" tone="primary" style={styles.bold}>
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Ready basket                                                        */
/* ------------------------------------------------------------------ */

export function BasketCard({
  basket,
  inCart,
  adding,
  onAdd,
  onGarden,
}: {
  basket: ResolvedBasket;
  inCart: boolean;
  adding: boolean;
  onAdd: () => void;
  onGarden?: () => void;
}) {
  const t = tones[basket.tone];
  const tr = useT();
  const free = basket.total >= FREE_DELIVERY_THRESHOLD;
  return (
    <View style={styles.basket}>
      <View style={[styles.basketTop, { backgroundColor: t.bg }]}>
        <AppText style={styles.basketEmoji} accessibilityElementsHidden importantForAccessibility="no">
          {basket.emoji}
        </AppText>
        <View style={styles.basketStack}>
          {basket.lines.slice(0, 5).map((l) => (
            <View key={l.product.id} style={styles.basketDot}>
              <AppText style={styles.basketDotEmoji}>{l.product.emoji}</AppText>
            </View>
          ))}
        </View>
      </View>
      <View style={styles.basketBody}>
        <AppText variant="subheading" numberOfLines={1}>
          {basket.title}
        </AppText>
        <AppText variant="caption" tone="muted" numberOfLines={2} style={styles.basketBlurb}>
          {basket.blurb}
        </AppText>
        <AppText variant="caption" tone="subtle" numberOfLines={2}>
          {basket.lines.map((l) => `${l.product.name}${l.qty > 1 ? ` ×${l.qty}` : ''}`).join(' · ')}
        </AppText>
        <View style={styles.basketPrice}>
          <AppText variant="heading" style={styles.tabular}>
            {rupees(basket.total)}
          </AppText>
          {free ? (
            <View style={[styles.miniPill, { backgroundColor: tones.success.bg }]}>
              <Ionicons name="bicycle" size={12} color={tones.success.fg} />
              <AppText variant="caption" style={[styles.bold, { color: tones.success.fg }]}>
                {tr.shop.shipsFree}
              </AppText>
            </View>
          ) : null}
        </View>
        <Button
          label={inCart ? tr.shop.addAgain : tr.shop.addBasket}
          icon={inCart ? 'checkmark' : 'basket'}
          size="sm"
          variant={inCart ? 'secondary' : 'primary'}
          loading={adding}
          onPress={onAdd}
          fullWidth
        />
        {onGarden ? (
          <Pressable onPress={onGarden} hitSlop={6} accessibilityRole="button" style={styles.gardenLink}>
            <Ionicons name="leaf-outline" size={13} color={colors.success} />
            <AppText variant="caption" tone="success" style={styles.bold}>
              {tr.shop.startInGarden}
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Aisle tile                                                          */
/* ------------------------------------------------------------------ */

export function AisleTile({ aisle, count, onPress }: { aisle: keyof typeof AISLE_META; count: number; onPress: () => void }) {
  const meta = AISLE_META[aisle];
  const t = tones[meta.tone];
  const tr = useT();
  const label = tr.shop.aisles[aisle];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${tr.shop.itemsCount(count)}`}
      style={({ pressed }) => [styles.aisle, { backgroundColor: t.bg }, pressed && styles.pressed]}
    >
      <AppText style={styles.aisleEmoji} accessibilityElementsHidden importantForAccessibility="no">
        {meta.emoji}
      </AppText>
      <AppText variant="bodyStrong" numberOfLines={2}>
        {label}
      </AppText>
      <AppText variant="caption" style={{ color: t.fg }}>
        {tr.shop.itemsCount(count)}
      </AppText>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */
/* Sticky cart bar with free-delivery meter                            */
/* ------------------------------------------------------------------ */

export function CartBar({
  count,
  total,
  subtotal,
  deliveryFee,
  onPress,
}: {
  count: number;
  total: number;
  subtotal: number;
  deliveryFee: number;
  onPress: () => void;
}) {
  const left = Math.max(FREE_DELIVERY_THRESHOLD - subtotal, 0);
  const pct = Math.min(subtotal / FREE_DELIVERY_THRESHOLD, 1);
  const tr = useT();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={tr.shop.viewCartLabel(count, rupees(total), left === 0 ? tr.shop.freeUnlocked : tr.shop.moreForFree(rupees(left)))}
      style={({ pressed }) => [styles.cartBar, pressed && styles.pressed]}
    >
      <View style={styles.cartBarRow}>
        <View style={styles.cartBarCount}>
          <Ionicons name="bag-handle" size={16} color={palette.tealBright} />
          <AppText variant="bodyStrong" tone="onDark">
            {count}
          </AppText>
        </View>
        <View style={styles.flex}>
          <AppText variant="bodyStrong" tone="onDark" style={styles.tabular}>
            {rupees(total)}
          </AppText>
          <AppText variant="caption" tone="onDarkMuted" numberOfLines={1}>
            {left === 0
              ? tr.shop.freeUnlocked
              : tr.shop.moreForFreeNow(rupees(left), rupees(deliveryFee))}
          </AppText>
        </View>
        <AppText variant="bodyStrong" tone="onDarkAccent">
          {tr.shop.viewCart}
        </AppText>
        <Ionicons name="chevron-forward" size={18} color={palette.tealBright} />
      </View>
      <View style={styles.meterTrack}>
        <View style={[styles.meterFill, { width: `${pct * 100}%`, backgroundColor: left === 0 ? palette.limeBright : palette.tealBright }]} />
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.8 },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
    ...elevation.card,
  },
  cardFlex: { flex: 1 },
  cardArt: { height: 112, alignItems: 'center', justifyContent: 'center' },
  cardEmoji: { fontSize: 56, lineHeight: 66 },
  cardBody: { paddingHorizontal: space.md, paddingTop: space.sm },
  cardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingTop: space.xs,
    paddingBottom: space.md,
    minHeight: 48,
  },
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tag: { position: 'absolute', left: space.sm, top: space.sm, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill },
  tagText: { fontSize: 11, lineHeight: 15, fontWeight: '800' },
  heart: { position: 'absolute', right: space.sm, top: space.sm },
  heartBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  rail: { marginHorizontal: -space.gutter },
  railContent: { paddingHorizontal: space.gutter, gap: space.md, paddingBottom: space.xs },
  railHeader: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md, marginTop: space.xxl, marginBottom: space.md },

  basket: {
    width: 248,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
    ...elevation.card,
  },
  basketTop: { height: 88, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg },
  basketEmoji: { fontSize: 44, lineHeight: 52 },
  basketStack: { flexDirection: 'row' },
  basketDot: {
    width: 30,
    height: 30,
    marginLeft: -8,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  basketDotEmoji: { fontSize: 15, lineHeight: 19 },
  basketBody: { padding: space.md, gap: space.xs },
  basketBlurb: { minHeight: 36 },
  basketPrice: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs, marginBottom: space.sm },
  miniPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill },
  gardenLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: space.xs },

  aisle: { width: '31.5%', flexGrow: 1, minHeight: 104, padding: space.md, borderRadius: radius.lg, gap: 2 },
  aisleEmoji: { fontSize: 30, lineHeight: 36, marginBottom: space.xs },

  cartBar: {
    marginHorizontal: space.md,
    marginBottom: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.hero,
    overflow: 'hidden',
    ...elevation.raised,
  },
  cartBarRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  cartBarCount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.sm,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: palette.midnight3,
  },
  meterTrack: { height: 4, backgroundColor: palette.midnight3 },
  meterFill: { height: 4 },
});
