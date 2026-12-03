import React, { useCallback, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { HOME_FOODS, HomeFood, INDB_SOURCE_NAME, USDA_SOURCE_NAME, homeFoodSourceName, homeFoodSourceUrl } from '@/data/homeFoods';
import { confirmDestructive, showNotice } from '@/lib/confirm';
import { loadBarcodeScanner } from '@/lib/barcodeScanner';
import { FEATURES } from '@/lib/features';
import {
  FOOD_LIMITS,
  FoodLogEntry,
  MEALS,
  Meal,
  Nutrients,
  OFF_ATTRIBUTION,
  OFF_LICENCE_URL,
  OffProduct,
  addHomeFood,
  addPackagedFood,
  dayTotals,
  deleteFoodLogEntry,
  foodDiaryErrorMessage,
  kolkataToday,
  listMyFoodLog,
  listRecentProducts,
  lookupBarcode,
  nutrientsFor,
  offProductUrl,
} from '@/services/foodDiaryService';
import { SignedOutError, getMyHealthProfile } from '@/services/healthProfileService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconBadge,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  Stat,
  StatusPill,
  TextField,
  colors,
  radius,
  space,
  touch,
} from '@/ui';

/**
 * Food diary: add home foods (built-in, cited list) or packaged food by
 * barcode (Open Food Facts), see today's entries with delete and the day's
 * calories and macros. No targets, no advice. Saved to
 * public.food_log_entries (owner only; adding needs health-data consent).
 */

const r0 = (n: number) => String(Math.round(n));
const r1 = (n: number) => String(Math.round(n * 10) / 10);
const show = (v: number | null, unit: string, round = r1) => (v === null ? 'not listed' : `${round(v)} ${unit}`);

