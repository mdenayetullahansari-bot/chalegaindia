import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { MeasurementTrends } from '@/components/health/MeasurementTrends';
import { calculateBmi } from '@/lib/health/bmi';
import { confirmDestructive, showNotice } from '@/lib/confirm';
import { useT } from '@/lib/i18n';
import type { Strings } from '@/lib/i18n/en';
import {
  HEALTH_LIMITS,
  SignedOutError,
  addMyMeasurement,
  deleteMyMeasurement,
  getMyHealthProfile,
  healthDataErrorMessage,
  listMyMeasurements,
} from '@/services/healthProfileService';
import type { BodyMeasurement, GlucoseContext, HealthProfile } from '@/services/healthProfileService';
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
  StatusPill,
  TextField,
  colors,
  radius,
  space,
  touch,
} from '@/ui';

/**
 * Body measurements: add a reading, see the latest weight and BMI
 * (calculated on the phone), and a history list with delete. Saved to
 * public.body_measurements (only the user can see them; adding needs
 * health-data consent).
 */

/** Labels are in t.measure.glucose. */
const GLUCOSE_CONTEXTS: GlucoseContext[] = ['fasting', 'after_meal', 'random'];

type T = Strings;

const parseNumber = (v: string) => {
  const t = v.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

const rangeError = (
  value: number | null,
  limits: { min: number; max: number },
  what: string,
  t: T,
  integer = false,
): string | null => {
  if (value === null) return null;
  if (Number.isNaN(value) || value < limits.min || value > limits.max || (integer && !Number.isInteger(value))) {
    return t.measure.rangeError(what, limits.min, limits.max);
  }
  return null;
};

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

/** "7 Dec 2026, 9:14 pm" in the app language. */
const formatWhen = (iso: string, t: T) => {
  const d = new Date(iso);
  return `${d.getDate()} ${t.dates.monthsShort[d.getMonth()]} ${d.getFullYear()}, ${t.dates.time(d.getHours(), d.getMinutes())}`;
};

const summarise = (m: BodyMeasurement, t: T): string[] => {
  const parts: string[] = [];
  if (m.weight_kg != null) parts.push(t.measure.sumKg(fmt(m.weight_kg)));
  if (m.waist_cm != null) parts.push(t.measure.sumWaist(fmt(m.waist_cm)));
  if (m.systolic_bp != null && m.diastolic_bp != null) parts.push(t.measure.sumBp(m.systolic_bp, m.diastolic_bp));
  if (m.resting_heart_rate != null) parts.push(t.measure.sumBpm(m.resting_heart_rate));
  if (m.blood_glucose_mg_dl != null) {
    const ctx = m.glucose_context ? t.measure.glucose[m.glucose_context] : undefined;
    parts.push(t.measure.sumSugar(m.blood_glucose_mg_dl, ctx ? ctx.toLowerCase() : null));
  }
  return parts;
};

type Form = {
  weight: string;
  waist: string;
  systolic: string;
  diastolic: string;
  heartRate: string;
  glucose: string;
  glucoseContext: GlucoseContext | null;
  note: string;
};

const EMPTY_FORM: Form = {
  weight: '',
  waist: '',
  systolic: '',
  diastolic: '',
  heartRate: '',
  glucose: '',
  glucoseContext: null,
  note: '',
};

export default function BodyMeasurementsScreen() {
  const router = useRouter();
  const t = useT();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'signedOut'>('loading');
  const [profile, setProfile] = useState<HealthProfile | null>(null);
  const [readings, setReadings] = useState<BodyMeasurement[]>([]);
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const [p, list] = await Promise.all([getMyHealthProfile(), listMyMeasurements()]);
      setProfile(p);
      setReadings(list);
      setStatus('ready');
    } catch (error) {
      if (error instanceof SignedOutError) {
        setStatus('signedOut');
        return;
      }
      console.log('Body measurements load error:', error);
      setStatus('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  const hasConsent = !!profile?.health_data_consent_at;
  const latestWeight = readings.find((r) => r.weight_kg != null) ?? null;
  const bmi = calculateBmi(profile?.height_cm, latestWeight?.weight_kg);

  /* Validation (mirrors the database limits) ---------------------- */
  const weight = parseNumber(form.weight);
  const waist = parseNumber(form.waist);
  const systolic = parseNumber(form.systolic);
  const diastolic = parseNumber(form.diastolic);
  const heartRate = parseNumber(form.heartRate);
  const glucose = parseNumber(form.glucose);

  const weightError = rangeError(weight, HEALTH_LIMITS.weightKg, t.measure.whatWeight, t);
  const waistError = rangeError(waist, HEALTH_LIMITS.waistCm, t.measure.whatWaist, t);
  const systolicError = rangeError(systolic, HEALTH_LIMITS.systolic, t.measure.whatTop, t, true);
  const diastolicError = rangeError(diastolic, HEALTH_LIMITS.diastolic, t.measure.whatBottom, t, true);
  let bpError: string | null = null;
  if (!systolicError && !diastolicError) {
    if ((systolic === null) !== (diastolic === null)) bpError = t.measure.bpBoth;
    else if (systolic !== null && diastolic !== null && systolic <= diastolic) {
      bpError = t.measure.bpOrder;
    }
  }
  const heartRateError = rangeError(heartRate, HEALTH_LIMITS.restingHeartRate, t.measure.whatHeart, t, true);
  const glucoseError = rangeError(glucose, HEALTH_LIMITS.glucoseMgDl, t.measure.whatSugar, t, true);
  const noteError = form.note.length > HEALTH_LIMITS.noteLength ? t.measure.noteLong(HEALTH_LIMITS.noteLength) : null;

  const anyValue = [weight, waist, systolic, heartRate, glucose].some((v) => v !== null);
  const errors = [weightError, waistError, systolicError, diastolicError, bpError, heartRateError, glucoseError, noteError];
  const formValid = anyValue && errors.every((e) => !e);

  /* Actions -------------------------------------------------------- */
  const save = async () => {
    setSubmitted(true);
    if (!anyValue) {
      showNotice(t.measure.nothingTitle, t.measure.nothingBody);
      return;
    }
    if (!formValid) return;
    setSaving(true);
    try {
      const added = await addMyMeasurement({
        weight_kg: weight === null ? null : Math.round(weight * 100) / 100,
        waist_cm: waist === null ? null : Math.round(waist * 10) / 10,
        systolic_bp: systolic,
        diastolic_bp: diastolic,
        resting_heart_rate: heartRate,
        blood_glucose_mg_dl: glucose,
        glucose_context: glucose === null ? null : form.glucoseContext,
        note: form.note.trim() ? form.note.trim() : null,
      });
      setReadings((prev) =>
        [added, ...prev].sort((a, b) => b.measured_at.localeCompare(a.measured_at)),
      );
      setForm(EMPTY_FORM);
      setSubmitted(false);
    } catch (error) {
      console.log('Body measurement save error:', error);
      showNotice(t.measure.notSaved, healthDataErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const remove = (m: BodyMeasurement) => {
    if (deletingId !== null) return;
    confirmDestructive({
      title: t.measure.deleteTitle,
      message: t.measure.deleteBody(formatWhen(m.measured_at, t), summarise(m, t).join(' · ')),
      onConfirm: async () => {
        setDeletingId(m.id);
        try {
          await deleteMyMeasurement(m.id);
          setReadings((prev) => prev.filter((r) => r.id !== m.id));
        } catch (error) {
          console.log('Body measurement delete error:', error);
          showNotice(t.measure.notDeleted, healthDataErrorMessage(error));
        } finally {
          setDeletingId(null);
        }
      },
    });
  };

  /* Render --------------------------------------------------------- */
  const header = (
    <ScreenHeader title={t.measure.title} subtitle={t.measure.subtitle} fallbackHref="/explore" />
  );

  if (status === 'loading' && readings.length === 0 && !profile) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={t.measure.loading} />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title={t.measure.signInTitle}
            message={t.measure.signInBody}
            actionLabel={t.measure.signIn}
            onAction={() => router.replace('/auth')}
          />
        </Card>
      </Screen>
    );
  }

  if (status === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={t.measure.loadError} message={t.measure.loadErrorBody} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} header={header} refreshing={false} onRefresh={load}>
        {/* Latest weight and BMI */}
        <Card>
          <View style={styles.row}>
            <IconBadge name="scale" tone="info" />
            <View style={styles.flex}>
              <AppText variant="caption" tone="muted">
                {t.measure.latestWeight}
              </AppText>
              <AppText variant="metricSm" style={styles.tabular}>
                {latestWeight?.weight_kg != null ? t.measure.sumKg(fmt(latestWeight.weight_kg)) : '—'}
              </AppText>
              {latestWeight ? (
                <AppText variant="caption" tone="subtle">
                  {formatWhen(latestWeight.measured_at, t)}
                </AppText>
              ) : null}
            </View>
            {bmi ? (
              <View style={styles.bmiBox}>
                <AppText variant="caption" tone="muted">
                  {t.measure.bmi}
                </AppText>
                <AppText variant="metricSm" style={styles.tabular}>
                  {bmi.bmi}
                </AppText>
              </View>
            ) : null}
          </View>
          {bmi ? (
            <View style={styles.mt12}>
              <StatusPill label={t.bmi.bands[bmi.band.id].label} tone={bmi.band.tone} />
              <AppText variant="caption" tone="muted" style={styles.mt8}>
                {t.bmi.bands[bmi.band.id].note} {t.bmi.healthyBefore} {t.bmi.kgRange(bmi.healthyLowKg, bmi.healthyHighKg)}
                {t.bmi.healthyAfter}
              </AppText>
            </View>
          ) : (
            <AppText variant="caption" tone="muted" style={styles.mt12}>
              {profile?.height_cm == null ? t.measure.noHeight : t.measure.noWeight}
            </AppText>
          )}
          <AppText variant="caption" tone="subtle" style={styles.mt8}>
            {t.measure.bmiNote}
          </AppText>
          {profile?.height_cm == null && hasConsent ? (
            <Button
              label={t.measure.addHeight}
              icon="person-circle-outline"
              variant="secondary"
              size="sm"
              onPress={() => router.push('/health-profile')}
              style={styles.mt12}
            />
          ) : null}
        </Card>

        {/* Add a reading */}
        <SectionHeader title={t.measure.addReading} />
        {hasConsent ? (
          <Card>
            <View style={styles.pair}>
              <View style={styles.flex}>
                <TextField label={t.measure.weightLabel} value={form.weight} onChangeText={(v) => set('weight', v)} keyboardType="decimal-pad" placeholder={t.measure.weightPlaceholder} maxLength={6} error={weightError} />
              </View>
              <View style={styles.flex}>
                <TextField label={t.measure.waistLabel} value={form.waist} onChangeText={(v) => set('waist', v)} keyboardType="decimal-pad" placeholder={t.measure.waistPlaceholder} maxLength={5} error={waistError} />
              </View>
            </View>

            <AppText variant="caption" style={styles.label}>
              {t.measure.bpLabel}
            </AppText>
            <View style={styles.pair}>
              <View style={styles.flex}>
                <TextField label={t.measure.topLabel} value={form.systolic} onChangeText={(v) => set('systolic', v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder={t.measure.topPlaceholder} maxLength={3} error={systolicError} />
              </View>
              <View style={styles.flex}>
                <TextField label={t.measure.bottomLabel} value={form.diastolic} onChangeText={(v) => set('diastolic', v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder={t.measure.bottomPlaceholder} maxLength={3} error={diastolicError} />
              </View>
            </View>
            {bpError && (submitted || (form.systolic.length >= 2 && form.diastolic.length >= 2)) ? (
              <AppText variant="caption" tone="danger" style={styles.inlineError}>
                {bpError}
              </AppText>
            ) : null}

            <TextField
              label={t.measure.heartLabel}
              value={form.heartRate}
              onChangeText={(v) => set('heartRate', v.replace(/\D/g, ''))}
              keyboardType="number-pad"
              placeholder={t.measure.heartPlaceholder}
              maxLength={3}
              error={heartRateError}
            />

            <TextField
              label={t.measure.sugarLabel}
              value={form.glucose}
              onChangeText={(v) => set('glucose', v.replace(/\D/g, ''))}
              keyboardType="number-pad"
              placeholder={t.measure.sugarPlaceholder}
              maxLength={3}
              error={glucoseError}
            />
            {form.glucose.trim() ? (
              <View style={styles.chips}>
                {GLUCOSE_CONTEXTS.map((c) => {
                  const selected = form.glucoseContext === c;
                  return (
                    <Pressable
                      key={c}
                      onPress={() => set('glucoseContext', selected ? null : c)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      aria-checked={selected}
                      style={({ pressed }) => [styles.chip, selected && styles.chipOn, pressed && styles.pressed]}
                    >
                      <AppText variant="caption" tone={selected ? 'primary' : 'default'} style={styles.bold}>
                        {t.measure.glucose[c]}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <TextField
              label={t.measure.noteLabel}
              value={form.note}
              onChangeText={(v) => set('note', v)}
              placeholder={t.measure.notePlaceholder}
              multiline
              maxLength={HEALTH_LIMITS.noteLength}
              error={noteError}
            />

            <Button
              label={saving ? t.measure.saving : t.measure.save}
              icon="add"
              loading={saving}
              disabled={saving || !anyValue}
              onPress={save}
              fullWidth
            />
            <AppText variant="caption" tone="subtle" align="center" style={styles.mt8}>
              {t.measure.saveHint}
            </AppText>
          </Card>
        ) : (
          <Card>
            <EmptyState
              icon="lock-closed-outline"
              title={t.measure.consentTitle}
              message={t.measure.consentBody}
              actionLabel={t.measure.openProfile}
              onAction={() => router.push('/health-profile')}
            />
          </Card>
        )}

        {/* Trends */}
        {readings.length > 0 ? (
          <>
            <SectionHeader title={t.measure.trends} />
            <MeasurementTrends readings={readings} />
          </>
        ) : null}

        {/* History */}
        <SectionHeader title={t.measure.history} />
        {readings.length === 0 ? (
          <Card variant="muted">
            <AppText variant="caption" tone="muted">
              {t.measure.noReadings}
            </AppText>
          </Card>
        ) : (
          <Card padded={false}>
            {readings.map((m, i) => (
              <View key={m.id} style={[styles.historyRow, i > 0 && styles.divider]}>
                <View style={styles.flex}>
                  <AppText variant="caption" tone="muted">
                    {formatWhen(m.measured_at, t)}
                  </AppText>
                  <AppText variant="bodyStrong">{summarise(m, t).join(' · ')}</AppText>
                  {m.note ? (
                    <AppText variant="caption" tone="subtle" numberOfLines={2}>
                      {m.note}
                    </AppText>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => remove(m)}
                  disabled={deletingId !== null}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t.measure.deleteA11y(formatWhen(m.measured_at, t))}
                  accessibilityState={{ disabled: deletingId !== null, busy: deletingId === m.id }}
                  style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressed]}
                >
                  {deletingId === m.id ? (
                    <ActivityIndicator size="small" color={colors.danger} />
                  ) : (
                    <Ionicons name="trash-outline" size={18} color={deletingId !== null ? colors.textSubtle : colors.danger} />
                  )}
                </Pressable>
              </View>
            ))}
          </Card>
        )}

        <AppText variant="caption" tone="subtle" align="center" style={styles.note}>
          {t.measure.footer}
        </AppText>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  bmiBox: { alignItems: 'flex-end' },
  pair: { flexDirection: 'row', gap: space.sm },
  label: { fontWeight: '700', color: colors.text, marginBottom: space.xs },
  inlineError: { marginTop: -space.sm, marginBottom: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: -space.sm, marginBottom: space.lg },
  chip: {
    minHeight: touch.min - 8,
    paddingHorizontal: space.md,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primarySoft },
  pressed: { opacity: 0.6 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  deleteBtn: { width: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  note: { marginTop: space.xl },
});
