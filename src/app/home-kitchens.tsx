import { getApprovedKitchens, getMyHomeKitchen, HomeKitchen } from '@/services/homeKitchenService';
import { useRouter } from 'expo-router';
import { useT } from '@/lib/i18n';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AppText,
  Card,
  EmptyState,
  ErrorState,
  ListRow,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

export default function HomeKitchens() {
  const router = useRouter();
  const t = useT();
  const w = t.kitchens;
  const word = (map: Record<string, string>, value: string) => map[value] ?? value.replace(/_/g, ' ');
  const [kitchens, setKitchens] = useState<HomeKitchen[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [my, setMy] = useState<HomeKitchen | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [a, b] = await Promise.all([getApprovedKitchens(), getMyHomeKitchen()]);
      setKitchens(a);
      setMy(b);
    } catch (e) {
      console.log('Home Kitchens load', e);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/" />}
      refreshing={false}
      onRefresh={load}
    >
      <Card variant="hero" style={styles.hero}>
        <View style={styles.row}>
          <View style={styles.heroIcon}>
            <Ionicons name="shield-checkmark" size={22} color={palette.midnight} />
          </View>
          <View style={styles.flex}>
            <AppText variant="subheading" tone="onDark">
              {w.heroTitle}
            </AppText>
            <AppText variant="caption" tone="onDarkMuted" style={styles.mt4}>
              {w.heroBody}
            </AppText>
          </View>
        </View>
      </Card>

      <Card padded={false} style={styles.mt16}>
        <ListRow
          icon="receipt"
          tone="neutral"
          title={w.myOrders}
          subtitle={w.myOrdersSub}
          onPress={() => router.push('/home-kitchen-orders')}
        />
        <ListRow
          divider
          icon="restaurant"
          tone="points"
          title={my ? my.kitchen_name : w.start}
          subtitle={
            my
              ? w.myStatus(word(w.kitchenStatus, my.status), word(w.fssaiStatus, my.fssai_status))
              : w.startSub
          }
          onPress={() => router.push('/home-kitchen-sell')}
        />
      </Card>

      <SectionHeader title={w.near} />
      {loading ? (
        <Card>
          <LoadingState label={w.loading} />
        </Card>
      ) : loadError ? (
        <Card>
          <ErrorState
            title={w.loadError}
            message={w.loadErrorBody}
            onRetry={load}
          />
        </Card>
      ) : kitchens.length === 0 ? (
        <Card>
          <EmptyState
            icon="restaurant-outline"
            title={w.emptyTitle}
            message={w.emptyBody}
            actionLabel={w.become}
            onAction={() => router.push('/home-kitchen-sell')}
          />
        </Card>
      ) : (
        <View style={styles.list}>
          {kitchens.map((k) => (
            <Card
              key={k.id}
              onPress={() => router.push({ pathname: '/home-kitchen', params: { kitchenId: k.id } })}
              accessibilityLabel={w.cardLabel(k.kitchen_name, k.locality || w.kolkata)}
            >
              <View style={styles.row}>
                <View style={styles.art}>
                  <Ionicons name="restaurant" size={26} color={colors.points} />
                </View>
                <View style={styles.flex}>
                  <View style={styles.pills}>
                    <StatusPill label={w.verified} tone="success" icon="checkmark" />
                    {k.women_led ? <StatusPill label={w.womenLed} tone="points" /> : null}
                  </View>
                  <AppText variant="subheading" style={styles.mt4}>
                    {k.kitchen_name}
                  </AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>
                    {k.locality || w.kolkata} · {k.cuisine_types?.slice(0, 3).map((c: string) => t.kitchenSell.cuisines[c] ?? c).join(' · ') || w.homeFood}
                  </AppText>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
              </View>
              {k.bio ? (
                <AppText variant="caption" tone="muted" numberOfLines={2} style={styles.mt8}>
                  {k.bio}
                </AppText>
              ) : null}
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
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
  list: { gap: space.md },
  pills: { flexDirection: 'row', gap: space.xs, flexWrap: 'wrap' },
  art: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.pointsSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
