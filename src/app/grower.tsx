import { supabase } from '@/lib/supabase';
import { getCatalog } from '@/lib/catalog';
import { confirmDestructive } from '@/lib/confirm';
import { getStrings, useT } from '@/lib/i18n';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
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
import type { Tone } from '@/ui';

// --- Grower logic below (types → deleteListing) is unchanged apart from a load-error flag. ---

type GrowerProfile = {
  id: string;
  user_id: string;
  display_name: string;
  bio: string | null;
  space_type: string;
  locality: string | null;
  city: string;
  pickup_address: string | null;
  pickup_area: string | null;
  pickup_pin: string | null;
  pickup_latitude: number | null;
  pickup_longitude: number | null;
  status: string;
  plants_grown: number;
  plants_sold: number;
};

type GrowerListing = {
  id: string;
  title: string;
  emoji: string;
  category: string;
  unit: string;
  price: number;
  quantity_available: number;
  locality: string | null;
  status: string;
  notes: string | null;
};

type GrowerEarning = {
  id: string;
  listing_id: string;
  order_id: string;
  quantity: number;
  gross_sale: number;
  status: string;
  paid_at: string | null;
  created_at: string;
};

/** Stored value and emoji. Labels come from t.grower.spaces. */
const SPACE_TYPES = [
  ['balcony', '🏡'],
  ['terrace', '🌤️'],
  ['rooftop', '🌿'],
  ['courtyard', '🌱'],
  ['garden', '🌳'],
  ['community_space', '🤝'],
];

/** Alert text in the current language (read at the time of the alert). */
const alerts = () => getStrings().grower.alerts;