const parseGrams = (v: string) => {
  const t = v.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

const gramsError = (g: number | null) =>
  g === null || Number.isNaN(g) || g < FOOD_LIMITS.amountMin || g > FOOD_LIMITS.amountMax
    ? `Enter an amount in grams (${FOOD_LIMITS.amountMin}–${FOOD_LIMITS.amountMax}).`
    : null;

export default function FoodDiaryScreen() {
  if (!FEATURES.foodDiary) return <FeatureUnavailable title="Food diary" fallbackHref="/explore" />;
  return <FoodDiary />;
}

function FoodDiary() {
  const router = useRouter();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'signedOut'>('loading');
  const [hasConsent, setHasConsent] = useState(false);
  const [entries, setEntries] = useState<FoodLogEntry[]>([]);
  const [recent, setRecent] = useState<OffProduct[]>([]);
  const [meal, setMeal] = useState<Meal>(defaultMeal());
  const [mode, setMode] = useState<'home' | 'barcode'>('home');
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [day, setDay] = useState(kolkataToday());

  const load = useCallback(async () => {
    const today = kolkataToday();
    setDay(today);
    try {
      const [profile, list, rec] = await Promise.all([getMyHealthProfile(), listMyFoodLog(today), listRecentProducts()]);
      setHasConsent(!!profile?.health_data_consent_at);
      setEntries(list);
      setRecent(rec);
      setStatus('ready');
    } catch (error) {
      if (error instanceof SignedOutError) {
        setStatus('signedOut');
        return;
      }
      console.log('Food diary load error:', error);
      setStatus('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const { totals, missing } = useMemo(() => dayTotals(entries), [entries]);

  const added = (entry: FoodLogEntry) => setEntries((prev) => [...prev, entry]);

  const remove = (e: FoodLogEntry) => {
    if (deletingId !== null) return;
    confirmDestructive({
      title: 'Delete this entry?',
      message: `${e.food_name}, ${r1(e.amount_g)} g. This can’t be undone.`,
      onConfirm: async () => {
        setDeletingId(e.id);
        try {
          await deleteFoodLogEntry(e.id);
          setEntries((prev) => prev.filter((x) => x.id !== e.id));
        } catch (error) {
          console.log('Food diary delete error:', error);
          showNotice('Entry not deleted', foodDiaryErrorMessage(error));
        } finally {
          setDeletingId(null);
        }
      },
    });
  };

  const header = <ScreenHeader title="Food diary" subtitle="Calories and macros" fallbackHref="/explore" />;

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your food diary…" />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title="Sign in to use the food diary"
            message="Your food diary is saved to your account and only you can see it."
            actionLabel="Go to Health"
            onAction={() => router.replace('/explore')}
          />
        </Card>
      </Screen>
    );
  }

  if (status === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title="We couldn’t load your food diary" onRetry={() => { setStatus('loading'); load(); }} />
        </Card>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} header={header} onRefresh={load}>
        {/* Today */}
        <Card variant="hero">
          <AppText variant="overline" tone="onDarkMuted">
            Today · {new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
          </AppText>
          <AppText variant="metric" tone="onDark" style={[styles.tabular, styles.mt8]}>
            {r0(totals.kcal)} kcal
          </AppText>
          <AppText variant="caption" tone="onDarkMuted" style={styles.mt8}>
            From {entries.length} {entries.length === 1 ? 'entry' : 'entries'}. Values are approximate.
          </AppText>
        </Card>
        <View style={[styles.statRow, styles.mt12]}>
          <Stat label="Protein" value={`${r0(totals.protein)} g`} icon="barbell" tone="info" />
          <Stat label="Carbs" value={`${r0(totals.carbs)} g`} icon="leaf" tone="success" />
          <Stat label="Fat" value={`${r0(totals.fat)} g`} icon="water" tone="points" />
        </View>
        {Object.values(missing).some((m) => m > 0) ? (
          <AppText variant="caption" tone="subtle" style={styles.mt8}>
            Some entries have no value for a nutrient on their source, so those totals leave them out.
          </AppText>
        ) : null}

        {!hasConsent ? (
          <Card style={styles.mt12}>
            <View style={styles.row}>
              <IconBadge name="shield-checkmark" tone="primary" />
              <View style={styles.flex}>
                <AppText variant="subheading">Give consent to add food</AppText>
                <AppText variant="caption" tone="muted">
                  Your food diary is health data. Agree on the Health profile screen first; only you can see it.
                </AppText>
              </View>
            </View>
            <Button label="Open Health profile" size="sm" onPress={() => router.push('/health-profile')} style={styles.mt12} />
          </Card>
        ) : (
          <>
            <SectionHeader title="Add food" />
            <View style={styles.chips}>
              {MEALS.map((m) => (
                <Chip key={m.value} label={m.label} selected={meal === m.value} onPress={() => setMeal(m.value)} />
              ))}
            </View>
            <View style={[styles.chips, styles.mt8]}>
              <Chip label="Home foods" icon="restaurant-outline" selected={mode === 'home'} onPress={() => setMode('home')} />
              <Chip label="Packaged (barcode)" icon="barcode-outline" selected={mode === 'barcode'} onPress={() => setMode('barcode')} />
            </View>
            {mode === 'home' ? (
              <HomeFoodPicker meal={meal} onAdded={added} />
            ) : (
              <BarcodeAdder meal={meal} recent={recent} onAdded={added} onRecentChanged={setRecent} />
            )}
          </>
        )}

        {/* Today's entries */}
        <SectionHeader title="Today’s entries" />
        {entries.length === 0 ? (
          <Card variant="muted">
            <AppText variant="caption" tone="muted">
              Nothing logged today yet.
            </AppText>
          </Card>
        ) : (
          MEALS.filter((m) => entries.some((e) => e.meal === m.value)).map((m) => (
            <Card key={m.value} padded={false} style={styles.mt8}>
              <AppText variant="overline" tone="muted" style={styles.mealTitle}>
                {m.label}
              </AppText>
              {entries
                .filter((e) => e.meal === m.value)
                .map((e) => {
                  const n = nutrientsFor(e.per100g, e.amount_g);
                  return (
                    <View key={e.id} style={[styles.entryRow, styles.divider]}>
                      <View style={styles.flex}>
                        <AppText variant="bodyStrong">{e.food_name}</AppText>
                        <AppText variant="caption" tone="muted">
                          {r1(e.amount_g)} g · {show(n.kcal, 'kcal', r0)} · P {show(n.protein, 'g')} · C {show(n.carbs, 'g')} · F{' '}
                          {show(n.fat, 'g')}
                        </AppText>
                        <AppText variant="caption" tone="subtle" numberOfLines={1}>
                          {e.source === 'home_food' ? 'Approximate · ' : ''}
                          {e.source_note}
                        </AppText>
                      </View>
                      <Pressable
                        onPress={() => remove(e)}
                        disabled={deletingId !== null}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${e.food_name}`}
                        style={styles.iconButton}
                        hitSlop={4}
                      >
                        <Ionicons name="trash-outline" size={20} color={deletingId === e.id ? colors.border : colors.danger} />
                      </Pressable>
                    </View>
                  );
                })}
            </Card>
          ))
        )}

        <AppText variant="caption" tone="subtle" style={styles.mt12}>
          This diary shows calories and macros only. It isn’t medical or diet advice and sets no targets.
        </AppText>
      </Screen>
    </KeyboardAvoidingView>
  );
}

/* Home foods ---------------------------------------------------------- */

function HomeFoodPicker({ meal, onAdded }: { meal: Meal; onAdded: (e: FoodLogEntry) => void }) {
  const [selected, setSelected] = useState<HomeFood | null>(null);
  const [grams, setGrams] = useState('');
  const [saving, setSaving] = useState(false);

  const g = parseGrams(grams);
  const error = gramsError(g);

  const add = async () => {
    if (!selected || error || g === null) return;
    setSaving(true);
    try {
      onAdded(await addHomeFood(selected, meal, g));
      setSelected(null);
      setGrams('');
    } catch (e) {
      console.log('Food diary add error:', e);
      showNotice('Not added', foodDiaryErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  if (selected) {
    return (
      <Card style={styles.mt12}>
        <AppText variant="subheading">{selected.name}</AppText>
        <AppText variant="caption" tone="muted">
          1 serving ({selected.serving.label}) = {r1(selected.serving.grams)} g
        </AppText>
        <View style={[styles.chips, styles.mt12]}>
          {[0.5, 1, 2].map((s) => (
            <Chip
              key={s}
              label={`${s === 0.5 ? '½' : s} serving${s > 1 ? 's' : ''}`}
              selected={g === Math.round(selected.serving.grams * s * 10) / 10}
              onPress={() => setGrams(r1(selected.serving.grams * s))}
            />
          ))}
        </View>
        <View style={styles.mt12}>
          <TextField
            label="Amount (g)"
            value={grams}
            onChangeText={setGrams}
            keyboardType="decimal-pad"
            error={grams ? error ?? undefined : undefined}
          />
        </View>
        <Preview per100g={selected.per100g} grams={error ? null : g} />
        <SourceLink
          text={`Approximate · ${homeFoodSourceName(selected)}: ${selected.source.description}`}
          url={homeFoodSourceUrl(selected)}
        />
        <Button label="Add to diary" icon="add" fullWidth loading={saving} disabled={!!error} onPress={add} style={styles.mt12} />
        <Button label="Choose another food" variant="ghost" size="sm" fullWidth onPress={() => setSelected(null)} style={styles.mt8} />
      </Card>
    );
  }

  return (
    <Card padded={false} style={styles.mt12}>
      {HOME_FOODS.map((f, index) => (
        <Pressable
          key={f.id}
          onPress={() => {
            setSelected(f);
            setGrams(r1(f.serving.grams));
          }}
          accessibilityRole="button"
          accessibilityLabel={`${f.name}, ${r0(f.per100g.kcal)} kilocalories per 100 grams`}
          style={({ pressed }) => [styles.entryRow, index > 0 && styles.divider, pressed && styles.pressed]}
        >
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{f.name}</AppText>
            <AppText variant="caption" tone="muted">
              {r0(f.per100g.kcal)} kcal per 100 g · {f.serving.label} = {r1(f.serving.grams)} g
            </AppText>
          </View>
          <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
        </Pressable>
      ))}
      <AppText variant="caption" tone="subtle" style={styles.pad}>
        Approximate values from {USDA_SOURCE_NAME} and, for cooked Indian dishes, the {INDB_SOURCE_NAME}, which works them out
        from standard recipes. Home cooking varies with oil and recipe. More Kolkata dishes will be added once we have a
        published source for them.
      </AppText>
    </Card>
  );
}

/* Barcode -------------------------------------------------------------- */

function BarcodeAdder({
  meal,
  recent,
  onAdded,
  onRecentChanged,
}: {
  meal: Meal;
  recent: OffProduct[];
  onAdded: (e: FoodLogEntry) => void;
  onRecentChanged: (list: OffProduct[]) => void;
}) {
  const [code, setCode] = useState('');
  const [looking, setLooking] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [product, setProduct] = useState<OffProduct | null>(null);
  const [grams, setGrams] = useState('100');
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const Scanner = useMemo(() => loadBarcodeScanner(), []);

  const g = parseGrams(grams);
  const error = gramsError(g);

  const lookup = async (value: string = code) => {
    setLooking(true);
    setLookupError(null);
    setProduct(null);
    try {
      const p = await lookupBarcode(value);
      setProduct(p);
      setGrams('100');
      onRecentChanged(await listRecentProducts());
    } catch (e) {
      setLookupError(foodDiaryErrorMessage(e));
    } finally {
      setLooking(false);
    }
  };

  const add = async () => {
    if (!product || error || g === null) return;
    setSaving(true);
    try {
      onAdded(await addPackagedFood(product, meal, g));
      setProduct(null);
      setCode('');
    } catch (e) {
      console.log('Food diary add error:', e);
      showNotice('Not added', foodDiaryErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const scanned = (value: string) => {
    setScanning(false);
    setCode(value);
    void lookup(value);
  };

  return (
    <Card style={styles.mt12}>
      {Scanner ? (
        <>
          <Button label="Scan barcode" icon="scan-outline" fullWidth disabled={looking} onPress={() => setScanning(true)} />
          <Scanner visible={scanning} onClose={() => setScanning(false)} onScanned={scanned} />
          <View style={styles.mt12} />
        </>
      ) : null}
      <TextField
        label="Barcode number"
        value={code}
        onChangeText={(t) => setCode(t.replace(/[^0-9]/g, ''))}
        keyboardType="number-pad"
        maxLength={14}
        hint={
          Scanner
            ? 'Or type the digits under the barcode (8–14 digits).'
            : 'Type the digits under the barcode (8–14 digits). Camera scanning needs the latest app version.'
        }
      />
      <Button
        label="Look up"
        icon="search"
        variant="secondary"
        fullWidth
        loading={looking}
        disabled={code.length < 8}
        onPress={() => lookup()}
        style={styles.mt12}
      />
      {lookupError ? (
        <AppText variant="caption" tone="danger" style={styles.mt8}>
          {lookupError}
        </AppText>
      ) : null}

      {product ? (
        <View style={styles.mt12}>
          <AppText variant="subheading">{product.name}</AppText>
          {product.brand ? (
            <AppText variant="caption" tone="muted">
              {product.brand}
            </AppText>
          ) : null}
          <AppText variant="caption" tone="muted" style={styles.mt8}>
            Per 100 g (or 100 ml): {show(product.per100g.kcal, 'kcal', r0)} · protein {show(product.per100g.protein, 'g')} · carbs{' '}
            {show(product.per100g.carbs, 'g')} · fat {show(product.per100g.fat, 'g')}
          </AppText>
          <View style={styles.mt12}>
            <TextField
              label="Amount (g or ml)"
              value={grams}
              onChangeText={setGrams}
              keyboardType="decimal-pad"
              error={grams ? error ?? undefined : undefined}
            />
          </View>
          <Preview per100g={product.per100g} grams={error ? null : g} />
          <Button label="Add to diary" icon="add" fullWidth loading={saving} disabled={!!error} onPress={add} style={styles.mt12} />
          <SourceLink text={`Product ${product.code} on Open Food Facts`} url={offProductUrl(product.code)} />
        </View>
      ) : null}

      {!product && recent.length > 0 ? (
        <View style={styles.mt12}>
          <AppText variant="overline" tone="muted">
            Recent on this phone
          </AppText>
          {recent.slice(0, 6).map((p) => (
            <Pressable
              key={p.code}
              onPress={() => {
                setCode(p.code);
                setProduct(p);
                setGrams('100');
                setLookupError(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Use ${p.name}`}
              style={({ pressed }) => [styles.recentRow, pressed && styles.pressed]}
            >
              <AppText variant="caption" style={styles.flex} numberOfLines={1}>
                {p.name}
                {p.brand ? ` · ${p.brand}` : ''}
              </AppText>
              <Ionicons name="chevron-forward" size={16} color={colors.border} />
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={[styles.attribution, styles.mt12]}>
        <AppText variant="caption" tone="subtle">
          {OFF_ATTRIBUTION}
        </AppText>
        <SourceLink text="openfoodfacts.org" url="https://world.openfoodfacts.org" />
        <SourceLink text="Open Database License (ODbL)" url={OFF_LICENCE_URL} />
      </View>
    </Card>
  );
}

/* Small pieces ---------------------------------------------------------- */

function Preview({ per100g, grams }: { per100g: Nutrients; grams: number | null }) {
  if (grams === null) return null;
  const n = nutrientsFor(per100g, grams);
  return (
    <View style={[styles.preview, styles.mt12]}>
      <StatusPill label={show(n.kcal, 'kcal', r0)} tone="primary" />
      <AppText variant="caption" tone="muted" style={styles.flex}>
        Protein {show(n.protein, 'g')} · Carbs {show(n.carbs, 'g')} · Fat {show(n.fat, 'g')}
      </AppText>
    </View>
  );
}

function SourceLink({ text, url }: { text: string; url: string }) {
  return (
    <Pressable onPress={() => Linking.openURL(url)} accessibilityRole="link" accessibilityLabel={text} style={styles.link}>
      <AppText variant="caption" tone="primary" style={styles.flexShrink}>
        {text}
      </AppText>
      <Ionicons name="open-outline" size={13} color={colors.primary} />
    </Pressable>
  );
}

function Chip({
  label,
  selected,
  onPress,
  icon,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      {icon ? <Ionicons name={icon} size={16} color={selected ? colors.primary : colors.textMuted} /> : null}
      <AppText variant="caption" tone={selected ? 'primary' : 'muted'} style={styles.bold}>
        {label}
      </AppText>
    </Pressable>
  );
}

function defaultMeal(): Meal {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }).format(new Date()),
  );
  if (hour < 11) return 'breakfast';
  if (hour < 16) return 'lunch';
  if (hour >= 19) return 'dinner';
  return 'snack';
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  pad: { padding: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  statRow: { flexDirection: 'row', gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: touch.min,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  mealTitle: { paddingHorizontal: space.lg, paddingTop: space.md },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: touch.min },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { opacity: 0.7 },
  iconButton: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  preview: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: space.sm, minHeight: 32 },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touch.min },
  attribution: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: space.md },
});
