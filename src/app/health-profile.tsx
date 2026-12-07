import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { confirmDestructive, showNotice } from '@/lib/confirm';
import { useT } from '@/lib/i18n';
import {
  HEALTH_CONSENT_VERSION,
  HEALTH_LIMITS,
  SignedOutError,
  deleteAllMyHealthData,
  getMyHealthProfile,
  giveHealthConsent,
  healthDataErrorMessage,
  saveMyHealthProfile,
  withdrawHealthConsent,
} from '@/services/healthProfileService';
import type { ActivityLevel, GoalType, HealthProfile } from '@/services/healthProfileService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconBadge,
  LoadingState,
  QuantityStepper,
  RadioOption,
  Screen,
  ScreenHeader,
  SectionHeader,
  TextField,
  colors,
  space,
} from '@/ui';
import type { IconName } from '@/ui';

/**
 * Health profile: consent first, then date of birth, height, activity,
 * goal, target weight, and water and sleep goals. Saved to
 * public.health_profiles (only the user can read or change it).
 */

/* Stored values stay English; labels come from t.healthProfile. */
const ACTIVITY_OPTIONS: { value: ActivityLevel; icon: IconName }[] = [
  { value: 'sedentary', icon: 'desktop-outline' },
  { value: 'light', icon: 'walk-outline' },
  { value: 'moderate', icon: 'bicycle-outline' },
  { value: 'active', icon: 'barbell-outline' },
];

const GOAL_OPTIONS: { value: GoalType; icon: IconName }[] = [
  { value: 'general_health', icon: 'heart-outline' },
  { value: 'lose_weight', icon: 'trending-down-outline' },
  { value: 'maintain', icon: 'remove-outline' },
  { value: 'gain_weight', icon: 'trending-up-outline' },
];

const pad2 = (n: number) => String(n).padStart(2, '0');

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

const parseNumber = (v: string) => {
  const t = v.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

type Form = {
  day: string;
  month: string;
  year: string;
  height: string;
  activity: ActivityLevel | null;
  goal: GoalType | null;
  targetWeight: string;
  water: number;
  sleep: number;
};

const formFromProfile = (p: HealthProfile | null): Form => {
  const [y, m, d] = p?.date_of_birth ? p.date_of_birth.split('-') : ['', '', ''];
  return {
    day: d ? String(Number(d)) : '',
    month: m ? String(Number(m)) : '',
    year: y ?? '',
    height: p?.height_cm != null ? String(p.height_cm) : '',
    activity: p?.activity_level ?? null,
    goal: p?.goal_type ?? null,
    targetWeight: p?.target_weight_kg != null ? String(p.target_weight_kg) : '',
    water: p?.water_goal_glasses ?? 8,
    sleep: p?.sleep_goal_hours ?? 8,
  };
};

type DobError = 'format' | 'exists' | 'year' | 'future';

/** Returns the date as YYYY-MM-DD, null when blank, or what is wrong (the screen words it). */
function validateDob(day: string, month: string, year: string): { value: string | null } | { error: DobError } {
  if (!day.trim() && !month.trim() && !year.trim()) return { value: null };
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y) || year.trim().length !== 4) {
    return { error: 'format' };
  }
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    return { error: 'exists' };
  }
  const key = `${y}-${pad2(m)}-${pad2(d)}`;
  if (y < 1900) return { error: 'year' };
  if (key > todayKey()) return { error: 'future' };
  return { value: key };
}

