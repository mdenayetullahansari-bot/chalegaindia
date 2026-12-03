import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Product } from '@/data/products';
import { refreshCatalog, useCatalog } from '@/lib/catalog';
import { FEATURES } from '@/lib/features';
import {
  addToCart as addCartItem,
  getCart,
  removeFromCart,
  removeProductFromCart,
} from '@/lib/cart';
import { getFavourites, getRecentlyViewed, toggleFavourite } from '@/lib/shopPrefs';
import {
  AisleTile,
  BasketCard,
  CartBar,
  ProductCard,
  Rail,
  RailHeader,
} from '@/components/shop/ShopParts';
import {
  AISLE_META,
  AISLES,
  Aisle,
  BROWSE_AISLES,
  DELIVERY_TIERS,
  FREE_DELIVERY_THRESHOLD,
  ResolvedBasket,
  SORT_LABEL,
  SortKey,
  findProduct,
  freeDeliveryFillers,
  getFreshToday,
  getReadyBaskets,
  inAisle,
  relatedTo,
  rupees,
  sortProducts,
} from '@/components/shop/shopData';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ListRow,
  LoadingState,
  PageTitle,
  ProgressBar,
  QuantityStepper,
  Screen,
  ScreenHeader,
  TextField,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

const RAIL_CARD = 156;

/* ------------------------------------------------------------------ */
/* Screen                                                             */
/* ------------------------------------------------------------------ */

