/**
 * Admin: festival walks. Add a seasonal walk and its spots. A spot is best
 * placed while standing at it ("Use my location"); the seeded spots are
 * approximate and can be moved the same way.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { notify } from '@/components/admin/adminDialogs';
import { AdminIntro, SoftEmpty } from '@/components/admin/AdminParts';
import { getStrings, useT } from '@/lib/i18n';
import { shortDate } from '@/services/communityDayService';
import {
  adminListFestivalWalks,
  adminSaveFestivalSpot,
  adminSaveFestivalWalk,
  hereNow,
  type AdminFestivalSpot,
  type AdminFestivalWalk,
} from '@/services/festivalWalkService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, StatusPill, TextField, colors, space } from '@/ui';

const afw = () => getStrings().adminFestivalWalks;
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

type WalkForm = {
  id: string | null;
  title: string;
  description: string;
  emoji: string;
  startsOn: string;
  endsOn: string;
  minVisits: string;
  perDay: boolean;
  points: string;
  active: boolean;
};
type SpotForm = { id: string | null; walkId: string; name: string; note: string; lat: string; lng: string; radius: string; active: boolean };

const NEW_WALK: WalkForm = { id: null, title: '', description: '', emoji: '🪔', startsOn: '', endsOn: '', minVisits: '3', perDay: false, points: '75', active: true };

export default function AdminFestivalWalks() {
  const w = useT().adminFestivalWalks;
  const [walks, setWalks] = useState<AdminFestivalWalk[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [walkForm, setWalkForm] = useState<WalkForm | null>(null);
  const [spotForm, setSpotForm] = useState<SpotForm | null>(null);
  const [formError, setFormError] = useState('');
  const [working, setWorking] = useState('');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      setWalks(await adminListFestivalWalks());
    } catch (e) {
      setError(errorMessage(e, afw().loadFailed));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveWalk = async (f: WalkForm) => {
    setFormError('');
    const minVisits = Number(f.minVisits);
    const points = Number(f.points);
    if (f.title.trim().length < 3) return setFormError(afw().titleError);
    if (!isDate(f.startsOn.trim()) || !isDate(f.endsOn.trim()) || f.endsOn.trim() < f.startsOn.trim()) return setFormError(afw().dateError);
    if (!Number.isInteger(minVisits) || minVisits < 1 || minVisits > 30) return setFormError(afw().visitsError);
    if (!Number.isInteger(points) || points < 0 || points > 1000) return setFormError(afw().pointsError);
    try {
      setWorking('walk');
      await adminSaveFestivalWalk(f.id, {
        title: f.title.trim(),
        description: f.description.trim(),
        emoji: f.emoji.trim(),
        startsOn: f.startsOn.trim(),
        endsOn: f.endsOn.trim(),
        minVisits,
        perDay: f.perDay,
        points,
        active: f.active,
      });
      setWalkForm(null);
      await load();
      notify(afw().saved);
    } catch (e) {
      setFormError(errorMessage(e, afw().saveFailed));
    } finally {
      setWorking('');
    }
  };

  const saveSpot = async (f: SpotForm) => {
    setFormError('');
    const lat = Number(f.lat);
    const lng = Number(f.lng);
    const radius = Number(f.radius);
    if (f.name.trim().length < 2) return setFormError(afw().nameError);
    if (!(lat >= 21 && lat <= 24 && lng >= 87 && lng <= 90)) return setFormError(afw().placeError);
    if (!Number.isInteger(radius) || radius < 30 || radius > 1000) return setFormError(afw().radiusError);
    try {
      setWorking('spot');
      await adminSaveFestivalSpot(f.id, f.walkId, { name: f.name.trim(), note: f.note.trim(), latitude: lat, longitude: lng, radiusM: radius, active: f.active });
      setSpotForm(null);
      await load();
      notify(afw().saved);
    } catch (e) {
      setFormError(errorMessage(e, afw().saveFailed));
    } finally {
      setWorking('');
    }
  };

  const placeHere = async () => {
    setWorking('here');
    const here = await hereNow();
    setWorking('');
    if (!here) return notify(afw().noLocation);
    setSpotForm((f) => (f ? { ...f, lat: here.lat.toFixed(6), lng: here.lng.toFixed(6) } : f));
    notify(afw().hereSet(Math.round(here.accuracy)));
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (walkForm) {
    const set = (p: Partial<WalkForm>) => setWalkForm((f) => (f ? { ...f, ...p } : f));
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <AdminIntro eyebrow={w.eyebrow} title={walkForm.id ? w.editWalk : w.newWalk} subtitle={w.walkFormSub} />
        <Card>
          <TextField label={w.titleLabel} value={walkForm.title} onChangeText={(v) => set({ title: v })} maxLength={80} placeholder="Durga Puja pandal walk" />
          <TextField label={w.emojiLabel} value={walkForm.emoji} onChangeText={(v) => set({ emoji: v })} maxLength={8} />
          <TextField label={w.descriptionLabel} value={walkForm.description} onChangeText={(v) => set({ description: v })} maxLength={400} multiline />
          <TextField label={w.startsLabel} value={walkForm.startsOn} onChangeText={(v) => set({ startsOn: v })} placeholder="2027-10-14" />
          <TextField label={w.endsLabel} value={walkForm.endsOn} onChangeText={(v) => set({ endsOn: v })} placeholder="2027-10-19" />
          <TextField label={w.visitsLabel} value={walkForm.minVisits} onChangeText={(v) => set({ minVisits: v })} keyboardType="number-pad" hint={w.visitsHint} />
          <TextField label={w.pointsLabel} value={walkForm.points} onChangeText={(v) => set({ points: v })} keyboardType="number-pad" />
          <View style={styles.actions}>
            <Button label={walkForm.perDay ? w.perDayOn : w.perDayOff} size="sm" variant="secondary" onPress={() => set({ perDay: !walkForm.perDay })} />
            <Button label={walkForm.active ? w.activeOn : w.activeOff} size="sm" variant="secondary" onPress={() => set({ active: !walkForm.active })} />
          </View>
          {formError ? <AppText tone="danger">{formError}</AppText> : null}
          <View style={styles.actions}>
            <Button label={w.save} loading={working === 'walk'} onPress={() => saveWalk(walkForm)} />
            <Button label={w.cancel} variant="ghost" onPress={() => setWalkForm(null)} />
          </View>
        </Card>
      </Screen>
    );
  }

  if (spotForm) {
    const set = (p: Partial<SpotForm>) => setSpotForm((f) => (f ? { ...f, ...p } : f));
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <AdminIntro eyebrow={w.eyebrow} title={spotForm.id ? w.editSpot : w.newSpot} subtitle={w.spotFormSub} />
        <Card>
          <TextField label={w.nameLabel} value={spotForm.name} onChangeText={(v) => set({ name: v })} maxLength={80} placeholder="Mohammad Ali Park" />
          <TextField label={w.noteLabel} value={spotForm.note} onChangeText={(v) => set({ note: v })} maxLength={200} />
          <Button label={w.useHere} icon="locate" variant="secondary" loading={working === 'here'} onPress={placeHere} />
          <TextField label={w.latLabel} value={spotForm.lat} onChangeText={(v) => set({ lat: v })} keyboardType="decimal-pad" />
          <TextField label={w.lngLabel} value={spotForm.lng} onChangeText={(v) => set({ lng: v })} keyboardType="decimal-pad" />
          <TextField label={w.radiusLabel} value={spotForm.radius} onChangeText={(v) => set({ radius: v })} keyboardType="number-pad" hint={w.radiusHint} />
          <Button label={spotForm.active ? w.activeOn : w.activeOff} size="sm" variant="secondary" onPress={() => set({ active: !spotForm.active })} />
          {formError ? <AppText tone="danger">{formError}</AppText> : null}
          <View style={styles.actions}>
            <Button label={w.save} loading={working === 'spot'} onPress={() => saveSpot(spotForm)} />
            <Button label={w.cancel} variant="ghost" onPress={() => setSpotForm(null)} />
          </View>
        </Card>
      </Screen>
    );
  }

  const editSpot = (walkId: string, s: AdminFestivalSpot) => {
    setFormError('');
    setSpotForm({ id: s.id, walkId, name: s.name, note: s.note, lat: String(s.latitude), lng: String(s.longitude), radius: String(s.radiusM), active: s.active });
  };

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <AdminIntro eyebrow={w.eyebrow} title={w.title} subtitle={w.intro} />
      <Button
        label={w.addWalk}
        icon="add-circle"
        onPress={() => {
          setFormError('');
          setWalkForm(NEW_WALK);
        }}
      />
      <View style={styles.mt}>
        {error ? (
          <Card>
            <ErrorState title={w.loadFailed} message={error} onRetry={load} />
          </Card>
        ) : walks.length === 0 ? (
          <SoftEmpty text={w.empty} />
        ) : (
          walks.map((f) => (
            <Card key={f.id} style={styles.card}>
              <View style={styles.row}>
                <AppText variant="bodyStrong" style={styles.flex}>{`${f.emoji} ${f.title}`}</AppText>
                <StatusPill label={f.active ? w.activeOn : w.activeOff} tone={f.active ? 'success' : 'neutral'} />
              </View>
              <AppText variant="caption" tone="muted">
                {`${shortDate(f.startsOn)} – ${shortDate(f.endsOn)} · ${w.summary(f.minVisits, f.perDay, f.points)}`}
              </AppText>
              <AppText variant="caption" tone="muted">
                {w.counts(f.walkers, f.finishedCount)}
              </AppText>
              {f.spots.map((s) => (
                <View key={s.id} style={[styles.row, styles.spot]}>
                  <View style={styles.flex}>
                    <AppText>{s.name}</AppText>
                    <AppText variant="caption" tone="muted">
                      {w.spotLine(s.radiusM, s.checkins, s.active)}
                    </AppText>
                  </View>
                  <Button label={w.edit} size="sm" variant="ghost" onPress={() => editSpot(f.id, s)} />
                </View>
              ))}
              <View style={styles.actions}>
                <Button
                  label={w.editWalk}
                  size="sm"
                  variant="secondary"
                  onPress={() => {
                    setFormError('');
                    setWalkForm({
                      id: f.id,
                      title: f.title,
                      description: f.description,
                      emoji: f.emoji,
                      startsOn: f.startsOn,
                      endsOn: f.endsOn,
                      minVisits: String(f.minVisits),
                      perDay: f.perDay,
                      points: String(f.points),
                      active: f.active,
                    });
                  }}
                />
                <Button
                  label={w.addSpot}
                  size="sm"
                  icon="add"
                  onPress={() => {
                    setFormError('');
                    setSpotForm({ id: null, walkId: f.id, name: '', note: '', lat: '', lng: '', radius: '150', active: true });
                  }}
                />
              </View>
            </Card>
          ))
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  mt: { marginTop: space.lg },
  card: { gap: space.sm, marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  spot: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
});
