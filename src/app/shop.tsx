import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { products, Product, ProductCategory } from '@/data/products';
import {
  addToCart as addCartItem,
  getCart,
  removeFromCart,
  removeProductFromCart,
} from '@/lib/cart';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  IconBadge,
  ListRow,
  LoadingState,
  PageTitle,
  ProgressBar,
  QuantityStepper,
  Screen,
  ScreenHeader,
  StatusPill,
  TextField,
  colors,
  elevation,
  palette,
  radius,
  space,
} from '@/ui';

/* ------------------------------------------------------------------ */
/* Catalogue config                                                   */
/* ------------------------------------------------------------------ */

const CATEGORIES: ('All' | ProductCategory)[] = [
  'All',
  "Today's Fresh Market",
  'Vegetables',
  'Fruits',
  'Breakfast & Dairy',
  'Seasonal',
  'Wellness & Fitness',
  'Nursery & Plants',
  'Gardening',
];

const CATEGORY_LABEL: Record<'All' | ProductCategory, string> = {
  All: 'All',
  "Today's Fresh Market": 'Today’s picks',
  Vegetables: 'Vegetables',
  Fruits: 'Fruits',
  'Breakfast & Dairy': 'Breakfast & dairy',
  Seasonal: 'Seasonal',
  'Wellness & Fitness': 'Wellness',
  'Nursery & Plants': 'Plants',
  Gardening: 'Gardening',
};

/** Starter kit shown with plant categories; prices come from the catalogue. */
const TOMATO_KIT_IDS = ['nursery-tomato', 'garden-grow-bag', 'garden-cocopeat', 'garden-vermicompost'];

const FREE_DELIVERY_THRESHOLD = 499;

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/* ------------------------------------------------------------------ */
/* Screen                                                             */
/* ------------------------------------------------------------------ */

