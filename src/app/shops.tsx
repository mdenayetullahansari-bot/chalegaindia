/** Local shops: approved Chalega sellers, each opening its own shop page. */
import React, { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { useT } from '@/lib/i18n';
import { listShops, type ShopCard } from '@/services/marketplaceService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, EmptyState, ErrorState, LoadingState, Screen, ScreenHeader, colors, radius, space } from '@/ui';

export default function Shops() {
  const s = useT().sell;
  const router = useRouter();
  const [shops, setShops] = useState<ShopCard[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setShops(await listShops());
    } catch (e) {
      setError(errorMessage(e, s.errFailed));
    }
  }, [s.errFailed]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title={s.shopsTitle} subtitle={s.shopsSub} fallbackHref="/shop" />}>
      {error ? (
        <Card>
          <ErrorState message={error} onRetry={load} />
        </Card>
      ) : !shops ? (
        <LoadingState />
      ) : shops.length === 0 ? (
        <Card>
          <EmptyState icon="storefront" title={s.shopsEmpty} actionLabel={s.meRow} onAction={() => router.push('/sell')} />
        </Card>
      ) : (
        shops.map((shop) => (
          <Pressable
            key={shop.id}
            accessibilityRole="button"
            accessibilityLabel={s.shopLabel(shop.name)}
            onPress={() => router.push({ pathname: '/seller-shop', params: { id: shop.id } })}
            style={({ pressed }) => [styles.press, pressed && styles.pressed]}
          >
            <Card>
              <View style={styles.row}>
                {shop.image ? (
                  <Image source={{ uri: shop.image }} style={styles.thumb} resizeMode="cover" accessible={false} />
                ) : (
                  <View style={styles.emojiWrap}>
                    <AppText style={styles.emoji}>{shop.emoji}</AppText>
                  </View>
                )}
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{shop.name}</AppText>
                  <AppText variant="caption" tone="muted">
                    {[s.categories[shop.category], shop.area, s.shopProducts(shop.products)].filter(Boolean).join(' · ')}
                  </AppText>
                  {shop.about ? (
                    <AppText variant="caption" numberOfLines={2} style={styles.mt}>
                      {shop.about}
                    </AppText>
                  ) : null}
                </View>
              </View>
            </Card>
          </Pressable>
        ))
      )}
      {shops && shops.length > 0 ? <Button label={s.meRow} variant="secondary" icon="storefront" onPress={() => router.push('/sell')} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mt: { marginTop: space.xs },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  emojiWrap: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 26 },
  thumb: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.primarySoft },
  press: { marginBottom: space.sm },
  pressed: { opacity: 0.85 },
});
