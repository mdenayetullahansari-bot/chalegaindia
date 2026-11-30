import { getApprovedKitchens, getMyHomeKitchen, HomeKitchen } from '@/services/homeKitchenService';
import { useRouter } from 'expo-router';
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
      header={<ScreenHeader title="Home Kitchens" subtitle="Real food from your neighbourhood" fallbackHref="/" />}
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
              Verified community food
            </AppText>
            <AppText variant="caption" tone="onDarkMuted" style={styles.mt4}>
              Kitchens are reviewed before they can accept orders. FSSAI status is part of seller
              verification.
            </AppText>
          </View>
        </View>
      </Card>

      <Card padded={false} style={styles.mt16}>
        <ListRow
          icon="receipt"
          tone="neutral"
          title="My food orders"
          subtitle="Track your Home Kitchen orders"
          onPress={() => router.push('/home-kitchen-orders')}
        />
        <ListRow
          divider
          icon="restaurant"
          tone="points"
          title={my ? my.kitchen_name : 'Start a Home Kitchen'}
          subtitle={
            my
              ? `${my.status.replace(/_/g, ' ')} · FSSAI ${my.fssai_status.replace(/_/g, ' ')}`
              : 'Cook from home and let your community be your first customers'
          }
          onPress={() => router.push('/home-kitchen-sell')}
        />
      </Card>

      <SectionHeader title="Kitchens near you" />
      {loading ? (
        <Card>
          <LoadingState label="Finding local kitchens…" />
        </Card>
      ) : loadError ? (
        <Card>
          <ErrorState
            title="We couldn’t load kitchens"
            message="Check your connection and try again."
            onRetry={load}
          />
        </Card>
      ) : kitchens.length === 0 ? (
        <Card>
          <EmptyState
            icon="restaurant-outline"
            title="The neighbourhood table is waiting"
            message="Verified home kitchens will appear here as residents join."
            actionLabel="Become a Home Kitchen"
            onAction={() => router.push('/home-kitchen-sell')}
          />
        </Card>
      ) : (
        <View style={styles.list}>
          {kitchens.map((k) => (
            <Card
              key={k.id}
              onPress={() => router.push({ pathname: '/home-kitchen', params: { kitchenId: k.id } })}
              accessibilityLabel={`${k.kitchen_name}, ${k.locality || 'Kolkata'}. View menu`}
            >
              <View style={styles.row}>
                <View style={styles.art}>
                  <Ionicons name="restaurant" size={26} color={colors.points} />
                </View>
                <View style={styles.flex}>
                  <View style={styles.pills}>
                    <StatusPill label="Verified" tone="success" icon="checkmark" />
                    {k.women_led ? <StatusPill label="Women-led" tone="points" /> : null}
                  </View>
                  <AppText variant="subheading" style={styles.mt4}>
                    {k.kitchen_name}
                  </AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>
                    {k.locality || 'Kolkata'} · {k.cuisine_types?.slice(0, 3).join(' · ') || 'Home food'}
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
