import React, { useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { products, Product } from '@/data/products';
import { addToCart } from '@/lib/cart';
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
} from '@/ui';

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export default function ProductScreen() {
  const router = useRouter();

  const { id } = useLocalSearchParams<{ id?: string }>();

  const product = useMemo<Product | undefined>(
    () => products.find((item) => item.id === id),
    [id],
  );

  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);

  if (!product) {
    return (
      <Screen edges={['top', 'bottom']} header={<ScreenHeader title="Product" fallbackHref="/shop" />}>
        <Card>
          <EmptyState
            icon="search"
            title="Product not found"
            message="This product is no longer available."
            actionLabel="Back to Shop"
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
      Alert.alert('Could not add to cart', 'Please try again.');
    } finally {
      setAdding(false);
    }
  };

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title={product.name} subtitle={product.category} fallbackHref="/shop" />}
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
            label={product.available ? `Add · ${rupees(total)}` : 'Unavailable'}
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
      <View style={styles.hero}>
        <AppText style={styles.heroEmoji} accessibilityElementsHidden importantForAccessibility="no">
          {product.emoji}
        </AppText>
      </View>

      <View style={styles.pills}>
        <StatusPill
          label={product.available ? 'Available' : 'Currently unavailable'}
          tone={product.available ? 'success' : 'neutral'}
          icon={product.available ? 'checkmark' : 'close'}
        />
        {product.seasonal ? <StatusPill label="Seasonal" tone="success" icon="leaf" /> : null}
        {product.featuredToday ? <StatusPill label="Today’s pick" tone="streak" icon="star" /> : null}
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

      <Card style={styles.mt24}>
        <View style={styles.infoRow}>
          <Ionicons name="bicycle" size={20} color={colors.primary} />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">Chalega 24-hour delivery</AppText>
            <AppText variant="caption" tone="muted">
              Free on orders of ₹499 or more.
            </AppText>
          </View>
        </View>
        {product.category === 'Nursery & Plants' ? (
          <View style={[styles.infoRow, styles.infoDivider]}>
            <Ionicons name="leaf" size={20} color={colors.success} />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">Track it in My Garden</AppText>
              <AppText variant="caption" tone="muted">
                Add this plant to GardenVerse and log its care.
              </AppText>
            </View>
            <Button
              label="Add"
              size="sm"
              variant="secondary"
              onPress={() =>
                router.push({ pathname: '/garden', params: { addProductId: product.id } })
              }
            />
          </View>
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  mt12: { marginTop: space.md },
  mt24: { marginTop: space.xxl },
  hero: {
    height: 220,
    borderRadius: radius.xl,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroEmoji: { fontSize: 96, lineHeight: 112 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.lg },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, marginTop: space.xs },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  infoDivider: {
    marginTop: space.md,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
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
