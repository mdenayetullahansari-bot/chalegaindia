/**
 * Admin: pilot maidans. Stand in the middle of a maidan and tap "Use my
 * location here", then set its radius and the length of one lap.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { notify } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles } from '@/components/admin/AdminParts';
import { getStrings, useT } from '@/lib/i18n';
import { adminListWalkPlaces, adminSaveWalkPlace, type AdminWalkPlace } from '@/services/maidanService';
import { errorMessage } from '@/services/skillsService';
import { currentPosition } from '@/services/walkRecorder';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, TextField, space } from '@/ui';

const aw = () => getStrings().adminWalkPlaces;

type Form = {
  id: string | null;
  name: string;
  area: string;
  latitude: string;
  longitude: string;
  radius: string;
  lap: string;
  active: boolean;
};

const EMPTY: Form = { id: null, name: '', area: '', latitude: '', longitude: '', radius: '150', lap: '800', active: true };

const fromPlace = (p: AdminWalkPlace): Form => ({
  id: p.id,
  name: p.name,
  area: p.area,
  latitude: String(p.latitude),
  longitude: String(p.longitude),
  radius: String(p.radiusM),
  lap: String(p.lapM),
  active: p.active,
});

export default function AdminWalkPlaces() {
  const w = useT().adminWalkPlaces;
  const [places, setPlaces] = useState<AdminWalkPlace[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      setPlaces(await adminListWalkPlaces());
    } catch (e) {
      setError(errorMessage(e, aw().loadFailed));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));

  const useHere = async () => {
    setLocating(true);
    const pos = await currentPosition();
    setLocating(false);
    if (!pos) return setFormError(aw().noLocation);
    set({ latitude: pos.lat.toFixed(6), longitude: pos.lng.toFixed(6) });
  };

  const save = async (next: Form) => {
    setFormError('');
    const lat = Number(next.latitude);
    const lng = Number(next.longitude);
    const radius = Number(next.radius);
    const lap = Number(next.lap);
    if (!next.name.trim()) return setFormError(aw().nameRequired);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 21 || lat > 24 || lng < 87 || lng > 90) {
      return setFormError(aw().locationError);
    }
    if (!Number.isInteger(radius) || radius < 30 || radius > 1000) return setFormError(aw().radiusError);
    if (!Number.isInteger(lap) || lap < 100 || lap > 5000) return setFormError(aw().lapError);
    try {
      setSaving(true);
      await adminSaveWalkPlace(next.id, {
        name: next.name,
        area: next.area,
        latitude: lat,
        longitude: lng,
        radiusM: radius,
        lapM: lap,
        active: next.active,
      });
      setForm(null);
      await load();
      notify(aw().saved);
    } catch (e) {
      setFormError(errorMessage(e, aw().saveFailed));
    } finally {
      setSaving(false);
    }
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (form) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <AdminIntro eyebrow={w.eyebrow} title={form.id ? w.editTitle : w.newTitle} subtitle={w.formSub} />
        <Card>
          <TextField label={w.nameLabel} value={form.name} onChangeText={(v) => set({ name: v })} maxLength={80} placeholder="Park Circus Maidan" />
          <TextField label={w.areaLabel} value={form.area} onChangeText={(v) => set({ area: v })} maxLength={80} placeholder="Park Circus" />
          <Button label={w.useHere} icon="locate" variant="secondary" loading={locating} onPress={useHere} />
          <View style={styles.pair}>
            <View style={adminStyles.flex}>
              <TextField label={w.latLabel} value={form.latitude} onChangeText={(v) => set({ latitude: v })} keyboardType="numbers-and-punctuation" maxLength={12} />
            </View>
            <View style={adminStyles.flex}>
              <TextField label={w.lngLabel} value={form.longitude} onChangeText={(v) => set({ longitude: v })} keyboardType="numbers-and-punctuation" maxLength={12} />
            </View>
          </View>
          <View style={styles.pair}>
            <View style={adminStyles.flex}>
              <TextField label={w.radiusLabel} value={form.radius} onChangeText={(v) => set({ radius: v })} keyboardType="number-pad" maxLength={4} />
            </View>
            <View style={adminStyles.flex}>
              <TextField label={w.lapLabel} value={form.lap} onChangeText={(v) => set({ lap: v })} keyboardType="number-pad" maxLength={4} />
            </View>
          </View>
          {formError ? (
            <AppText variant="caption" tone="danger" style={styles.mt8}>
              {formError}
            </AppText>
          ) : null}
          <View style={adminStyles.actions}>
            <Button label={w.save} icon="checkmark" loading={saving} onPress={() => save(form)} />
            <Button label={w.back} variant="secondary" disabled={saving} onPress={() => { setForm(null); setFormError(''); }} />
          </View>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <AdminIntro eyebrow={w.eyebrow} title={w.title} subtitle={w.introSub} />
      {error ? (
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={load} />
        </Card>
      ) : (
        <>
          <Button label={w.newPlace} icon="add" fullWidth onPress={() => setForm({ ...EMPTY })} />
          <View style={[adminStyles.list, styles.mt16]}>
            {places.length === 0 ? (
              <SoftEmpty text={w.none} />
            ) : (
              places.map((p) => (
                <Card key={p.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{p.name}</AppText>
                      {p.area ? (
                        <AppText variant="caption" tone="muted">
                          {p.area}
                        </AppText>
                      ) : null}
                    </View>
                    <AdminStatus status={p.active ? 'active' : 'paused'} />
                  </View>
                  <View style={adminStyles.divider} />
                  <Field label={w.radiusLabel} value={`${p.radiusM} m`} />
                  <Field label={w.lapLabel} value={`${p.lapM} m`} />
                  <View style={adminStyles.actions}>
                    <Button label={w.edit} size="sm" variant="secondary" icon="create-outline" disabled={saving} onPress={() => setForm(fromPlace(p))} />
                    <Button
                      label={p.active ? w.pause : w.resume}
                      size="sm"
                      variant={p.active ? 'danger' : 'primary'}
                      disabled={saving}
                      onPress={() => save({ ...fromPlace(p), active: !p.active })}
                    />
                  </View>
                </Card>
              ))
            )}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  mt8: { marginTop: space.sm },
  mt16: { marginTop: space.lg },
  pair: { flexDirection: 'row', gap: space.md, marginTop: space.md },
});