export default function HealthProfileScreen() {
  const router = useRouter();
  const t = useT();
  const w = t.healthProfile;
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'signedOut'>('loading');
  const [profile, setProfile] = useState<HealthProfile | null>(null);
  const [form, setForm] = useState<Form>(formFromProfile(null));
  const [busy, setBusy] = useState<null | 'consent' | 'save' | 'withdraw' | 'delete'>(null);
  const [submitted, setSubmitted] = useState(false);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const p = await getMyHealthProfile();
      setProfile(p);
      setForm(formFromProfile(p));
      setSubmitted(false);
      setStatus('ready');
    } catch (error) {
      if (error instanceof SignedOutError) {
        setStatus('signedOut');
        return;
      }
      console.log('Health profile load error:', error);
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

  /* Validation (mirrors the database limits) ---------------------- */
  const dob = validateDob(form.day, form.month, form.year);
  const dobErrorText: Record<DobError, string> = {
    format: w.errDobFormat,
    exists: w.errDobExists,
    year: w.errDobYear,
    future: w.errDobFuture,
  };
  const dobError = 'error' in dob ? dobErrorText[dob.error] : null;
  const height = parseNumber(form.height);
  const heightError =
    height !== null && !(height >= HEALTH_LIMITS.heightCm.min && height <= HEALTH_LIMITS.heightCm.max)
      ? w.errHeight(HEALTH_LIMITS.heightCm.min, HEALTH_LIMITS.heightCm.max)
      : null;
  const target = parseNumber(form.targetWeight);
  const targetError =
    target !== null &&
    !(target >= HEALTH_LIMITS.targetWeightKg.min && target <= HEALTH_LIMITS.targetWeightKg.max)
      ? w.errTarget(HEALTH_LIMITS.targetWeightKg.min, HEALTH_LIMITS.targetWeightKg.max)
      : null;
  const formValid = !dobError && !heightError && !targetError;

  /* Actions -------------------------------------------------------- */
  const agree = async () => {
    setBusy('consent');
    try {
      const p = await giveHealthConsent();
      setProfile(p);
      setForm(formFromProfile(p));
    } catch (error) {
      console.log('Health consent error:', error);
      showNotice(w.consentNotSaved, healthDataErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setSubmitted(true);
    if (!formValid) return;
    setBusy('save');
    try {
      const p = await saveMyHealthProfile({
        date_of_birth: 'value' in dob ? dob.value : null,
        height_cm: height === null ? null : Math.round(height * 10) / 10,
        activity_level: form.activity,
        goal_type: form.goal,
        target_weight_kg: target === null ? null : Math.round(target * 100) / 100,
        water_goal_glasses: form.water,
        sleep_goal_hours: form.sleep,
      });
      setProfile(p);
      setForm(formFromProfile(p));
      setSubmitted(false);
      showNotice(w.saved, w.savedBody);
    } catch (error) {
      console.log('Health profile save error:', error);
      showNotice(w.notSaved, healthDataErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const withdraw = () =>
    confirmDestructive({
      title: w.withdrawTitle,
      message: w.withdrawBody,
      confirmLabel: w.withdraw,
      onConfirm: async () => {
        setBusy('withdraw');
        try {
          setProfile(await withdrawHealthConsent());
        } catch (error) {
          console.log('Health consent withdraw error:', error);
          showNotice(w.notWithdrawn, healthDataErrorMessage(error));
        } finally {
          setBusy(null);
        }
      },
    });

  const deleteAll = () =>
    confirmDestructive({
      title: w.deleteTitle,
      message: w.deleteBody,
      confirmLabel: w.deleteConfirm,
      onConfirm: async () => {
        setBusy('delete');
        try {
          await deleteAllMyHealthData();
          setProfile(null);
          setForm(formFromProfile(null));
          showNotice(w.deleted, w.deletedBody);
        } catch (error) {
          console.log('Health data delete error:', error);
          showNotice(w.notDeleted, healthDataErrorMessage(error));
        } finally {
          setBusy(null);
        }
      },
    });

  /* Render --------------------------------------------------------- */
  /** "7 Dec 2026" in the app language (Western digits). */
  const consentDate = (iso: string) => {
    const d = new Date(iso);
    return `${d.getDate()} ${t.dates.monthsShort[d.getMonth()]} ${d.getFullYear()}`;
  };
  const header = (
    <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/explore" />
  );

  if (status === 'loading' && !profile) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title={w.signInTitle}
            message={w.signInBody}
            actionLabel={w.signIn}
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
          <ErrorState title={w.loadError} message={w.loadErrorBody} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const privacyCard = (
    <Card>
      <View style={styles.row}>
        <IconBadge name="lock-closed" tone="primary" />
        <AppText variant="subheading" style={styles.flex}>
          {w.privacyTitle}
        </AppText>
      </View>
      <View style={styles.points}>
        {w.privacyPoints.map((text) => (
          <View key={text} style={styles.point}>
            <Ionicons name="checkmark-circle" size={18} color={colors.success} style={styles.pointIcon} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              {text}
            </AppText>
          </View>
        ))}
      </View>
      <AppText variant="caption" tone="subtle" style={styles.mt12}>
        {w.consentVersion(String(HEALTH_CONSENT_VERSION))}
      </AppText>
    </Card>
  );

  if (!hasConsent) {
    const hasOldData = !!profile;
    return (
      <Screen
        edges={['top', 'bottom']}
        header={header}
        footer={
          <View style={styles.footerBar}>
            <Button
              label={busy === 'consent' ? w.saving : w.agree}
              icon="checkmark"
              loading={busy === 'consent'}
              disabled={busy !== null}
              onPress={agree}
              fullWidth
            />
          </View>
        }
      >
        <AppText tone="muted" style={styles.mb16}>
          {w.readFirst}
        </AppText>
        {privacyCard}
        {hasOldData ? (
          <>
            <SectionHeader title={w.savedData} />
            <Card variant="muted">
              <AppText variant="caption" tone="muted">
                {w.withdrewEarlier}
              </AppText>
              <Button
                label={busy === 'delete' ? w.deleting : w.deleteAllData}
                icon="trash-outline"
                variant="danger"
                size="sm"
                loading={busy === 'delete'}
                disabled={busy !== null}
                onPress={deleteAll}
                style={styles.mt12}
              />
            </Card>
          </>
        ) : null}
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        edges={['top', 'bottom']}
        header={header}
        refreshing={false}
        onRefresh={load}
        footer={
          <View style={styles.footerBar}>
            <Button
              label={busy === 'save' ? w.saving : w.save}
              icon="checkmark"
              loading={busy === 'save'}
              disabled={busy !== null}
              onPress={save}
              fullWidth
            />
          </View>
        }
      >
        <Card variant="muted" style={styles.mb16}>
          <View style={styles.row}>
            <Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              {w.onlyYou}
            </AppText>
          </View>
        </Card>

        <SectionHeader title={w.aboutYou} />
        <Card>
          <AppText variant="caption" style={styles.label}>
            {w.dob}
          </AppText>
          <View style={styles.dobRow}>
            <View style={styles.dobSmall}>
              <TextField label={w.day} value={form.day} onChangeText={(v) => set('day', v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="DD" maxLength={2} />
            </View>
            <View style={styles.dobSmall}>
              <TextField label={w.month} value={form.month} onChangeText={(v) => set('month', v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="MM" maxLength={2} />
            </View>
            <View style={styles.flex}>
              <TextField label={w.year} value={form.year} onChangeText={(v) => set('year', v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="YYYY" maxLength={4} />
            </View>
          </View>
          {dobError && (submitted || form.year.length === 4) ? (
            <AppText variant="caption" tone="danger" style={styles.dobError}>
              {dobError}
            </AppText>
          ) : null}
          <TextField
            label={w.height}
            value={form.height}
            onChangeText={(v) => set('height', v)}
            keyboardType="decimal-pad"
            placeholder={w.heightPlaceholder}
            maxLength={5}
            error={heightError}
          />
        </Card>

        <SectionHeader title={w.activitySection} />
        <View style={styles.options}>
          {ACTIVITY_OPTIONS.map((o) => (
            <RadioOption
              key={o.value}
              title={w.activity[o.value].title}
              description={w.activity[o.value].description}
              icon={o.icon}
              selected={form.activity === o.value}
              onPress={() => set('activity', form.activity === o.value ? null : o.value)}
            />
          ))}
        </View>

        <SectionHeader title={w.goalSection} />
        <View style={styles.options}>
          {GOAL_OPTIONS.map((o) => (
            <RadioOption
              key={o.value}
              title={w.goals[o.value]}
              icon={o.icon}
              selected={form.goal === o.value}
              onPress={() => set('goal', form.goal === o.value ? null : o.value)}
            />
          ))}
        </View>

        <Card style={styles.mt12}>
          <TextField
            label={w.targetWeight}
            value={form.targetWeight}
            onChangeText={(v) => set('targetWeight', v)}
            keyboardType="decimal-pad"
            placeholder={w.optional}
            maxLength={6}
            error={targetError}
            hint={w.targetHint}
          />
        </Card>

        <SectionHeader title={w.dailyGoals} />
        <Card>
          <View style={styles.goalRow}>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{w.water}</AppText>
              <AppText variant="caption" tone="muted">
                {w.waterPerDay(form.water)}
              </AppText>
            </View>
            <QuantityStepper
              label={w.waterLabel}
              value={form.water}
              min={HEALTH_LIMITS.waterGoalGlasses.min}
              onDecrement={() => set('water', Math.max(HEALTH_LIMITS.waterGoalGlasses.min, form.water - 1))}
              onIncrement={() => set('water', Math.min(HEALTH_LIMITS.waterGoalGlasses.max, form.water + 1))}
            />
          </View>
          <View style={[styles.goalRow, styles.divider]}>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{w.sleep}</AppText>
              <AppText variant="caption" tone="muted">
                {w.sleepPerNight(form.sleep)}
              </AppText>
            </View>
            <QuantityStepper
              label={w.sleepLabel}
              value={form.sleep}
              min={HEALTH_LIMITS.sleepGoalHours.min}
              onDecrement={() => set('sleep', Math.max(HEALTH_LIMITS.sleepGoalHours.min, form.sleep - 0.5))}
              onIncrement={() => set('sleep', Math.min(HEALTH_LIMITS.sleepGoalHours.max, form.sleep + 0.5))}
            />
          </View>
          <AppText variant="caption" tone="subtle" style={styles.mt12}>
            {w.stepGoalNote}
          </AppText>
        </Card>

        <SectionHeader title={w.privacySection} />
        <Card variant="muted">
          <AppText variant="caption" tone="muted">
            {w.consentGiven(consentDate(profile!.health_data_consent_at!), String(profile!.consent_version))}
          </AppText>
          <View style={styles.actions}>
            <Button
              label={busy === 'withdraw' ? w.withdrawing : w.withdrawConsent}
              icon="hand-left-outline"
              variant="secondary"
              size="sm"
              loading={busy === 'withdraw'}
              disabled={busy !== null}
              onPress={withdraw}
            />
            <Button
              label={busy === 'delete' ? w.deleting : w.deleteAll}
              icon="trash-outline"
              variant="danger"
              size="sm"
              loading={busy === 'delete'}
              disabled={busy !== null}
              onPress={deleteAll}
            />
          </View>
        </Card>

        <AppText variant="caption" tone="subtle" align="center" style={styles.note}>
          {w.note}
        </AppText>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  mb16: { marginBottom: space.lg },
  mt12: { marginTop: space.md },
  points: { gap: space.sm, marginTop: space.md },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  pointIcon: { marginTop: 1 },
  label: { fontWeight: '700', color: colors.text, marginBottom: space.xs },
  dobRow: { flexDirection: 'row', gap: space.sm },
  dobSmall: { width: 76 },
  dobError: { marginTop: -space.sm, marginBottom: space.md },
  options: { gap: space.sm },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, marginTop: space.sm, paddingTop: space.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  note: { marginTop: space.xl },
  footerBar: {
    paddingHorizontal: space.gutter,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