export default function GrowerScreen() {
  const router = useRouter();
  const w = useT().grower;
  const spaceLabel = (value: string) => {
    const emoji = SPACE_TYPES.find((s) => s[0] === value)?.[1];
    const name = w.spaces[value] ?? value.replace(/_/g, ' ');
    return emoji ? `${emoji} ${name}` : name;
  };
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<GrowerProfile | null>(null);
  const [listings, setListings] = useState<GrowerListing[]>([]);
  const [earnings, setEarnings] = useState<GrowerEarning[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [locality, setLocality] = useState('');
  const [spaceType, setSpaceType] = useState('balcony');
  const [bio, setBio] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [pickupArea, setPickupArea] = useState('');
  const [pickupPin, setPickupPin] = useState('');

  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('piece');
  const [notes, setNotes] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [restockQuantities, setRestockQuantities] = useState<Record<string, string>>({});
  const [restockingListingId, setRestockingListingId] = useState<string | null>(null);

  const nurseryChoices = useMemo(
    () => getCatalog().filter(p => p.category === 'Nursery & Plants' && p.available).slice(0, 12),
    [],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      // A failed lookup (e.g. offline) is an error, not "signed out".
      if (userError && userError.name !== 'AuthSessionMissingError') throw userError;
      if (!user) {
        setUserId(null);
        setProfile(null);
        return;
      }
      setUserId(user.id);

      const { data: profileData, error: profileError } = await supabase
        .from('chalega_community_growers')
        .select('id, user_id, display_name, bio, space_type, locality, city, pickup_address, pickup_area, pickup_pin, pickup_latitude, pickup_longitude, status, plants_grown, plants_sold')
        .eq('user_id', user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (profileData) {
        const p = profileData as GrowerProfile;
        setProfile(p);
        setDisplayName(p.display_name);
        setLocality(p.locality ?? '');
        setSpaceType(p.space_type);
        setBio(p.bio ?? '');
        setPickupAddress(p.pickup_address ?? '');
        setPickupArea(p.pickup_area ?? p.locality ?? '');
        setPickupPin(p.pickup_pin ?? '');

        const { data: listingData, error: listingError } = await supabase
          .from('chalega_grower_listings')
          .select('id, title, emoji, category, unit, price, quantity_available, locality, status, notes')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });

        if (listingError) throw listingError;
        setListings((listingData ?? []) as GrowerListing[]);

        const { data: earningData, error: earningError } = await supabase
          .from('chalega_grower_earnings')
          .select('id, listing_id, order_id, quantity, gross_sale, status, paid_at, created_at')
          .eq('grower_id', p.id)
          .order('created_at', { ascending: false });

        if (earningError) throw earningError;
        setEarnings((earningData ?? []) as GrowerEarning[]);
      } else {
        setProfile(null);
        setListings([]);
        setEarnings([]);
        setDisplayName(user.user_metadata?.full_name ?? '');
        setPickupAddress('');
        setPickupArea('');
        setPickupPin('');
      }
    } catch (error) {
      console.log('Grower load error:', error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveGrower = async () => {
    if (!userId) {
      Alert.alert(alerts().signInTitle, alerts().signInBody);
      return;
    }
    if (!displayName.trim()) {
      Alert.alert(alerts().nameTitle, alerts().nameBody);
      return;
    }

    setSaving(true);
    const { error } = await supabase
      .from('chalega_community_growers')
      .upsert({
        user_id: userId,
        display_name: displayName.trim(),
        locality: locality.trim() || null,
        city: 'Kolkata',
        space_type: spaceType,
        bio: bio.trim() || null,
        pickup_address: pickupAddress.trim() || null,
        pickup_area: pickupArea.trim() || null,
        pickup_pin: pickupPin.trim() || null,
      }, { onConflict: 'user_id' });

    setSaving(false);

    if (error) {
      console.log('Grower profile error:', error);
      Alert.alert(alerts().joinFailed, error.message);
      return;
    }

    await load();
    Alert.alert(alerts().welcomeTitle, alerts().welcomeBody);
  };

  const grossSales = earnings.reduce((sum, item) => sum + Number(item.gross_sale || 0), 0);
  const paidEarnings = earnings.filter(item => item.status === 'paid').reduce((sum, item) => sum + Number(item.gross_sale || 0), 0);
  const eligibleEarnings = earnings.filter(item => item.status === 'eligible').reduce((sum, item) => sum + Number(item.gross_sale || 0), 0);
  const unitsSold = earnings.reduce((sum, item) => sum + Number(item.quantity || 0), 0);

  const addListing = async () => {
    if (!profile || !userId) return;
    if (!title.trim() || !price || !quantity) {
      Alert.alert(alerts().completeTitle, alerts().completeBody);
      return;
    }

    const numericPrice = Number(price);
    const numericQuantity = Number(quantity);
    if (!Number.isFinite(numericPrice) || numericPrice < 0 || !Number.isInteger(numericQuantity) || numericQuantity < 1) {
      Alert.alert(alerts().numbersTitle, alerts().numbersBody);
      return;
    }

    const selected = nurseryChoices.find(p => p.id === selectedProductId);
    setSaving(true);

    const { error } = await supabase.from('chalega_grower_listings').insert({
      user_id: userId,
      grower_id: profile.id,
      product_id: selected?.id ?? null,
      title: title.trim(),
      emoji: selected?.emoji ?? '🌱',
      category: selected?.category ?? 'Community Grown',
      unit: unit.trim() || 'piece',
      price: numericPrice,
      quantity_available: numericQuantity,
      grower_display_name: profile.display_name,
      locality: locality.trim() || profile.locality || null,
      notes: notes.trim() || null,
      fulfillment: 'chalega_pickup',
    });

    setSaving(false);

    if (error) {
      console.log('Grower listing error:', error);
      Alert.alert(alerts().listFailed, error.message);
      return;
    }

    setTitle('');
    setPrice('');
    setQuantity('');
    setNotes('');
    setSelectedProductId(null);
    await load();
    Alert.alert(alerts().submittedTitle, alerts().submittedBody);
  };

  const restockListing = async (listing: GrowerListing) => {
    const rawQuantity = restockQuantities[listing.id]?.trim() ?? '';
    const numericQuantity = Number(rawQuantity);

    if (
      !rawQuantity ||
      !Number.isInteger(numericQuantity) ||
      numericQuantity < 1 ||
      numericQuantity > 10000
    ) {
      Alert.alert(alerts().stockTitle, alerts().stockBody);
      return;
    }

    setRestockingListingId(listing.id);

    try {
      const { error } = await supabase.rpc(
        'set_my_community_listing_inventory',
        {
          p_listing_id: listing.id,
          p_quantity: numericQuantity,
        }
      );

      if (error) {
        Alert.alert(alerts().stockFailed, error.message);
        return;
      }

      setRestockQuantities(current => ({
        ...current,
        [listing.id]: '',
      }));

      await load();

      Alert.alert(alerts().stockSavedTitle, alerts().stockSavedBody);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : alerts().unexpected;

      Alert.alert(alerts().stockFailed, message);
    } finally {
      setRestockingListingId(null);
    }
  };

  const pauseListing = async (listing: GrowerListing) => {
    if (listing.status === 'sold_out') {
      Alert.alert(alerts().soldOutTitle, alerts().soldOutBody);
      return;
    }

    if (!['approved', 'pending', 'paused'].includes(listing.status)) {
      Alert.alert(alerts().cantChangeTitle, alerts().cantChangeBody);
      return;
    }

    const nextStatus = listing.status === 'paused' ? 'pending' : 'paused';
    const { error } = await supabase
      .from('chalega_grower_listings')
      .update({ status: nextStatus })
      .eq('id', listing.id)
      .eq('user_id', userId);

    if (error) {
      Alert.alert(alerts().updateFailed, error.message);
      return;
    }

    await load();

    if (nextStatus === 'pending') {
      Alert.alert(alerts().reviewTitle, alerts().reviewBody);
    }
  };

  const deleteListing = async (listing: GrowerListing) => {
    const { error } = await supabase
      .from('chalega_grower_listings')
      .delete()
      .eq('id', listing.id)
      .eq('user_id', userId);

    if (error) {
      Alert.alert(alerts().removeFailed, error.message);
      return;
    }
    await load();
  };

  /* ---------------------------------------------------------------- */
  /* UI — presentation only.                                          */
  /* ---------------------------------------------------------------- */

  // Removing a listing is permanent, so ask first (the delete itself is unchanged).
  // confirmDestructive uses the browser's confirm on web.
  const confirmDelete = (listing: GrowerListing) => {
    const a = alerts();
    confirmDestructive({
      title: a.removeTitle,
      message: a.removeBody(listing.title),
      confirmLabel: getStrings().grower.remove,
      onConfirm: () => void deleteListing(listing),
    });
  };

  const statusInfo = (status: string): { label: string; tone: Tone } => {
    const label = w.status[status] ?? status.replace(/_/g, ' ');
    switch (status) {
      case 'approved':
        return { label, tone: 'success' };
      case 'pending':
        return { label, tone: 'warning' };
      case 'sold_out':
      case 'rejected':
        return { label, tone: 'danger' };
      default:
        return { label, tone: 'neutral' };
    }
  };

  const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/garden" />;

  if (loading && !profile && !loadError) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState
            title={w.loadError}
            message={w.loadErrorBody}
            onRetry={load}
          />
        </Card>
      </Screen>
    );
  }

  if (!userId) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="leaf-outline"
            title={w.signInTitle}
            message={w.signInBody}
            actionLabel={w.signInAction}
            onAction={() => router.replace('/auth')}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      {/* How it works */}
      <Card variant="hero" style={styles.hero}>
        <AppText variant="subheading" tone="onDark">
          {w.heroTitle}
        </AppText>
        <AppText variant="caption" tone="onDarkMuted" style={styles.mt4}>
          {w.heroBody}
        </AppText>
        <View style={styles.loop}>
          {[
            ['leaf', w.loop.grow],
            ['pricetag', w.loop.list],
            ['cart', w.loop.order],
            ['bicycle', w.loop.collect],
            ['cash', w.loop.earn],
          ].map(([icon, label], i) => (
            <View key={label} style={styles.loopStep}>
              <View style={styles.loopIcon}>
                <Ionicons name={icon as React.ComponentProps<typeof Ionicons>['name']} size={16} color={palette.midnight} />
              </View>
              <AppText variant="caption" tone="onDarkMuted" align="center" numberOfLines={1}>
                {label}
              </AppText>
              {i < 4 ? null : null}
            </View>
          ))}
        </View>
      </Card>

      {!profile ? (
        /* ---------------- Join ---------------- */
        <>
          <SectionHeader title={w.joinSection} />
          <Card>
            <AppText variant="caption" tone="muted" style={styles.mb16}>
              {w.joinNote}
            </AppText>
            <TextField label={w.growerName} value={displayName} onChangeText={setDisplayName} placeholder={w.growerNamePh} />
            <TextField label={w.locality} value={locality} onChangeText={setLocality} placeholder={w.localityPh} />
            <TextField label={w.pickupAddress} value={pickupAddress} onChangeText={setPickupAddress} placeholder={w.pickupAddressPh} />
            <View style={styles.twoCol}>
              <View style={styles.flex}>
                <TextField label={w.pickupArea} value={pickupArea} onChangeText={setPickupArea} placeholder={w.localityPh} />
              </View>
              <View style={styles.pinCol}>
                <TextField label={w.pin} value={pickupPin} onChangeText={setPickupPin} keyboardType="number-pad" maxLength={6} placeholder="700014" />
              </View>
            </View>

            <AppText variant="caption" style={styles.label}>
              {w.spaceLabel}
            </AppText>
            <View style={styles.chips}>
              {SPACE_TYPES.map(([value]) => {
                const selected = spaceType === value;
                return (
                  <Pressable
                    key={value}
                    onPress={() => setSpaceType(value)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    aria-checked={selected}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <AppText variant="caption" style={[styles.bold, { color: selected ? colors.primary : colors.text }]}>
                      {spaceLabel(value)}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>

            <TextField label={w.story} value={bio} onChangeText={setBio} placeholder={w.storyPh} multiline />
            <Button label={saving ? w.joining : w.join} icon="leaf" loading={saving} disabled={saving} fullWidth onPress={saveGrower} />
          </Card>
        </>
      ) : (
        /* ---------------- Grower dashboard ---------------- */
        <>
          <Card style={styles.mt16}>
            <View style={styles.row}>
              <View style={styles.avatar}>
                <Ionicons name="person" size={22} color={colors.success} />
              </View>
              <View style={styles.flex}>
                <AppText variant="subheading">{profile.display_name}</AppText>
                <AppText variant="caption" tone="muted">
                  {profile.locality || w.kolkata} · {spaceLabel(profile.space_type)}
                </AppText>
              </View>
              <StatusPill label={w.profileStatus[profile.status] ?? profile.status.replace(/_/g, ' ')} tone={profile.status === 'approved' || profile.status === 'active' ? 'success' : 'neutral'} />
            </View>
          </Card>

          {/* Earnings */}
          <SectionHeader title={w.salesSection} />
          <View style={styles.statGrid}>
            <Money label={w.gross} value={rupees(grossSales)} />
            <Money label={w.paid} value={rupees(paidEarnings)} tone="success" />
            <Money label={w.ready} value={rupees(eligibleEarnings)} tone="points" />
            <Money label={w.units} value={String(unitsSold)} />
          </View>

          {/* Listings */}
          <SectionHeader title={w.listingsSection} />
          {listings.length === 0 ? (
            <Card>
              <EmptyState
                icon="flower-outline"
                title={w.firstTitle}
                message={w.firstBody}
              />
            </Card>
          ) : (
            <View style={styles.list}>
              {listings.map((listing) => {
                const st = statusInfo(listing.status);
                const busy = restockingListingId === listing.id;
                return (
                  <Card key={listing.id}>
                    <View style={styles.row}>
                      <View style={styles.art}>
                        <AppText style={styles.emoji}>{listing.emoji}</AppText>
                      </View>
                      <View style={styles.flex}>
                        <AppText variant="subheading" numberOfLines={1}>
                          {listing.title}
                        </AppText>
                        <AppText variant="caption" tone="muted">
                          {w.priceLine(rupees(Number(listing.price)), listing.unit, listing.quantity_available)}
                        </AppText>
                      </View>
                    </View>
                    <View style={styles.mt8}>
                      <StatusPill label={st.label} tone={st.tone} />
                    </View>

                    {listing.status === 'sold_out' ? (
                      <View style={styles.restock}>
                        <TextField
                          label={w.restockLabel}
                          value={restockQuantities[listing.id] ?? ''}
                          onChangeText={(value) => setRestockQuantities((current) => ({ ...current, [listing.id]: value }))}
                          keyboardType="number-pad"
                          placeholder={w.restockPh}
                          editable={!busy}
                          hint={w.restockHint}
                        />
                        <Button label={busy ? w.saving : w.updateStock} size="sm" loading={busy} disabled={busy} onPress={() => restockListing(listing)} />
                      </View>
                    ) : null}

                    <View style={styles.actions}>
                      {['approved', 'pending', 'paused'].includes(listing.status) ? (
                        <Button
                          label={listing.status === 'paused' ? w.resume : w.pause}
                          size="sm"
                          variant="secondary"
                          icon={listing.status === 'paused' ? 'play' : 'pause'}
                          onPress={() => pauseListing(listing)}
                        />
                      ) : (
                        <View />
                      )}
                      <Button label={w.remove} size="sm" variant="ghost" icon="trash-outline" onPress={() => confirmDelete(listing)} />
                    </View>
                  </Card>
                );
              })}
            </View>
          )}

          {/* New listing */}
          <SectionHeader title={w.newSection} />
          <Card>
            <AppText variant="caption" tone="muted" style={styles.mb16}>
              {w.newNote}
            </AppText>
            <AppText variant="caption" style={styles.label}>
              {w.quickStart}
            </AppText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.hScroll} contentContainerStyle={styles.hContent}>
              {nurseryChoices.map((product) => {
                const selected = selectedProductId === product.id;
                return (
                  <Pressable
                    key={product.id}
                    onPress={() => {
                      setSelectedProductId(product.id);
                      setTitle(product.name);
                      setPrice(String(product.price));
                      setUnit(product.unit);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[styles.quick, selected && styles.chipSelected]}
                  >
                    <AppText style={styles.quickEmoji}>{product.emoji}</AppText>
                    <AppText variant="caption" numberOfLines={1} style={styles.bold}>
                      {product.name}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
            <TextField label={w.whatLabel} value={title} onChangeText={setTitle} placeholder={w.whatPh} />
            <View style={styles.twoCol}>
              <View style={styles.flex}>
                <TextField label={w.priceLabel} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="89" />
              </View>
              <View style={styles.flex}>
                <TextField label={w.quantity} value={quantity} onChangeText={setQuantity} keyboardType="number-pad" placeholder="10" />
              </View>
            </View>
            <TextField label={w.unit} value={unit} onChangeText={setUnit} placeholder={w.unitPh} />
            <TextField label={w.notes} value={notes} onChangeText={setNotes} placeholder={w.notesPh} multiline />
            <Button label={saving ? w.submitting : w.submit} icon="send" loading={saving} disabled={saving} fullWidth onPress={addListing} />
          </Card>

          {/* Pickup */}
          <SectionHeader title={w.pickupSection} />
          <Card>
            <AppText variant="caption" tone="muted" style={styles.mb16}>
              {w.pickupNote}
            </AppText>
            <TextField label={w.pickupAddress} value={pickupAddress} onChangeText={setPickupAddress} placeholder={w.pickupFullPh} />
            <View style={styles.twoCol}>
              <View style={styles.flex}>
                <TextField label={w.areaLocality} value={pickupArea} onChangeText={setPickupArea} placeholder={w.areaPh} />
              </View>
              <View style={styles.pinCol}>
                <TextField label={w.pin} value={pickupPin} onChangeText={setPickupPin} keyboardType="number-pad" maxLength={6} placeholder="700014" />
              </View>
            </View>
            <Button label={saving ? w.saving : w.savePickup} variant="secondary" loading={saving} disabled={saving} fullWidth onPress={saveGrower} />
          </Card>
        </>
      )}

      <Card padded={false} style={styles.mt16}>
        <ListRow icon="basket" tone="success" title={w.marketRow} subtitle={w.marketRowSub} onPress={() => router.push('/community-market')} />
      </Card>
    </Screen>
  );
}

function Money({ label, value, tone }: { label: string; value: string; tone?: 'success' | 'points' }) {
  return (
    <View style={styles.money}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="metricSm" tone={tone ?? 'default'} style={styles.tabular} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt16: { marginTop: space.lg },
  mb16: { marginBottom: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  hero: { padding: space.lg, borderRadius: radius.xl },
  loop: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.lg, gap: space.xs },
  loopStep: { flex: 1, alignItems: 'center', gap: 4 },
  loopIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: palette.limeBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontWeight: '700', color: colors.text, marginBottom: space.sm },
  twoCol: { flexDirection: 'row', gap: space.md },
  pinCol: { width: 110 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg },
  chip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primarySoft },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  money: {
    width: '48%',
    flexGrow: 1,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 2,
  },
  list: { gap: space.md },
  art: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 26, lineHeight: 32 },
  restock: {
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: space.md,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  hScroll: { marginHorizontal: -space.lg, marginBottom: space.lg },
  hContent: { paddingHorizontal: space.lg, gap: space.sm },
  quick: {
    width: 96,
    alignItems: 'center',
    gap: 4,
    padding: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  quickEmoji: { fontSize: 24, lineHeight: 30 },
});
