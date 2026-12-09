import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { notify } from '@/components/admin/adminDialogs';
import { AdminIntro, SoftEmpty } from '@/components/admin/AdminParts';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { getStrings, useT } from '@/lib/i18n';
import { AdminProduct, adminListProducts, adminUpdateProduct } from '@/services/catalogAdminService';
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

/** "Fish today" first: these prices change every morning. */
const FILTERS = ['Fish & Meat', 'Vegetables', 'Fruits', 'Breakfast & Dairy', 'Seasonal', 'All'] as const;
type Filter = (typeof FILTERS)[number];

/** Text for messages from handlers, read when they show. */
const apr = () => getStrings().adminPrices;

const changedLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const { dates, adminPrices: w } = getStrings();
  return sameDay
    ? w.updatedTodayAt(dates.time(d.getHours(), d.getMinutes()))
    : w.updatedOn(`${d.getDate()} ${dates.monthsShort[d.getMonth()]}`);
};

export default function AdminPrices() {
  const t = useT();
  if (!FEATURES.remoteCatalog) return <FeatureUnavailable title={t.adminPrices.title} fallbackHref="/admin" />;
  return <AdminPricesPanel />;
}

function AdminPricesPanel() {
  const t = useT();
  const w = t.adminPrices;
  const aisles = t.shop.aisles as Record<string, string>;
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [filter, setFilter] = useState<Filter>('Fish & Meat');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (refresh = false) => {
    try {
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError('');
      setProducts(await adminListProducts());
    } catch (e) {
      setError(errorMessage(e, apr().loadFailed));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(
    () => products.filter((p) => p.active && (filter === 'All' || p.category === filter)),
    [products, filter],
  );
  const updatedToday = products.filter((p) => new Date(p.updated_at).toDateString() === new Date().toDateString()).length;

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro
        eyebrow={w.eyebrow}
        title={w.title}
        subtitle={w.introSub}
      />

      {error ? (
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <AppText variant="caption" tone="muted">
            {updatedToday > 0 ? w.updatedCount(updatedToday) : w.noneToday} ·{' '}
            {w.switchedOff(products.filter((p) => p.active && !p.available).length)}
          </AppText>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {FILTERS.map((f) => (
              <Pressable
                key={f}
                onPress={() => setFilter(f)}
                accessibilityRole="tab"
                accessibilityState={{ selected: filter === f }}
                style={[styles.chip, filter === f && styles.chipActive]}
              >
                <AppText variant="caption" style={[styles.chipText, filter === f && styles.chipTextActive]}>
                  {f === 'Fish & Meat' ? w.fishToday : (aisles[f] ?? f)}
                </AppText>
              </Pressable>
            ))}
          </ScrollView>

          <SectionHeader title={filter === 'Fish & Meat' ? w.fishTitle : filter === 'All' ? w.allTitle : (aisles[filter] ?? filter)} />
          {shown.length === 0 ? (
            <SoftEmpty text={w.emptyAisle} />
          ) : (
            <Card padded={false}>
              {shown.map((p, index) => (
                <PriceRow key={p.id} product={p} divider={index > 0} onSaved={() => load(true)} />
              ))}
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}

function PriceRow({ product: p, divider, onSaved }: { product: AdminProduct; divider: boolean; onSaved: () => void }) {
  const t = useT();
  const w = t.adminPrices;
  const [price, setPrice] = useState(String(p.price));
  const [available, setAvailable] = useState(p.available);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset when the list reloads with new server values.
  useEffect(() => {
    setPrice(String(p.price));
    setAvailable(p.available);
  }, [p.price, p.available]);

  const value = Number(price);
  const valid = Number.isFinite(value) && value > 0;
  const changed = valid && (value !== p.price || available !== p.available);

  const save = async () => {
    if (!valid) {
      setError(apr().priceAboveZero);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await adminUpdateProduct(p.id, value, available);
      onSaved();
    } catch (e) {
      const message = errorMessage(e, apr().saveFailed);
      setError(message);
      notify(message, apr().notSavedTitle);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.row, divider && styles.divider, !available && styles.off]}>
      <View style={styles.rowTop}>
        <AppText style={styles.emoji}>{p.emoji}</AppText>
        <View style={styles.flex}>
          <AppText variant="bodyStrong">{p.name}</AppText>
          <AppText variant="caption" tone="muted">
            {t.shop.perUnit(p.unit)} · {changedLabel(p.updated_at)}
          </AppText>
        </View>
        <View style={styles.switchCol}>
          <Switch
            value={available}
            onValueChange={setAvailable}
            trackColor={{ true: colors.primary, false: colors.borderStrong }}
            accessibilityLabel={w.availableLabel(p.name)}
          />
          <AppText variant="caption" tone={available ? 'success' : 'muted'}>
            {available ? w.onSale : w.off}
          </AppText>
        </View>
      </View>
      <View style={styles.editRow}>
        <View style={styles.flex}>
          <TextField
            label={w.priceLabel}
            value={price}
            onChangeText={setPrice}
            keyboardType="decimal-pad"
            prefix="₹"
            error={error}
          />
        </View>
        <Button label={w.save} size="sm" disabled={!changed} loading={saving} onPress={save} style={styles.saveButton} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chips: { gap: space.sm, paddingVertical: space.md, paddingRight: space.lg },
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
  row: { paddingHorizontal: space.lg, paddingTop: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  off: { backgroundColor: colors.surfaceMuted },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  emoji: { fontSize: 26 },
  switchCol: { alignItems: 'center' },
  editRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, marginTop: space.sm },
  saveButton: { marginTop: 22 },
});
