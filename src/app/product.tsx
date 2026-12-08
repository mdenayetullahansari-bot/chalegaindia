import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Product } from '@/data/products';
import { useCatalog } from '@/lib/catalog';
import { getStrings, useT } from '@/lib/i18n';
import { addToCart, getCart, removeFromCart } from '@/lib/cart';
import { getFavourites, recordProductView, toggleFavourite } from '@/lib/shopPrefs';
import { HeartButton, ProductCard, Rail, RailHeader } from '@/components/shop/ShopParts';
import {
  AISLE_META,
  DELIVERY_TIERS,
  basketsContaining,
  rupees,
  toneFor,
} from '@/components/shop/shopData';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  QuantityStepper,
  Screen,
  ScreenHeader,
  StatusPill,
  colors,
  radius,
  space,
  tones,
} from '@/ui';

export default function ProductScreen() {
  const router = useRouter();
  const t = useT();
  const w = t.product;

  const { id } = useLocalSearchParams<{ id?: string }>();
  // Current catalogue, so the page shows today's price and availability.
  const products = useCatalog();
  const availableProducts = useMemo(() => products.filter((p) => p.available), [products]);

  const product = useMemo<Product | undefined>(
    () => products.find((item) => item.id === id),
    [products, id],
  );

  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);

  // New: favourites, recently viewed, and live cart counts for the rail.
  const [favourite, setFavourite] = useState(false);
  const [favourites, setFavourites] = useState<string[]>([]);
  const [cart, setCart] = useState<Record<string, number>>({});

  useEffect(() => {
    if (product) recordProductView(product.id);
  }, [product]);

  useFocusEffect(
    useCallback(() => {
      getFavourites().then((list) => {
        setFavourites(list);
        setFavourite(!!product && list.includes(product.id));
      });
      getCart().then(setCart).catch(() => setCart({}));
    }, [product]),
  );

  if (!product) {
    return (
      <Screen edges={['top', 'bottom']} header={<ScreenHeader title={w.title} fallbackHref="/shop" />}>
        <Card>
          <EmptyState
            icon="search"
            title={w.notFoundTitle}
            message={w.notFoundBody}
            actionLabel={w.backToShop}
            onAction={() => router.replace('/shop')}
          />
        </Card>
      </Screen>
    );
  }

  const total = product.price * quantity;

  const addProductToCart = async () => {
    try {
      setAdding(true);

      await addToCart(product.id, quantity);

      // The shared cart is updated first. Returning to Shop gives
      // an immediate, reliable confirmation on web and native.
      router.replace('/shop');
    } catch (error) {
      console.log('Product cart error:', error);
      Alert.alert(getStrings().shop.addFailed, getStrings().shop.tryAgain);
    } finally {
      setAdding(false);
    }
  };

  const onToggleFavourite = async (target: Product) => {
    const next = await toggleFavourite(target.id);
    setFavourites(next);
    if (target.id === product.id) setFavourite(next.includes(product.id));
  };

  const railAdd = async (target: Product) => {
    try {
      setCart(await addToCart(target.id, 1));
    } catch {
      Alert.alert(getStrings().shop.addFailed, getStrings().shop.tryAgain);
    }
  };

  const railRemove = async (target: Product) => {
    try {
      setCart(await removeFromCart(target.id, 1));
    } catch {
      Alert.alert(getStrings().shop.updateFailed, getStrings().shop.tryAgain);
    }
  };

  const tint = tones[toneFor(product)];
  const aisle = AISLE_META[product.category];
  const aisleLabel = t.shop.aisles[product.category] ?? aisle.label;
  const inCart = cart[product.id] || 0;
  const baskets = basketsContaining(product.id);
  const moreFromAisle = availableProducts
    .filter((p) => p.category === product.category && p.id !== product.id)
    .sort((a, b) => Number(b.featuredToday) - Number(a.featuredToday))
    .slice(0, 8);

  return (
    <Screen
      edges={['top', 'bottom']}
      header={
        <ScreenHeader
          title={product.name}
          subtitle={aisleLabel}
          fallbackHref="/shop"
          right={<HeartButton active={favourite} name={product.name} onPress={() => onToggleFavourite(product)} size={22} />}
        />
      }
      footer={
        <View style={styles.footerBar}>
          <QuantityStepper
            value={quantity}
            min={1}
            disabled={adding || !product.available}
            onDecrement={() => setQuantity(Math.max(1, quantity - 1))}
            onIncrement={() => setQuantity(quantity + 1)}
            label={product.name}
          />
          <Button
            label={
              !product.available
                ? w.unavailable
                : inCart > 0
                  ? w.addMore(quantity, rupees(total))
                  : w.addTotal(rupees(total))
            }
            icon="cart"
            loading={adding}
            disabled={!product.available}
            onPress={addProductToCart}
            style={styles.flex}
            fullWidth
          />
        </View>
      }
    >
      {/* Hero */}
      <View style={[styles.hero, { backgroundColor: tint.bg }]}>
        <View style={[styles.halo, { backgroundColor: colors.surface }]} />
        <AppText style={styles.heroEmoji} accessibilityElementsHidden importantForAccessibility="no">
          {product.emoji}
        </AppText>
        <View style={styles.heroAisle}>
          <AppText style={styles.aisleEmoji}>{aisle.emoji}</AppText>
          <AppText variant="caption" style={[styles.bold, { color: tint.fg }]}>
            {aisleLabel}
          </AppText>
        </View>
      </View>

      <View style={styles.pills}>
        <StatusPill
          label={product.available ? w.available : w.currentlyUnavailable}
          tone={product.available ? 'success' : 'neutral'}
          icon={product.available ? 'checkmark' : 'close'}
        />
        {product.seasonal ? <StatusPill label={w.seasonal} tone="success" icon="leaf" /> : null}
        {product.featuredToday ? <StatusPill label={w.todaysPick} tone="streak" icon="star" /> : null}
        {inCart > 0 ? <StatusPill label={w.inCart(inCart)} tone="primary" icon="bag-handle" /> : null}
      </View>

      <AppText variant="title" style={styles.mt12} accessibilityRole="header">
        {product.name}
      </AppText>

      <View style={styles.priceRow}>
        <AppText variant="title" tone="primary" style={styles.tabular}>
          {rupees(product.price)}
        </AppText>
        <AppText tone="muted">/ {product.unit}</AppText>
      </View>

      <AppText tone="muted" style={styles.mt12}>
        {product.description}
      </AppText>

      {/* Ready baskets that include this item */}
      {baskets.map((b) => (
        <Card key={b.id} style={styles.mt16} onPress={() => router.replace('/shop')} accessibilityLabel={w.basketLabel(b.title)}>
          <View style={styles.infoRow}>
            <View style={[styles.basketIcon, { backgroundColor: tones[b.tone].bg }]}>
              <AppText style={styles.basketEmoji}>{b.emoji}</AppText>
            </View>
            <View style={styles.flex}>
              <AppText variant="caption" tone="muted">
                {w.partOfBasket}
              </AppText>
              <AppText variant="bodyStrong">{b.title}</AppText>
              <AppText variant="caption" tone="muted">
                {w.basketLine(b.lines.length, rupees(b.total))}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
          </View>
        </Card>
      ))}

      {/* Delivery */}
      <Card style={styles.mt16}>
        <View style={styles.infoRow}>
          <Ionicons name="bicycle" size={20} color={colors.primary} />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{w.deliveryTitle}</AppText>
            <AppText variant="caption" tone="muted">
              {w.deliveryBody}
            </AppText>
          </View>
        </View>
        <View style={styles.tiers}>
          {DELIVERY_TIERS.map((tier) => (
            <View key={tier.label} style={styles.tier}>
              <AppText variant="caption" tone="muted">
                {tier.kind === 'under'
                  ? t.shop.tierUnder(tier.amount)
                  : tier.kind === 'above'
                    ? t.shop.tierAbove(tier.amount)
                    : tier.label}
              </AppText>
              <AppText variant="bodyStrong" tone={tier.fee === 'Free' ? 'success' : 'default'}>
                {tier.fee === 'Free' ? t.shop.free : tier.fee}
              </AppText>
            </View>
          ))}
        </View>
        {product.category === 'Nursery & Plants' ? (
          <View style={[styles.infoRow, styles.infoDivider]}>
            <Ionicons name="leaf" size={20} color={colors.success} />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{w.gardenTitle}</AppText>
              <AppText variant="caption" tone="muted">
                {w.gardenBody}
              </AppText>
            </View>
            <Button
              label={w.add}
              size="sm"
              variant="secondary"
              onPress={() =>
                router.push({ pathname: '/garden', params: { addProductId: product.id } })
              }
            />
          </View>
        ) : null}
      </Card>

      {/* More from the aisle */}
      {moreFromAisle.length > 0 ? (
        <>
          <RailHeader title={w.moreFrom(aisleLabel)} caption={w.sameAisle} />
          <Rail>
            {moreFromAisle.map((p) => (
              <ProductCard
                key={p.id}
                width={156}
                product={p}
                quantity={cart[p.id] || 0}
                favourite={favourites.includes(p.id)}
                onOpen={() => router.push({ pathname: '/product', params: { id: p.id } })}
                onAdd={() => railAdd(p)}
                onRemove={() => railRemove(p)}
                onToggleFavourite={() => onToggleFavourite(p)}
              />
            ))}
          </Rail>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  hero: {
    height: 240,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  halo: { position: 'absolute', width: 168, height: 168, borderRadius: 84, opacity: 0.55 },
  heroEmoji: { fontSize: 104, lineHeight: 120 },
  heroAisle: {
    position: 'absolute',
    left: space.md,
    bottom: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.85)',
  },
  aisleEmoji: { fontSize: 13, lineHeight: 17 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.lg },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, marginTop: space.xs },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  infoDivider: {
    marginTop: space.md,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  basketIcon: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  basketEmoji: { fontSize: 24, lineHeight: 30 },
  tiers: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  tier: {
    flex: 1,
    padding: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    gap: 2,
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.gutter,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
