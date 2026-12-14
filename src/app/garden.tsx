import { supabase } from '@/lib/supabase';
import { FEATURES } from '@/lib/features';
import { getCatalog } from '@/lib/catalog';
import { confirmDestructive } from '@/lib/confirm';
import { getStrings, useT } from '@/lib/i18n';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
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
  Stat,
  StatusPill,
  TextField,
  colors,
  radius,
  space,
} from '@/ui';

type GardenPlant = {
  id: string;
  product_id: string;
  plant_name: string;
  emoji: string;
  nickname: string | null;
  planted_date: string;
  last_watered_at: string | null;
  status: 'planned' | 'growing' | 'flowering' | 'harvested' | 'archived';
};

const todayKey = () => new Date().toISOString().slice(0, 10);

const daysSince = (date: string) => {
  const start = new Date(`${date}T00:00:00`).getTime();
  const now = new Date(`${todayKey()}T00:00:00`).getTime();
  return Math.max(0, Math.floor((now - start) / 86400000));
};

export default function GardenScreen() {
  const router = useRouter();
  const w = useT().myGarden;
  const params = useLocalSearchParams<{ addProductId?: string }>();
  const [plants, setPlants] = useState<GardenPlant[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [nickname, setNickname] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busyPlantId, setBusyPlantId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(
    typeof params.addProductId === 'string' ? params.addProductId : null,
  );

  const loadGarden = useCallback(async () => {
    setLoadError(false);
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      // A failed lookup (e.g. offline) is an error, not "signed out".
      if (userError && userError.name !== 'AuthSessionMissingError') throw userError;
      if (!user) {
        setPlants([]);
        return;
      }

      const { data, error } = await supabase
        .from('chalega_garden_plants')
        .select('id, product_id, plant_name, emoji, nickname, planted_date, last_watered_at, status')
        .eq('user_id', user.id)
        .neq('status', 'archived')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setPlants((data ?? []) as GardenPlant[]);
    } catch (error) {
      console.log('Could not load My Garden:', error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const addPlant = useCallback(
    async (productId: string) => {
      const product = getCatalog().find((item) => item.id === productId);
      if (!product || !['Nursery & Plants'].includes(product.category)) {
        return;
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        Alert.alert(getStrings().myGarden.signInTitle, getStrings().myGarden.signInBody);
        return;
      }

      setAdding(true);
      const { error } = await supabase.from('chalega_garden_plants').insert({
        user_id: user.id,
        product_id: product.id,
        plant_name: product.name,
        emoji: product.emoji,
        nickname: nickname.trim() || null,
        planted_date: todayKey(),
        status: 'growing',
      });
      setAdding(false);

      if (error) {
        console.log('Could not add garden plant:', error);
        Alert.alert(getStrings().myGarden.addFailed, getStrings().myGarden.tryAgain);
        return;
      }

      setNickname('');
      setShowAdd(false);
      setSelectedProductId(null);
      await loadGarden();
    },
    [loadGarden, nickname],
  );

  useEffect(() => {
    loadGarden();
  }, [loadGarden]);

  useEffect(() => {
    if (params.addProductId) {
      setSelectedProductId(params.addProductId);
      setShowAdd(true);
    }
  }, [params.addProductId]);

  const availablePlants = useMemo(
    () => getCatalog().filter((item) => item.category === 'Nursery & Plants' && item.available),
    [],
  );

  const waterPlant = async (plant: GardenPlant) => {
    setBusyPlantId(plant.id);
    const { error } = await supabase
      .from('chalega_garden_plants')
      .update({ last_watered_at: new Date().toISOString() })
      .eq('id', plant.id);
    setBusyPlantId(null);

    if (error) {
      Alert.alert(getStrings().myGarden.updateFailed, getStrings().myGarden.tryAgain);
      return;
    }
    await loadGarden();
  };

  const archivePlant = async (plant: GardenPlant) => {
    const doArchive = async () => {
      setBusyPlantId(plant.id);
      const { error } = await supabase
        .from('chalega_garden_plants')
        .update({ status: 'archived' })
        .eq('id', plant.id);
      setBusyPlantId(null);
      if (error) {
        Alert.alert(getStrings().myGarden.removeFailed, getStrings().myGarden.tryAgain);
        return;
      }
      await loadGarden();
    };

    // confirmDestructive uses the browser's confirm on web.
    const s = getStrings().myGarden;
    confirmDestructive({
      title: s.removeTitle,
      message: s.removeBody,
      confirmLabel: s.remove,
      onConfirm: () => void doArchive(),
    });
  };

  const gardenCount = plants.length;
  const growingCount = plants.filter((item) => item.status === 'growing').length;
  const wateredToday = plants.filter((item) => item.last_watered_at?.slice(0, 10) === todayKey()).length;

  const choices = availablePlants.filter(
    (product) => !selectedProductId || product.id === selectedProductId,
  );

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title={w.title} subtitle="GardenVerse" fallbackHref="/" />}
    >
      <AppText tone="muted" style={styles.intro}>
        {w.intro}
      </AppText>

      <View style={styles.statRow}>
        <Stat label={w.plants} icon="leaf" tone="success" value={loading || loadError ? '—' : String(gardenCount)} />
        <Stat label={w.growing} icon="trending-up" tone="primary" value={loading || loadError ? '—' : String(growingCount)} />
        <Stat label={w.watered} icon="water" tone="info" value={loading || loadError ? '—' : String(wateredToday)} hint={w.today} />
      </View>

      {/* Add plant */}
      {showAdd ? (
        <Card style={styles.mt16}>
          <View style={styles.rowBetween}>
            <AppText variant="subheading">{w.addTitle}</AppText>
            <Pressable
              onPress={() => {
                setShowAdd(false);
                setSelectedProductId(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={w.close}
              hitSlop={10}
            >
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </Pressable>
          </View>

          <View style={styles.choices}>
            {choices.map((product) => {
              const selected = selectedProductId === product.id;
              return (
                <Pressable
                  key={product.id}
                  onPress={() => setSelectedProductId(product.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  aria-checked={selected}
                  style={({ pressed }) => [
                    styles.choice,
                    selected && styles.choiceSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <AppText style={styles.choiceEmoji}>{product.emoji}</AppText>
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong">{product.name}</AppText>
                    <AppText variant="caption" tone="muted">
                      {w.choosePrice(product.price.toLocaleString('en-IN'), product.unit)}
                    </AppText>
                  </View>
                  {selected ? (
                    <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          {selectedProductId ? (
            <Button
              label={w.chooseOther}
              variant="ghost"
              size="sm"
              onPress={() => setSelectedProductId(null)}
              style={styles.changeBtn}
            />
          ) : null}

          <TextField
            label={w.nameLabel}
            value={nickname}
            onChangeText={setNickname}
            placeholder={w.namePlaceholder}
            maxLength={40}
          />

          <Button
            label={w.addButton}
            icon="add"
            fullWidth
            loading={adding}
            disabled={!selectedProductId || adding}
            onPress={() => selectedProductId && addPlant(selectedProductId)}
          />
        </Card>
      ) : (
        <Card style={styles.mt16}>
          <AppText variant="overline" tone="success">
            {w.mission}
          </AppText>
          <AppText variant="subheading" style={styles.mt4}>
            {w.missionTitle}
          </AppText>
          <AppText variant="caption" tone="muted" style={styles.mt4}>
            {w.missionBody}
          </AppText>
          <Button label={w.addTitle} icon="add" fullWidth onPress={() => setShowAdd(true)} style={styles.mt12} />
        </Card>
      )}

      {/* Plants */}
      <SectionHeader title={w.yourPlants} />
      {loading ? (
        <Card>
          <LoadingState label={w.loading} />
        </Card>
      ) : loadError ? (
        <Card>
          <ErrorState
            title={w.loadError}
            message={w.loadErrorBody}
            onRetry={() => {
              setLoading(true);
              loadGarden();
            }}
          />
        </Card>
      ) : plants.length === 0 ? (
        <Card>
          <EmptyState
            icon="leaf-outline"
            title={w.emptyTitle}
            message={w.emptyBody}
            actionLabel={showAdd ? undefined : w.addFirst}
            onAction={showAdd ? undefined : () => setShowAdd(true)}
          />
        </Card>
      ) : (
        <View style={styles.list}>
          {plants.map((plant) => {
            const watered = plant.last_watered_at?.slice(0, 10) === todayKey();
            const days = daysSince(plant.planted_date);
            const busy = busyPlantId === plant.id;
            return (
              <Card key={plant.id}>
                <View style={styles.row}>
                  <View style={styles.plantArt}>
                    <AppText style={styles.plantEmoji}>{plant.emoji}</AppText>
                  </View>
                  <View style={styles.flex}>
                    <AppText variant="subheading" numberOfLines={1}>
                      {plant.nickname || plant.plant_name}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {plant.nickname ? plant.plant_name : w.yourPlant}
                    </AppText>
                    <AppText variant="caption" tone="success" style={styles.mt4}>
                      {w.growingFor(days)}
                    </AppText>
                  </View>
                  {watered ? <StatusPill label={w.watered} tone="info" icon="water" /> : null}
                </View>
                <View style={[styles.rowBetween, styles.mt12]}>
                  <Button
                    label={watered ? w.wateredToday : w.logWatering}
                    icon="water"
                    size="sm"
                    variant={watered ? 'secondary' : 'primary'}
                    loading={busy}
                    disabled={busy}
                    onPress={() => waterPlant(plant)}
                  />
                  <Button
                    label={w.remove}
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onPress={() => archivePlant(plant)}
                  />
                </View>
              </Card>
            );
          })}
        </View>
      )}

      {/* More GardenVerse */}
      <SectionHeader title={w.further} />
      <Card padded={false}>
        <ListRow
          icon="school"
          tone="primary"
          title={w.learn}
          subtitle={w.learnSub}
          onPress={() => router.push('/garden-learn')}
        />
        {FEATURES.shopping ? (
          <>
            <ListRow
              divider
              icon="storefront"
              tone="success"
              title={w.grower}
              subtitle={w.growerSub}
              onPress={() => router.push('/grower')}
            />
            <ListRow
              divider
              icon="basket"
              tone="success"
              title={w.market}
              subtitle={w.marketSub}
              onPress={() => router.push('/community-market')}
            />
            <ListRow
              divider
              icon="bag-handle"
              tone="neutral"
              title={w.shop}
              subtitle={w.shopSub}
              onPress={() => router.push('/shop')}
            />
          </>
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.75 },
  mt4: { marginTop: space.xs },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  intro: { marginBottom: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  statRow: { flexDirection: 'row', gap: space.sm },
  choices: { gap: space.sm, marginTop: space.md, marginBottom: space.md },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  choiceSelected: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primarySoft },
  choiceEmoji: { fontSize: 26, lineHeight: 32 },
  changeBtn: { marginTop: space.xs, marginBottom: space.md },
  list: { gap: space.md },
  plantArt: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plantEmoji: { fontSize: 28, lineHeight: 34 },
});
