/**
 * One seller's shop: their approved products and the seller details a
 * marketplace must show (name, address, GSTIN, FSSAI, returns). Ordering is
 * not open yet, so "Notify me" leads to the coming-soon screen.
 */
import React, { useCallback, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';

import { useT } from '@/lib/i18n';
import { getShop, rupees, type ShopPage } from '@/services/marketplaceService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, EmptyState, ErrorState, LoadingState, Screen, ScreenHeader, StatusPill, colors, radius, space } from '@/ui';

export default function SellerShop() {
  const t = useT();
  const s = t.sell;
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [shop, setShop] = useState<ShopPage | null | undefined>(undefined);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    if (!id) {
      setShop(null);
      return;
    }
    try {
      setShop(await getShop(String(id)));
    } catch (e) {
      setError(errorMessage(e, s.errFailed));
    }
  }, [id, s.errFailed]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const notify = (price: number) => router.push({ pathname: '/shop-soon', params: { items: '1', total: String(price) } });

  return (
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title={shop?.name ?? s.shopsTitle} fallbackHref="/shops" />}>
      {error ? (
        <Card>
          <ErrorState message={error} onRetry={load} />
        </Card>
      ) : shop === undefined ? (
        <LoadingState />
      ) : shop === null ? (
        <Card>
          <EmptyState icon="storefront" title={s.shopNotFound} actionLabel={s.shopsTitle} onAction={() => router.replace('/shops')} />
        </Card>
      ) : (
        <>
          <Card variant="hero">
            <AppText style={styles.emoji}>{shop.emoji}</AppText>
            <AppText variant="title" tone="onDark">
              {shop.name}
            </AppText>
            <AppText tone="onDarkMuted">{[s.categories[shop.category], shop.area].filter(Boolean).join(' · ')}</AppText>
            {shop.about ? (
              <AppText tone="onDark" style={styles.mt}>
                {shop.about}
              </AppText>
            ) : null}
            <View style={styles.mt}>
              <StatusPill label={t.shopSoon.pill} tone="streak" />
            </View>
          </Card>

          {shop.items.map((p) => (
            <Card key={p.id}>
              {p.images.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos} style={styles.photoStrip}>
                  {p.images.map((uri, i) => (
                    <Image
                      key={uri}
                      source={{ uri }}
                      style={[styles.photo, p.images.length === 1 && styles.photoWide]}
                      resizeMode="cover"
                      accessibilityLabel={`${p.title} ${i + 1}`}
                    />
                  ))}
                </ScrollView>
              ) : null}
              <View style={styles.row}>
                {p.images.length ? null : <AppText style={styles.itemEmoji}>{p.emoji}</AppText>}
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{p.title}</AppText>
                  {p.description ? (
                    <AppText variant="caption" tone="muted">
                      {p.description}
                    </AppText>
                  ) : null}
                  <AppText variant="bodyStrong" style={styles.mt}>
                    {rupees(p.price)} / {p.unit}
                  </AppText>
                </View>
              </View>
              <View style={styles.mt}>
                <Button label={t.shopSoon.notify} variant="secondary" size="sm" icon="notifications" onPress={() => notify(p.price)} />
              </View>
            </Card>
          ))}

          <Card variant="muted">
            <AppText variant="heading">{s.sellerDetails}</AppText>
            <AppText>{s.soldBy(shop.owner)}</AppText>
            {shop.address ? <AppText tone="muted">{shop.address}</AppText> : null}
            {shop.gstin ? <AppText tone="muted">{s.gstinLine(shop.gstin)}</AppText> : null}
            {shop.fssai ? <AppText tone="muted">{s.fssaiLine(shop.fssai)}</AppText> : null}
            {shop.returnPolicy ? (
              <AppText tone="muted" style={styles.mt}>
                {s.returns}: {shop.returnPolicy}
              </AppText>
            ) : null}
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mt: { marginTop: space.sm },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  emoji: { fontSize: 36, marginBottom: space.xs },
  itemEmoji: { fontSize: 30 },
  photoStrip: { marginBottom: space.md },
  photos: { gap: space.sm },
  photo: { width: 220, height: 240, borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
  photoWide: { width: 300 },
});