export default function ShopScreen() {
  const router = useRouter();

  const [selectedCategory, setSelectedCategory] = useState<'All' | ProductCategory>('All');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [showCart, setShowCart] = useState(false);
  const [cartLoading, setCartLoading] = useState(true);

  const loadCart = useCallback(async () => {
    try {
      const savedCart = await getCart();
      setCart(savedCart);
    } catch (error) {
      console.log('Failed to load Shop cart:', error);
      setCart({});
    } finally {
      setCartLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCart();
  }, [loadCart]);

  useFocusEffect(
    useCallback(() => {
      loadCart();
    }, [loadCart]),
  );

  const filteredProducts = useMemo(() => {
    const searchText = search.trim().toLowerCase();

    return products.filter((product) => {
      const categoryMatch = selectedCategory === 'All' || product.category === selectedCategory;

      const searchMatch =
        !searchText ||
        product.name.toLowerCase().includes(searchText) ||
        product.category.toLowerCase().includes(searchText) ||
        product.description.toLowerCase().includes(searchText);

      return categoryMatch && searchMatch && product.available;
    });
  }, [selectedCategory, search]);

  const tomatoKit = useMemo(
    () =>
      TOMATO_KIT_IDS.map((id) => products.find((p) => p.id === id)).filter(
        (p): p is Product => !!p && p.available,
      ),
    [],
  );

  const cartProducts = products.filter((product) => (cart[product.id] || 0) > 0);

  const cartItemCount = Object.values(cart).reduce((sum, quantity) => sum + quantity, 0);

  const cartSubtotal = cartProducts.reduce(
    (total, product) => total + product.price * (cart[product.id] || 0),
    0,
  );

  const deliveryFee =
    cartSubtotal >= 499 ? 0 : cartSubtotal >= 299 ? 29 : cartSubtotal > 0 ? 49 : 0;

  const cartTotal = cartSubtotal + deliveryFee;

  /* ---------------------------------------------------------------- */
  /* Cart actions (unchanged)                                         */
  /* ---------------------------------------------------------------- */

  const addToCart = async (product: Product) => {
    try {
      const nextCart = await addCartItem(product.id, 1);
      setCart(nextCart);
    } catch (error) {
      console.log('Failed to add product to cart:', error);
      Alert.alert('Could not add to cart', 'Please try again.');
    }
  };

  const removeOne = async (productId: string) => {
    try {
      const nextCart = await removeFromCart(productId, 1);
      setCart(nextCart);
    } catch (error) {
      console.log('Failed to remove item from cart:', error);
      Alert.alert('Could not update cart', 'Please try again.');
    }
  };

  const removeProduct = async (productId: string) => {
    try {
      const nextCart = await removeProductFromCart(productId);
      setCart(nextCart);
    } catch (error) {
      console.log('Failed to remove product from cart:', error);
      Alert.alert('Could not update cart', 'Please try again.');
    }
  };

  const goToCheckout = () => {
    if (cartItemCount === 0) {
      Alert.alert('Your cart is empty', 'Add something fresh before checkout.');
      return;
    }

    router.push({
      pathname: '/checkout',
      params: {
        total: cartTotal.toString(),
        subtotal: cartSubtotal.toString(),
        deliveryFee: deliveryFee.toString(),
        items: cartItemCount.toString(),
        cart: JSON.stringify(cart),
      },
    });
  };

  const openProduct = (id: string) => router.push({ pathname: '/product', params: { id } });

  const freeDeliveryLeft = Math.max(FREE_DELIVERY_THRESHOLD - cartSubtotal, 0);

  /* ---------------------------------------------------------------- */
  /* Cart view                                                        */
  /* ---------------------------------------------------------------- */

  if (showCart) {
    return (
      <Screen
        edges={['top', 'bottom']}
        header={
          <ScreenHeader
            title="Your cart"
            subtitle={
              cartItemCount > 0
                ? `${cartItemCount} item${cartItemCount === 1 ? '' : 's'}`
                : undefined
            }
            onBack={() => setShowCart(false)}
          />
        }
        footer={
          cartProducts.length > 0 ? (
            <View style={styles.footerBar}>
              <View style={styles.flex}>
                <AppText variant="caption" tone="muted">
                  Total
                </AppText>
                <AppText variant="heading" style={styles.tabular}>
                  {rupees(cartTotal)}
                </AppText>
              </View>
              <Button label="Checkout" icon="arrow-forward" iconPosition="right" onPress={goToCheckout} />
            </View>
          ) : null
        }
      >
        {cartLoading ? (
          <LoadingState label="Loading your cart…" />
        ) : cartProducts.length === 0 ? (
          <Card>
            <EmptyState
              icon="cart-outline"
              title="Your cart is empty"
              message="Add fresh fruit, vegetables or breakfast essentials."
              actionLabel="Start shopping"
              onAction={() => setShowCart(false)}
            />
          </Card>
        ) : (
          <>
            <Card padded={false}>
              {cartProducts.map((product, index) => {
                const quantity = cart[product.id] || 0;

                return (
                  <View
                    key={product.id}
                    style={[styles.cartRow, index > 0 && styles.divider]}
                  >
                    <View style={styles.thumbSm}>
                      <AppText style={styles.emojiSm}>{product.emoji}</AppText>
                    </View>
                    <View style={styles.flex}>
                      <AppText variant="bodyStrong" numberOfLines={1}>
                        {product.name}
                      </AppText>
                      <AppText variant="caption" tone="muted">
                        {rupees(product.price)} / {product.unit}
                      </AppText>
                      <Pressable
                        onPress={() => removeProduct(product.id)}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${product.name}`}
                        hitSlop={8}
                        style={styles.removeLink}
                      >
                        <AppText variant="caption" tone="danger" style={styles.bold}>
                          Remove
                        </AppText>
                      </Pressable>
                    </View>
                    <View style={styles.cartRight}>
                      <AppText variant="bodyStrong" style={styles.tabular}>
                        {rupees(product.price * quantity)}
                      </AppText>
                      <QuantityStepper
                        size="sm"
                        value={quantity}
                        onDecrement={() => removeOne(product.id)}
                        onIncrement={() => addToCart(product)}
                        label={product.name}
                      />
                    </View>
                  </View>
                );
              })}
            </Card>

            <Card style={styles.mt12}>
              <View style={styles.rowGap}>
                <Ionicons
                  name={freeDeliveryLeft === 0 ? 'checkmark-circle' : 'bicycle'}
                  size={20}
                  color={freeDeliveryLeft === 0 ? colors.success : colors.primary}
                />
                <AppText variant="bodyStrong" style={styles.flex}>
                  {freeDeliveryLeft === 0
                    ? 'Free delivery unlocked'
                    : `Add ${rupees(freeDeliveryLeft)} more for free delivery`}
                </AppText>
              </View>
              <View style={styles.mt12}>
                <ProgressBar
                  value={cartSubtotal / FREE_DELIVERY_THRESHOLD}
                  color={freeDeliveryLeft === 0 ? colors.success : colors.primary}
                  accessibilityLabel="Progress to free delivery"
                />
              </View>
            </Card>

            <Card style={styles.mt12}>
              <SummaryRow label="Items" value={rupees(cartSubtotal)} />
              <SummaryRow
                label="Delivery"
                value={deliveryFee === 0 ? 'Free' : rupees(deliveryFee)}
                highlight={deliveryFee === 0}
              />
              <View style={styles.summaryDivider} />
              <SummaryRow label="Total" value={rupees(cartTotal)} strong />
              <AppText variant="caption" tone="subtle" style={styles.mt8}>
                Chalega 24-hour delivery. Orders of {rupees(FREE_DELIVERY_THRESHOLD)} or more ship free.
              </AppText>
            </Card>
          </>
        )}
      </Screen>
    );
  }

  /* ---------------------------------------------------------------- */
  /* Catalogue view                                                   */
  /* ---------------------------------------------------------------- */

  return (
    <Screen
      footer={
        cartItemCount > 0 ? (
          <Pressable
            onPress={() => setShowCart(true)}
            accessibilityRole="button"
            accessibilityLabel={`View cart: ${cartItemCount} items, ${rupees(cartTotal)}`}
            style={({ pressed }) => [styles.cartBar, pressed && styles.pressed]}
          >
            <View style={styles.cartBarCount}>
              <AppText variant="bodyStrong" tone="onDark">
                {cartItemCount}
              </AppText>
            </View>
            <View style={styles.flex}>
              <AppText variant="bodyStrong" tone="onDark" style={styles.tabular}>
                {rupees(cartTotal)}
              </AppText>
              <AppText variant="caption" tone="onDarkMuted">
                {deliveryFee === 0 ? 'Free delivery' : `Includes ${rupees(deliveryFee)} delivery`}
              </AppText>
            </View>
            <AppText variant="bodyStrong" tone="onDarkAccent">
              View cart
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={palette.tealBright} />
          </Pressable>
        ) : null
      }
    >
      <PageTitle
        eyebrow="Chalega Kolkata"
        title="Shop"
        subtitle="Fresh for your family. Good for the community."
        right={
          <Pressable
            onPress={() => setShowCart(true)}
            accessibilityRole="button"
            accessibilityLabel={`Cart, ${cartItemCount} items`}
            style={({ pressed }) => [styles.cartButton, pressed && styles.pressed]}
          >
            <Ionicons name="cart-outline" size={22} color={colors.text} />
            {cartItemCount > 0 ? (
              <View style={styles.cartBadge}>
                <AppText variant="caption" tone="onDark" style={styles.badgeText}>
                  {cartItemCount}
                </AppText>
              </View>
            ) : null}
          </Pressable>
        }
      />

      <TextField
        label="Search"
        icon="search"
        value={search}
        onChangeText={setSearch}
        placeholder="Fruit, vegetables, milk…"
        returnKeyType="search"
        autoCorrect={false}
        clearButtonMode="while-editing"
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        style={styles.chipScroller}
      >
        {CATEGORIES.map((category) => {
          const selected = selectedCategory === category;
          return (
            <Pressable
              key={category}
              onPress={() => setSelectedCategory(category)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.chip,
                selected && styles.chipSelected,
                pressed && styles.pressed,
              ]}
            >
              <AppText
                variant="caption"
                style={[styles.bold, { color: selected ? palette.white : colors.text }]}
              >
                {CATEGORY_LABEL[category]}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>

      {selectedCategory === 'All' && !search ? (
        <>
          <Card style={styles.deliveryCard}>
            <View style={styles.rowGap}>
              <IconBadge name="bicycle" tone="primary" />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">Chalega 24-hour delivery</AppText>
                <AppText variant="caption" tone="muted">
                  Free on orders of {rupees(FREE_DELIVERY_THRESHOLD)} or more
                </AppText>
              </View>
            </View>
          </Card>

          <Card padded={false} style={styles.mt12}>
            <ListRow
              icon="basket"
              tone="success"
              title="Community Market"
              subtitle="Produce grown by Kolkata residents"
              onPress={() => router.push('/community-market')}
            />
            <ListRow
              divider
              icon="leaf"
              tone="success"
              title="My Garden"
              subtitle="Grow your own with GardenVerse"
              onPress={() => router.push('/garden')}
            />
          </Card>
        </>
      ) : null}

      {selectedCategory === "Today's Fresh Market" ? (
        <Note icon="star" text="A changing selection based on what is fresh and available today." />
      ) : null}

      {selectedCategory === 'Seasonal' ? (
        <Note icon="leaf" text="Seasonal availability changes with local market supply." />
      ) : null}

      {(selectedCategory === 'Nursery & Plants' || selectedCategory === 'Gardening') &&
      tomatoKit.length > 0 ? (
        <Card style={styles.mt12}>
          <AppText variant="overline" tone="success">
            GardenVerse · Starter mission
          </AppText>
          <AppText variant="subheading" style={styles.mt4}>
            Grow your first tomato
          </AppText>
          <AppText variant="caption" tone="muted" style={styles.mt4}>
            A tomato plant, grow bag, cocopeat and vermicompost. Add it to My Garden and track its
            progress.
          </AppText>
          <View style={styles.kit}>
            {tomatoKit.map((p) => (
              <View key={p.id} style={styles.kitItem}>
                <AppText>{p.emoji}</AppText>
                <AppText variant="caption" numberOfLines={1} style={styles.flex}>
                  {p.name}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {rupees(p.price)}
                </AppText>
              </View>
            ))}
          </View>
          <Button
            label="Start in My Garden"
            variant="secondary"
            icon="leaf"
            fullWidth
            onPress={() =>
              router.push({ pathname: '/garden', params: { addProductId: 'nursery-tomato' } })
            }
          />
        </Card>
      ) : null}

      <View style={styles.listHeader}>
        <AppText variant="heading" accessibilityRole="header">
          {search
            ? 'Results'
            : selectedCategory === 'All'
              ? 'Fresh picks'
              : CATEGORY_LABEL[selectedCategory]}
        </AppText>
        <AppText variant="caption" tone="muted">
          {filteredProducts.length} available
        </AppText>
      </View>

      {filteredProducts.length === 0 ? (
        <Card>
          <EmptyState
            icon="search"
            title="Nothing matches"
            message={
              search
                ? `We couldn’t find “${search.trim()}”. Try another word or category.`
                : 'Nothing is available in this category right now.'
            }
            actionLabel="Show everything"
            onAction={() => {
              setSearch('');
              setSelectedCategory('All');
            }}
          />
        </Card>
      ) : (
        <Card padded={false}>
          {filteredProducts.map((product, index) => {
            const quantity = cart[product.id] || 0;

            return (
              <View key={product.id} style={[styles.productRow, index > 0 && styles.divider]}>
                <Pressable
                  onPress={() => openProduct(product.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${product.name}, ${rupees(product.price)} per ${product.unit}. View details`}
                  style={({ pressed }) => [styles.productMain, pressed && styles.pressed]}
                >
                  <View style={styles.thumb}>
                    <AppText style={styles.emoji}>{product.emoji}</AppText>
                  </View>
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {product.name}
                    </AppText>
                    <AppText variant="caption" tone="muted" numberOfLines={2}>
                      {product.description}
                    </AppText>
                    <View style={[styles.rowGap, styles.mt4]}>
                      <AppText variant="bodyStrong" style={styles.tabular}>
                        {rupees(product.price)}
                        <AppText variant="caption" tone="muted">
                          {' '}
                          / {product.unit}
                        </AppText>
                      </AppText>
                      {product.seasonal ? <StatusPill label="Seasonal" tone="success" /> : null}
                    </View>
                  </View>
                </Pressable>

                <View style={styles.productActions}>
                  {quantity === 0 ? (
                    <Button
                      label="Add"
                      icon="add"
                      size="sm"
                      onPress={() => addToCart(product)}
                    />
                  ) : (
                    <QuantityStepper
                      size="sm"
                      value={quantity}
                      onDecrement={() => removeOne(product.id)}
                      onIncrement={() => addToCart(product)}
                      label={product.name}
                    />
                  )}
                  {product.category === 'Nursery & Plants' ? (
                    <Pressable
                      onPress={() =>
                        router.push({ pathname: '/garden', params: { addProductId: product.id } })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`Add ${product.name} to My Garden`}
                      hitSlop={8}
                      style={styles.gardenLink}
                    >
                      <Ionicons name="leaf-outline" size={13} color={colors.success} />
                      <AppText variant="caption" tone="success" style={styles.bold}>
                        My Garden
                      </AppText>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

/* ------------------------------------------------------------------ */
/* Small local pieces                                                 */
/* ------------------------------------------------------------------ */

function SummaryRow({
  label,
  value,
  strong = false,
  highlight = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
  highlight?: boolean;
}) {
  return (
    <View style={styles.summaryRow}>
      <AppText variant={strong ? 'subheading' : 'body'} tone={strong ? 'default' : 'muted'}>
        {label}
      </AppText>
      <AppText
        variant={strong ? 'heading' : 'bodyStrong'}
        tone={highlight ? 'success' : 'default'}
        style={styles.tabular}
      >
        {value}
      </AppText>
    </View>
  );
}

function Note({ icon, text }: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string }) {
  return (
    <Card variant="muted" style={styles.mt12}>
      <View style={styles.rowGap}>
        <Ionicons name={icon} size={18} color={colors.textMuted} />
        <AppText variant="caption" tone="muted" style={styles.flex}>
          {text}
        </AppText>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.75 },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },

  cartButton: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: colors.points,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, lineHeight: 14, fontWeight: '800' },

  chipScroller: { marginHorizontal: -space.gutter, marginTop: -space.xs },
  chips: { paddingHorizontal: space.gutter, gap: space.sm },
  chip: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: space.md + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: { backgroundColor: colors.hero, borderColor: colors.hero },

  deliveryCard: { marginTop: space.lg },
  kit: {
    marginVertical: space.md,
    padding: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    gap: space.xs,
  },
  kitItem: { flexDirection: 'row', alignItems: 'center', gap: space.sm },

  listHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: space.xxl,
    marginBottom: space.md,
  },

  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingRight: space.md,
  },
  productMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
  },
  productActions: { alignItems: 'flex-end', gap: space.sm },
  gardenLink: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 32, lineHeight: 38 },

  cartBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginHorizontal: space.md,
    marginBottom: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.hero,
    ...elevation.raised,
  },
  cartBarCount: {
    minWidth: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: palette.midnight3,
    alignItems: 'center',
    justifyContent: 'center',
  },

  cartRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  thumbSm: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiSm: { fontSize: 24, lineHeight: 30 },
  removeLink: { alignSelf: 'flex-start', marginTop: 2 },
  cartRight: { alignItems: 'flex-end', gap: space.sm },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.xs,
  },
  summaryDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: space.sm,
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
