import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { notify } from '@/components/admin/adminDialogs';
import { AdminIntro, SoftEmpty } from '@/components/admin/AdminParts';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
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

const changedLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? `Updated today, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`
    : `Updated ${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
};

export default function AdminPrices() {
  if (!FEATURES.remoteCatalog) return <FeatureUnavailable title="Today’s prices" fallbackHref="/admin" />;
  return <AdminPricesPanel />;
}

function AdminPricesPanel() {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [filter, setFilter] = useState<Filter>('Fish & Meat');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (refresh = false) => {
    try {
      refresh ? setRefreshing(true) : setLoading(true);
      setError('');
      setProducts(await adminListProducts());
    } catch (e) {
      setError(errorMessage(e, 'Could not load products.'));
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

  const header = <ScreenHeader title="Today’s prices" subtitle="Admin" fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading products…" />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro
        eyebrow="Catalogue"
        title="Today’s prices"
        subtitle="Change a price or switch an item off. Customers see it the next time they open the Bazaar."
      />

      {error ? (
        <Card>
          <ErrorState title="Couldn’t load products" message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <AppText variant="caption" tone="muted">
            {updatedToday > 0 ? `${updatedToday} updated today` : 'No prices updated yet today'} ·{' '}
            {products.filter((p) => p.active && !p.available).length} switched off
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
                  {f === 'Fish & Meat' ? 'Fish today' : f}
                </AppText>
              </Pressable>
            ))}
          </ScrollView>

          <SectionHeader title={filter === 'Fish & Meat' ? 'Fish and meat' : filter === 'All' ? 'All products' : filter} />
          {shown.length === 0 ? (
            <SoftEmpty text="No products in this aisle." />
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
      setError('Enter a price above zero.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await adminUpdateProduct(p.id, value, available);
      onSaved();
    } catch (e) {
      const message = errorMessage(e, 'Could not save.');
      setError(message);
      notify(message, 'Price not saved');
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
            per {p.unit} · {changedLabel(p.updated_at)}
          </AppText>
        </View>
        <View style={styles.switchCol}>
          <Switch
            value={available}
            onValueChange={setAvailable}
            trackColor={{ true: colors.primary, false: colors.borderStrong }}
            accessibilityLabel={`${p.name} available today`}
          />
          <AppText variant="caption" tone={available ? 'success' : 'muted'}>
            {available ? 'On sale' : 'Off'}
          </AppText>
        </View>
      </View>
      <View style={styles.editRow}>
        <View style={styles.flex}>
          <TextField
            label="Price (₹)"
            value={price}
            onChangeText={setPrice}
            keyboardType="decimal-pad"
            prefix="₹"
            error={error}
          />
        </View>
        <Button label="Save" size="sm" disabled={!changed} loading={saving} onPress={save} style={styles.saveButton} />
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
