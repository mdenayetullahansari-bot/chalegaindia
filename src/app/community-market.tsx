import { supabase } from '@/lib/supabase';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  ListRow,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  TextField,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

type Listing = {
  id: string;
  title: string;
  emoji: string;
  category: string;
  unit: string;
  price: number;
  quantity_available: number;
  grower_display_name: string;
  locality: string | null;
  notes: string | null;
  fulfillment: string;
};

export default function CommunityMarketScreen() {
  const router = useRouter();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    const { data, error } = await supabase
      .from('chalega_grower_listings')
      .select(
        'id, title, emoji, category, unit, price, quantity_available, grower_display_name, locality, notes, fulfillment',
      )
      .eq('status', 'approved')
      .gt('quantity_available', 0)
      .order('created_at', { ascending: false });

    if (error) {
      console.log('Community market error:', error);
      setListings([]);
      setLoadError(true);
    } else {
      setListings((data ?? []) as Listing[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(listings.map((l) => l.category).filter(Boolean)))],
    [listings],
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return listings.filter(
      (l) =>
        (category === 'All' || l.category === category) &&
        (!q ||
          l.title.toLowerCase().includes(q) ||
          l.grower_display_name.toLowerCase().includes(q) ||
          (l.locality ?? '').toLowerCase().includes(q)),
    );
  }, [listings, search, category]);

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title="Community Market" subtitle="Grown by Kolkata residents" fallbackHref="/shop" />}
      refreshing={false}
      onRefresh={load}
    >
      <Card variant="hero" style={styles.hero}>
        <View style={styles.row}>
          <View style={styles.heroIcon}>
            <Ionicons name="leaf" size={22} color={palette.midnight} />
          </View>
          <View style={styles.flex}>
            <AppText variant="subheading" tone="onDark">
              Buy local. Help a neighbour grow.
            </AppText>
            <AppText variant="caption" tone="onDarkMuted" style={styles.mt4}>
              Every listing comes from a resident grower and is reviewed before it appears here.
              Chalega handles pickup and delivery.
            </AppText>
          </View>
        </View>
      </Card>

      {loading ? (
        <Card style={styles.mt16}>
          <LoadingState label="Finding community growers…" />
        </Card>
      ) : loadError ? (
        <Card style={styles.mt16}>
          <ErrorState
            title="We couldn’t load the market"
            message="Check your connection and try again."
            onRetry={load}
          />
        </Card>
      ) : listings.length === 0 ? (
        <Card style={styles.mt16}>
          <EmptyState
            icon="flower-outline"
            title="The community market is about to bloom"
            message="Resident growers are joining GardenVerse. Approved listings will appear here."
            actionLabel="Become a grower"
            onAction={() => router.push('/grower')}
          />
        </Card>
      ) : (
        <>
          <View style={styles.mt16}>
            <TextField
              label="Search"
              icon="search"
              value={search}
              onChangeText={setSearch}
              placeholder="Produce, grower or area"
              autoCorrect={false}
            />
          </View>

          {categories.length > 2 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chipScroller}
              contentContainerStyle={styles.chips}
            >
              {categories.map((c) => {
                const selected = c === category;
                return (
                  <Pressable
                    key={c}
                    onPress={() => setCategory(c)}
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
                      {c}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          <View style={styles.listHeader}>
            <AppText variant="heading" accessibilityRole="header">
              Fresh from the community
            </AppText>
            <AppText variant="caption" tone="muted">
              {visible.length} listing{visible.length === 1 ? '' : 's'}
            </AppText>
          </View>

          {visible.length === 0 ? (
            <Card>
              <EmptyState
                icon="search"
                title="Nothing matches"
                message="Try another word or category."
                actionLabel="Show everything"
                onAction={() => {
                  setSearch('');
                  setCategory('All');
                }}
              />
            </Card>
          ) : (
            <View style={styles.list}>
              {visible.map((listing) => (
                <Card key={listing.id}>
                  <View style={styles.listingTop}>
                    <View style={styles.art}>
                      <AppText style={styles.emoji}>{listing.emoji}</AppText>
                    </View>
                    <View style={styles.flex}>
                      <AppText variant="overline" tone="muted">
                        {listing.category}
                      </AppText>
                      <AppText variant="subheading">{listing.title}</AppText>
                      <AppText variant="bodyStrong" tone="primary" style={styles.tabular}>
                        ₹{Number(listing.price).toLocaleString('en-IN')}
                        <AppText variant="caption" tone="muted">
                          {' '}
                          / {listing.unit}
                        </AppText>
                      </AppText>
                    </View>
                  </View>

                  <View style={styles.grower}>
                    <Ionicons name="person-circle-outline" size={18} color={colors.success} />
                    <AppText variant="caption" tone="success" style={styles.bold}>
                      {listing.grower_display_name}
                      {listing.locality ? ` · ${listing.locality}` : ''}
                    </AppText>
                  </View>

                  {listing.notes ? (
                    <AppText variant="caption" tone="muted" style={styles.mt8}>
                      {listing.notes}
                    </AppText>
                  ) : null}

                  <View style={styles.footerRow}>
                    <StatusPill
                      label={`${listing.quantity_available} available`}
                      tone={listing.quantity_available <= 3 ? 'warning' : 'success'}
                    />
                    <Button
                      label="Order"
                      size="sm"
                      icon="arrow-forward"
                      iconPosition="right"
                      onPress={() =>
                        router.push({ pathname: '/community-checkout', params: { listingId: listing.id } })
                      }
                    />
                  </View>
                </Card>
              ))}
            </View>
          )}
        </>
      )}

      <SectionHeader title="More from your neighbourhood" />
      <Card padded={false}>
        <ListRow
          icon="storefront"
          tone="success"
          title="Become a community grower"
          subtitle="Have a balcony, terrace or garden? List what you grow."
          onPress={() => router.push('/grower')}
        />
        <ListRow
          divider
          icon="restaurant"
          tone="points"
          title="Home Kitchens"
          subtitle="Verified home-cooked food from residents"
          onPress={() => router.push('/home-kitchens')}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.75 },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt16: { marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  hero: { padding: space.lg, borderRadius: radius.xl },
  heroIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: palette.limeBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  listHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: space.xl,
    marginBottom: space.md,
  },
  list: { gap: space.md },
  listingTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  art: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 32, lineHeight: 38 },
  grower: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.md },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.md,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
