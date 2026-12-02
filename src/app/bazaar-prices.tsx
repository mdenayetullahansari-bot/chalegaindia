import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { supabase } from '@/lib/supabase';
import {
  BazaarMarket,
  BazaarPrice,
  getBazaarMarkets,
  getBazaarPrices,
  submitBazaarPrice,
} from '@/services/communityService';
import { errorMessage } from '@/services/skillsService';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  TextField,
  colors,
  radius,
  space,
  tones,
} from '@/ui';

export default function BazaarPricesScreen() {
  if (!FEATURES.bazaarPrices) return <FeatureUnavailable title="Bazaar prices" fallbackHref="/" />;
  return <BazaarPriceBoard />;
}

function BazaarPriceBoard() {
  const [markets, setMarkets] = useState<BazaarMarket[]>([]);
  const [marketId, setMarketId] = useState<string | null>(null);
  const [prices, setPrices] = useState<BazaarPrice[]>([]);
  const [isGuest, setIsGuest] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPrices = useCallback(async (id: string) => {
    setPrices(await getBazaarPrices(id));
  }, []);

  const load = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setIsGuest(!user || Boolean(user.is_anonymous));
      const list = await getBazaarMarkets();
      setMarkets(list);
      const id = marketId ?? list[0]?.id ?? null;
      setMarketId(id);
      if (id) await loadPrices(id);
      setState('ready');
    } catch (e) {
      console.log('Bazaar prices: load failed', e);
      setState('error');
    }
  }, [loadPrices, marketId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const pickMarket = (id: string) => {
    setMarketId(id);
    setEditing(null);
    loadPrices(id).catch(() => setState('error'));
  };

  const save = async (item: BazaarPrice) => {
    const price = Number(value);
    if (!marketId || !Number.isFinite(price) || price <= 0) {
      setError('Please enter a price in rupees.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await submitBazaarPrice(marketId, item.item_id, price);
      setEditing(null);
      setValue('');
      await loadPrices(marketId);
    } catch (e) {
      setError(errorMessage(e, 'We couldn’t save that price. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const header = <ScreenHeader title="Bazaar prices" subtitle="Today, from your neighbours" fallbackHref="/" />;
  const market = markets.find((m) => m.id === marketId);
  const reported = prices.filter((p) => p.today_price != null).length;

  if (state === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Checking today’s prices…" />
      </Screen>
    );
  }

  if (state === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title="We couldn’t load prices" onRetry={() => { setState('loading'); load(); }} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {markets.map((m) => (
          <Pressable
            key={m.id}
            onPress={() => pickMarket(m.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: m.id === marketId }}
            style={[styles.chip, m.id === marketId && styles.chipActive]}
          >
            <AppText variant="caption" style={[styles.chipText, m.id === marketId && styles.chipTextActive]}>
              {m.name}
            </AppText>
          </Pressable>
        ))}
      </ScrollView>

      <Card style={styles.mt12}>
        <AppText variant="subheading">{market?.name ?? 'Market'}</AppText>
        <AppText variant="caption" tone="muted" style={styles.mt4}>
          {reported > 0
            ? `${reported} of ${prices.length} items reported today. Prices are the typical (middle) price neighbours saw.`
            : 'No prices reported yet today. Be the first after your bazaar run.'}
        </AppText>
        {isGuest ? (
          <AppText variant="caption" tone="subtle" style={styles.mt8}>
            Create a free account to share prices.
          </AppText>
        ) : null}
      </Card>

      <SectionHeader title="Today’s prices" />
      <Card padded={false}>
        {prices.map((p, index) => {
          const change =
            p.today_price != null && p.yesterday_price != null ? p.today_price - p.yesterday_price : null;
          const isEditing = editing === p.item_id;
          return (
            <View key={p.item_id} style={[styles.item, index > 0 && styles.divider]}>
              <View style={styles.row}>
                <AppText style={styles.emoji}>{p.emoji}</AppText>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">
                    {p.name_en} <AppText variant="caption" tone="muted">{p.name_bn}</AppText>
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {p.unit}
                    {p.today_reports > 0 ? ` · ${p.today_reports} ${p.today_reports === 1 ? 'report' : 'reports'}` : ''}
                    {p.my_price != null ? ` · you said ₹${p.my_price}` : ''}
                  </AppText>
                </View>
                <View style={styles.priceCol}>
                  <AppText variant="subheading" style={styles.tabular}>
                    {p.today_price != null ? `₹${p.today_price}` : '—'}
                  </AppText>
                  {change !== null && change !== 0 ? (
                    <View style={styles.change}>
                      <Ionicons
                        name={change > 0 ? 'arrow-up' : 'arrow-down'}
                        size={12}
                        color={change > 0 ? colors.danger : colors.success}
                      />
                      <AppText variant="caption" tone={change > 0 ? 'danger' : 'success'}>
                        ₹{Math.abs(change)}
                      </AppText>
                    </View>
                  ) : change === 0 ? (
                    <AppText variant="caption" tone="muted">
                      same as yesterday
                    </AppText>
                  ) : null}
                </View>
              </View>

              {!isGuest && !isEditing ? (
                <Pressable
                  onPress={() => {
                    setEditing(p.item_id);
                    setValue(p.my_price != null ? String(p.my_price) : '');
                    setError(null);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Share today's price for ${p.name_en}`}
                  hitSlop={6}
                  style={styles.shareLink}
                >
                  <AppText variant="caption" tone="primary" style={styles.bold}>
                    {p.my_price != null ? 'Update my price' : 'I saw a price'}
                  </AppText>
                </Pressable>
              ) : null}

              {isEditing ? (
                <View style={styles.mt8}>
                  <TextField
                    label={`Price ${p.unit}`}
                    value={value}
                    onChangeText={setValue}
                    keyboardType="decimal-pad"
                    prefix="₹"
                    autoFocus
                    error={error}
                  />
                  <View style={styles.buttonRow}>
                    <Button label="Cancel" size="sm" variant="secondary" onPress={() => setEditing(null)} style={styles.flex} />
                    <Button label="Share price" size="sm" loading={saving} onPress={() => save(p)} style={styles.flex} />
                  </View>
                </View>
              ) : null}
            </View>
          );
        })}
      </Card>

      <Card variant="muted" style={styles.mt24}>
        <AppText variant="caption" tone="muted">
          Prices are shared by residents and may differ by shop and quality. Unusual prices are
          rejected automatically. Who shared a price is never shown.
        </AppText>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  buttonRow: { flexDirection: 'row', gap: space.sm },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt24: { marginTop: space.xxl },
  chips: { gap: space.sm, paddingRight: space.lg },
  chip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: { borderColor: colors.primary, backgroundColor: tones.primary.bg },
  chipText: { fontWeight: '600' },
  chipTextActive: { color: colors.primary },
  item: { paddingHorizontal: space.lg, paddingVertical: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  emoji: { fontSize: 24 },
  priceCol: { alignItems: 'flex-end' },
  change: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  shareLink: { marginTop: space.sm, marginLeft: 36, minHeight: 32, justifyContent: 'center' },
});