export default function ShopScreen() {
  const router = useRouter();
  // Current catalogue (built-in list, or live prices when FEATURES.remoteCatalog is on).
  const products = useCatalog();

  const [selectedCategory, setSelectedCategory] = useState<Aisle>('All');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [showCart, setShowCart] = useState(false);
  const [cartLoading, setCartLoading] = useState(true);

  // New: browsing helpers (device-only, no server data).
  const [sort, setSort] = useState<SortKey>('featured');
  const [favourites, setFavourites] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [addingBasket, setAddingBasket] = useState('');
  const [flash, setFlash] = useState('');
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showFlash = useCallback((message: string) => {
    setFlash(message);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(''), 2600);
  }, []);

  useEffect(
    () => () => {
      if (flashTimer.current) clearTimeout(flashTimer.current);
    },
    [],
  );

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

  const loadPrefs = useCallback(async () => {
    const [fav, rec] = await Promise.all([getFavourites(), getRecentlyViewed()]);
    setFavourites(fav);
    setRecent(rec);
  }, []);

  useEffect(() => {
    loadCart();
  }, [loadCart]);

  useFocusEffect(
    useCallback(() => {
      loadCart();
      loadPrefs();
      refreshCatalog();
    }, [loadCart, loadPrefs]),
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
  }, [products, selectedCategory, search]);

  const freshToday = useMemo(() => getFreshToday(), [products]);
  const readyBaskets = useMemo(() => getReadyBaskets(), [products]);

  const sortedProducts = useMemo(() => sortProducts(filteredProducts, sort), [filteredProducts, sort]);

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
  /* New actions: baskets and favourites                              */
  /* ---------------------------------------------------------------- */

  /** Adds every line of a ready basket through the same cart helper. */
  const addBasket = async (basket: ResolvedBasket) => {
    if (addingBasket) return;
    setAddingBasket(basket.id);
    try {
      let nextCart = cart;
      for (const line of basket.lines) {
        nextCart = await addCartItem(line.product.id, line.qty);
      }
      setCart(nextCart);
      showFlash(`${basket.title} added · ${rupees(basket.total)}`);
    } catch (error) {
      console.log('Failed to add basket:', error);
      // Some lines may already be saved; reload so the cart is accurate.
      await loadCart();
      showFlash('Could not add the whole basket. Please check your cart.');
    } finally {
      setAddingBasket('');
    }
  };

  const onToggleFavourite = async (product: Product) => {
    const next = await toggleFavourite(product.id);
    setFavourites(next);
    showFlash(next.includes(product.id) ? `Saved ${product.name}` : `Removed ${product.name}`);
  };

  const cardProps = (product: Product) => ({
    product,
    quantity: cart[product.id] || 0,
    favourite: favourites.includes(product.id),
    onOpen: () => openProduct(product.id),
    onAdd: () => addToCart(product),
    onRemove: () => removeOne(product.id),
    onToggleFavourite: () => onToggleFavourite(product),
  });

  const basketInCart = (b: ResolvedBasket) => b.lines.every((l) => (cart[l.product.id] || 0) >= l.qty);

  const favouriteProducts = favourites.map(findProduct).filter((p): p is Product => !!p && p.available);
  const recentProducts = recent.map(findProduct).filter((p): p is Product => !!p && p.available);

  const flashBanner = flash ? (
    <View style={styles.flash} accessibilityLiveRegion="polite" aria-live="polite">
      <Ionicons name="checkmark-circle" size={18} color={palette.limeBright} />
      <AppText variant="caption" tone="onDark" style={[styles.bold, styles.flex]} numberOfLines={2}>
        {flash}
      </AppText>
    </View>
  ) : null;

  /* ---------------------------------------------------------------- */
  /* Cart view                                                        */
  /* ---------------------------------------------------------------- */

  if (showCart) {
    const fillers = freeDeliveryFillers(cart, freeDeliveryLeft);
    const related = relatedTo(Object.keys(cart));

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
            <View>
              {flashBanner}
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
              message="Add fresh fruit, vegetables or a ready basket to get started."
              actionLabel="Start shopping"
              onAction={() => setShowCart(false)}
            />
          </Card>
        ) : (
          <>
            {/* Free-delivery meter */}
            <Card variant={freeDeliveryLeft === 0 ? 'default' : 'hero'}>
              <View style={styles.rowGap}>
                <Ionicons
                  name={freeDeliveryLeft === 0 ? 'checkmark-circle' : 'bicycle'}
                  size={22}
                  color={freeDeliveryLeft === 0 ? colors.success : palette.tealBright}
                />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" tone={freeDeliveryLeft === 0 ? 'default' : 'onDark'}>
                    {freeDeliveryLeft === 0
                      ? 'Free delivery unlocked'
                      : `Add ${rupees(freeDeliveryLeft)} more for free delivery`}
                  </AppText>
                  <AppText variant="caption" tone={freeDeliveryLeft === 0 ? 'muted' : 'onDarkMuted'}>
                    {freeDeliveryLeft === 0
                      ? 'You’re saving the delivery fee on this order.'
                      : `Delivery is ${rupees(deliveryFee)} right now.`}
                  </AppText>
                </View>
              </View>
              <View style={styles.mt12}>
                <ProgressBar
                  value={cartSubtotal / FREE_DELIVERY_THRESHOLD}
                  color={freeDeliveryLeft === 0 ? colors.success : palette.tealBright}
                  track={freeDeliveryLeft === 0 ? undefined : palette.midnight3}
                  accessibilityLabel="Progress to free delivery"
                />
              </View>
            </Card>

            {/* Items */}
            <Card padded={false} style={styles.mt12}>
              {cartProducts.map((product, index) => {
                const quantity = cart[product.id] || 0;

                return (
                  <View
                    key={product.id}
                    style={[styles.cartRow, index > 0 && styles.divider]}
                  >
                    <Pressable
                      onPress={() => openProduct(product.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`View ${product.name}`}
                      style={[styles.thumbSm, { backgroundColor: colors.successSoft }]}
                    >
                      <AppText style={styles.emojiSm}>{product.emoji}</AppText>
                    </Pressable>
                    <View style={styles.flex}>
                      <AppText variant="bodyStrong" numberOfLines={1}>
                        {product.name}
                      </AppText>
                      <AppText variant="caption" tone="muted">
                        {rupees(product.price)} / {product.unit}
                      </AppText>
                      {/* At quantity 1 the stepper's trash button removes the item,
                          so a second "Remove" control is only shown for larger quantities. */}
                      {quantity > 1 ? (
                        <Pressable
                          onPress={() => removeProduct(product.id)}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove all ${product.name}`}
                          hitSlop={8}
                          style={styles.removeLink}
                        >
                          <AppText variant="caption" tone="danger" style={styles.bold}>
                            Remove all
                          </AppText>
                        </Pressable>
                      ) : null}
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

            {/* Close the gap */}
            {freeDeliveryLeft > 0 && fillers.length > 0 ? (
              <>
                <RailHeader
                  title="Unlock free delivery"
                  caption={`Each of these covers the ${rupees(freeDeliveryLeft)} gap on its own`}
                />
                <Rail>
                  {fillers.map((p) => (
                    <ProductCard key={p.id} width={RAIL_CARD} {...cardProps(p)} />
                  ))}
                </Rail>
              </>
            ) : null}

            {/* Goes well with */}
            {related.length > 0 ? (
              <>
                <RailHeader title="Goes well with your cart" caption="More from the same aisles" />
                <Rail>
                  {related.map((p) => (
                    <ProductCard key={p.id} width={RAIL_CARD} {...cardProps(p)} />
                  ))}
                </Rail>
              </>
            ) : null}

            {/* Summary */}
            <Card style={styles.mt24}>
              <SummaryRow label="Items" value={rupees(cartSubtotal)} />
              <SummaryRow
                label="Delivery"
                value={deliveryFee === 0 ? 'Free' : rupees(deliveryFee)}
                highlight={deliveryFee === 0}
              />
              <View style={styles.summaryDivider} />
              <SummaryRow label="Total" value={rupees(cartTotal)} strong />
              <View style={styles.tiers}>
                {DELIVERY_TIERS.map((tier) => (
                  <View key={tier.label} style={styles.tierRow}>
                    <AppText variant="caption" tone="subtle" style={styles.flex}>
                      {tier.label}
                    </AppText>
                    <AppText variant="caption" tone="subtle" style={styles.bold}>
                      {tier.fee}
                    </AppText>
                  </View>
                ))}
              </View>
              <AppText variant="caption" tone="subtle" style={styles.mt8}>
                Chalega 24-hour delivery.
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

  const browsing = selectedCategory === 'All' && !search;

  return (
    <Screen
      footer={
        <View>
          {flashBanner}
          {cartItemCount > 0 ? (
            <CartBar
              count={cartItemCount}
              total={cartTotal}
              subtotal={cartSubtotal}
              deliveryFee={deliveryFee}
              onPress={() => setShowCart(true)}
            />
          ) : null}
        </View>
      }
    >
      <PageTitle
        eyebrow="Chalega Kolkata"
        title="Bazaar"
        subtitle="Fresh for your family, grown and delivered in Kolkata."
        right={
          <Pressable
            onPress={() => setShowCart(true)}
            accessibilityRole="button"
            accessibilityLabel={`Cart, ${cartItemCount} items`}
            style={({ pressed }) => [styles.cartButton, pressed && styles.pressed]}
          >
            <Ionicons name="bag-handle-outline" size={22} color={colors.text} />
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
        placeholder="Mango, paneer, tulsi plant…"
        returnKeyType="search"
        autoCorrect={false}
        clearButtonMode="while-editing"
      />

      {/* Aisle chips: always visible so shoppers can jump between aisles */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        style={styles.chipScroller}
      >
        {AISLES.map((category) => {
          const selected = selectedCategory === category;
          return (
            <Pressable
              key={category}
              onPress={() => setSelectedCategory(category)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              aria-selected={selected}
              style={({ pressed }) => [
                styles.chip,
                selected && styles.chipSelected,
                pressed && styles.pressed,
              ]}
            >
              <AppText style={styles.chipEmoji}>{AISLE_META[category].emoji}</AppText>
              <AppText
                variant="caption"
                style={[styles.bold, { color: selected ? palette.white : colors.text }]}
              >
                {AISLE_META[category].label}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>

      {browsing ? (
        <>
          {/* Hero: today's fresh picks */}
          {freshToday.length > 0 ? (
            <View style={styles.hero}>
              <View style={styles.heroHead}>
                <View style={styles.flex}>
                  <AppText variant="overline" tone="onDarkAccent">
                    Fresh today
                  </AppText>
                  <AppText variant="title" tone="onDark">
                    Today at the bazaar
                  </AppText>
                  <AppText variant="caption" tone="onDarkMuted">
                    {freshToday.length} picks chosen from today’s market
                  </AppText>
                </View>
                <Pressable
                  onPress={() => setSelectedCategory("Today's Fresh Market")}
                  accessibilityRole="button"
                  hitSlop={8}
                  style={styles.heroLink}
                >
                  <AppText variant="caption" tone="onDarkAccent" style={styles.bold}>
                    See all
                  </AppText>
                  <Ionicons name="chevron-forward" size={14} color={palette.tealBright} />
                </Pressable>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.heroRail}
              >
                {freshToday.map((p) => {
                  const q = cart[p.id] || 0;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => openProduct(p.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`${p.name}, ${rupees(p.price)} per ${p.unit}`}
                      style={({ pressed }) => [styles.heroItem, pressed && styles.pressed]}
                    >
                      <View style={styles.heroEmojiWrap}>
                        <AppText style={styles.heroEmoji}>{p.emoji}</AppText>
                        {q > 0 ? (
                          <View style={styles.heroQty}>
                            <AppText variant="caption" tone="onDark" style={styles.badgeText}>
                              {q}
                            </AppText>
                          </View>
                        ) : null}
                      </View>
                      <AppText variant="caption" tone="onDark" numberOfLines={1} style={styles.bold}>
                        {p.name}
                      </AppText>
                      <AppText variant="caption" tone="onDarkMuted">
                        {rupees(p.price)}/{p.unit}
                      </AppText>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* Pay It Forward: gift essentials to neighbours in need */}
          {FEATURES.payItForward ? (
            <Card
              onPress={() => router.push('/pay-it-forward')}
              accessibilityLabel="Pay It Forward. Gift a basket to a neighbour in need"
              style={styles.pifCard}
            >
              <View style={styles.pifRow}>
                <AppText style={styles.pifEmoji}>🤝</AppText>
                <View style={styles.flex}>
                  <AppText variant="subheading">Pay It Forward</AppText>
                  <AppText variant="caption" tone="muted">
                    Gift a basket to a verified neighbour in need, and see where every rupee goes.
                  </AppText>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </View>
            </Card>
          ) : null}

          {/* Ready baskets */}
          {readyBaskets.length > 0 ? (
            <>
              <RailHeader
                title="Ready baskets"
                caption="One tap fills your cart. Change quantities any time."
              />
              <Rail>
                {readyBaskets.map((b) => (
                  <BasketCard
                    key={b.id}
                    basket={b}
                    inCart={basketInCart(b)}
                    adding={addingBasket === b.id}
                    onAdd={() => addBasket(b)}
                    onGarden={
                      b.gardenProductId
                        ? () => router.push({ pathname: '/garden', params: { addProductId: b.gardenProductId! } })
                        : undefined
                    }
                  />
                ))}
              </Rail>
            </>
          ) : null}

          {/* Aisles */}
          <RailHeader title="Shop by aisle" />
          <View style={styles.aisleGrid}>
            {BROWSE_AISLES.map((a) => (
              <AisleTile key={a} aisle={a} count={inAisle(a).length} onPress={() => setSelectedCategory(a)} />
            ))}
          </View>

          {/* Personal rails */}
          {favouriteProducts.length > 0 ? (
            <>
              <RailHeader title="Your favourites" caption="Saved on this device" />
              <Rail>
                {favouriteProducts.map((p) => (
                  <ProductCard key={p.id} width={RAIL_CARD} {...cardProps(p)} />
                ))}
              </Rail>
            </>
          ) : null}

          {recentProducts.length > 0 ? (
            <>
              <RailHeader title="Recently viewed" />
              <Rail>
                {recentProducts.map((p) => (
                  <ProductCard key={p.id} width={RAIL_CARD} {...cardProps(p)} />
                ))}
              </Rail>
            </>
          ) : null}

          {/* Neighbourhood */}
          <RailHeader title="From your neighbourhood" caption="Made and grown by Kolkata residents" />
          <Card padded={false}>
            <ListRow
              icon="basket"
              tone="success"
              title="Community Market"
              subtitle="Produce grown by Kolkata residents"
              onPress={() => router.push('/community-market')}
            />
            <ListRow
              divider
              icon="restaurant"
              tone="points"
              title="Home Kitchens"
              subtitle="Home-cooked food from local kitchens"
              onPress={() => router.push('/home-kitchens')}
            />
            <ListRow
              divider
              icon="leaf"
              tone="primary"
              title="My Garden"
              subtitle="Grow your own with GardenVerse"
              onPress={() => router.push('/garden')}
            />
          </Card>
        </>
      ) : null}

      {selectedCategory === "Today's Fresh Market" && !search ? (
        <Note icon="star" text="A changing selection based on what is fresh and available today." />
      ) : null}

      {selectedCategory === 'Seasonal' && !search ? (
        <Note icon="leaf" text="Seasonal availability changes with local market supply." />
      ) : null}

      {(selectedCategory === 'Nursery & Plants' || selectedCategory === 'Gardening') && !search
        ? readyBaskets
            .filter((b) => b.id === 'tomato-kit' || b.id === 'balcony')
            .map((b) => (
              <Card key={b.id} style={styles.mt12}>
                <View style={styles.rowGap}>
                  <AppText style={styles.kitEmoji}>{b.emoji}</AppText>
                  <View style={styles.flex}>
                    <AppText variant="overline" tone="success">
                      Ready basket
                    </AppText>
                    <AppText variant="subheading">{b.title}</AppText>
                    <AppText variant="caption" tone="muted">
                      {b.lines.length} items · {rupees(b.total)}
                    </AppText>
                  </View>
                  <Button
                    label={basketInCart(b) ? 'Again' : 'Add'}
                    icon="basket"
                    size="sm"
                    loading={addingBasket === b.id}
                    onPress={() => addBasket(b)}
                  />
                </View>
              </Card>
            ))
        : null}

      {/* Product grid */}
      <View style={styles.listHeader}>
        <View style={styles.flex}>
          <AppText variant="heading" accessibilityRole="header">
            {search
              ? 'Results'
              : selectedCategory === 'All'
                ? 'Everything in the bazaar'
                : AISLE_META[selectedCategory].label}
          </AppText>
          <AppText variant="caption" tone="muted">
            {sortedProducts.length} available
          </AppText>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        style={[styles.chipScroller, styles.sortScroller]}
      >
        {(Object.keys(SORT_LABEL) as SortKey[]).map((key) => {
          const selected = sort === key;
          return (
            <Pressable
              key={key}
              onPress={() => setSort(key)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              aria-checked={selected}
              style={({ pressed }) => [styles.sortChip, selected && styles.sortChipSelected, pressed && styles.pressed]}
            >
              {selected ? <Ionicons name="checkmark" size={14} color={colors.primary} /> : null}
              <AppText variant="caption" tone={selected ? 'primary' : 'muted'} style={styles.bold}>
                {SORT_LABEL[key]}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>

      {sortedProducts.length === 0 ? (
        <Card>
          <EmptyState
            icon="search"
            title="Nothing matches"
            message={
              search
                ? `We couldn’t find “${search.trim()}”. Try another word or aisle.`
                : 'Nothing is available in this aisle right now.'
            }
            actionLabel="Show everything"
            onAction={() => {
              setSearch('');
              setSelectedCategory('All');
            }}
          />
        </Card>
      ) : (
        <View style={styles.grid}>
          {chunk(sortedProducts, 2).map((row) => (
            <View key={row[0].id} style={styles.gridRow}>
              {row.map((p) => (
                <ProductCard key={p.id} {...cardProps(p)} />
              ))}
              {row.length === 1 ? <View style={styles.flex} /> : null}
            </View>
          ))}
        </View>
      )}
    </Screen>
  );
}

/* ------------------------------------------------------------------ */
/* Small local pieces                                                 */
/* ------------------------------------------------------------------ */

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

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
  pifCard: { marginTop: space.xxl },
  pifRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pifEmoji: { fontSize: 28 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.75 },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt24: { marginTop: space.xxl },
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
  sortScroller: { marginTop: 0, marginBottom: space.md },
  chips: { paddingHorizontal: space.gutter, gap: space.sm },
  chip: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: { backgroundColor: colors.hero, borderColor: colors.hero },
  chipEmoji: { fontSize: 15, lineHeight: 19 },
  sortChip: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  sortChipSelected: { backgroundColor: colors.primarySoft },

  hero: {
    marginTop: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.hero,
    overflow: 'hidden',
  },
  heroHead: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: space.lg, gap: space.md },
  heroLink: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingTop: 2 },
  heroRail: { paddingHorizontal: space.lg, gap: space.md, paddingTop: space.lg },
  heroItem: { width: 84, alignItems: 'center', gap: 2 },
  heroEmojiWrap: {
    width: 72,
    height: 72,
    borderRadius: radius.pill,
    backgroundColor: palette.midnight3,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xs,
  },
  heroEmoji: { fontSize: 36, lineHeight: 44 },
  heroQty: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },

  aisleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  kitEmoji: { fontSize: 32, lineHeight: 40 },

  listHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: space.xxl,
    marginBottom: space.md,
  },
  grid: { gap: space.md },
  gridRow: { flexDirection: 'row', gap: space.md },

  flash: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.md,
    marginBottom: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: palette.midnight2,
  },

  cartRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  thumbSm: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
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
  tiers: {
    marginTop: space.md,
    padding: space.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    gap: 2,
  },
  tierRow: { flexDirection: 'row', alignItems: 'center' },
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
