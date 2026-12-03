import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { confirmDestructive, showNotice } from '@/lib/confirm';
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

const ACTIVITY_OPTIONS: { value: ActivityLevel; title: string; description: string; icon: IconName }[] = [
  { value: 'sedentary', title: 'Mostly sitting', description: 'Desk work, little walking', icon: 'desktop-outline' },
  { value: 'light', title: 'Lightly active', description: 'Some walking most days', icon: 'walk-outline' },
  { value: 'moderate', title: 'Moderately active', description: 'Brisk walks or exercise 3–5 days a week', icon: 'bicycle-outline' },
  { value: 'active', title: 'Very active', description: 'Hard exercise or physical work most days', icon: 'barbell-outline' },
];

const GOAL_OPTIONS: { value: GoalType; title: string; icon: IconName }[] = [
  { value: 'general_health', title: 'Feel healthier overall', icon: 'heart-outline' },
  { value: 'lose_weight', title: 'Lose weight', icon: 'trending-down-outline' },
  { value: 'maintain', title: 'Keep my weight steady', icon: 'remove-outline' },
  { value: 'gain_weight', title: 'Gain weight', icon: 'trending-up-outline' },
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

/** Returns the date as YYYY-MM-DD, null when blank, or an error message. */
function validateDob(day: string, month: string, year: string): { value: string | null } | { error: string } {
  if (!day.trim() && !month.trim() && !year.trim()) return { value: null };
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y) || year.trim().length !== 4) {
    return { error: 'Enter day, month and a 4-digit year.' };
  }
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    return { error: 'That date does not exist.' };
  }
  const key = `${y}-${pad2(m)}-${pad2(d)}`;
  if (y < 1900) return { error: 'Enter a year from 1900 onwards.' };
  if (key > todayKey()) return { error: 'Date of birth cannot be in the future.' };
  return { value: key };
}

export default function HealthProfileScreen() {
  const router = useRouter();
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
  const dobError = 'error' in dob ? dob.error : null;
  const height = parseNumber(form.height);
  const heightError =
    height !== null && !(height >= HEALTH_LIMITS.heightCm.min && height <= HEALTH_LIMITS.heightCm.max)
      ? `Enter your height in cm (${HEALTH_LIMITS.heightCm.min}–${HEALTH_LIMITS.heightCm.max}).`
      : null;
  const target = parseNumber(form.targetWeight);
  const targetError =
    target !== null &&
    !(target >= HEALTH_LIMITS.targetWeightKg.min && target <= HEALTH_LIMITS.targetWeightKg.max)
      ? `Enter a weight in kg (${HEALTH_LIMITS.targetWeightKg.min}–${HEALTH_LIMITS.targetWeightKg.max}).`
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
      showNotice('Consent not saved', healthDataErrorMessage(error));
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
      showNotice('Health profile saved', 'Your details are saved to your account. Only you can see them.');
    } catch (error) {
      console.log('Health profile save error:', error);
      showNotice('Profile not saved', healthDataErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const withdraw = () =>
    confirmDestructive({
      title: 'Withdraw consent?',
      message:
        'You won’t be able to add new body measurements or change your health profile. What you already saved stays until you delete it.',
      confirmLabel: 'Withdraw',
      onConfirm: async () => {
        setBusy('withdraw');
        try {
          setProfile(await withdrawHealthConsent());
        } catch (error) {
          console.log('Health consent withdraw error:', error);
          showNotice('Consent not withdrawn', healthDataErrorMessage(error));
        } finally {
          setBusy(null);
        }
      },
    });

  const deleteAll = () =>
    confirmDestructive({
      title: 'Delete all health profile data?',
      message:
        'This permanently deletes your health profile and every body measurement. Daily check-ins and steps are not affected. This can’t be undone.',
      confirmLabel: 'Delete everything',
      onConfirm: async () => {
        setBusy('delete');
        try {
          await deleteAllMyHealthData();
          setProfile(null);
          setForm(formFromProfile(null));
          showNotice('Deleted', 'Your health profile and body measurements have been deleted.');
        } catch (error) {
          console.log('Health data delete error:', error);
          showNotice('Not deleted', healthDataErrorMessage(error));
        } finally {
          setBusy(null);
        }
      },
    });

  /* Render --------------------------------------------------------- */
  const header = (
    <ScreenHeader title="Health profile" subtitle="Private to you" fallbackHref="/explore" />
  );

  if (status === 'loading' && !profile) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your health profile…" />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title="Sign in to set up your health profile"
            message="Your health profile is saved to your own account."
            actionLabel="Sign in"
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
          <ErrorState title="We couldn’t load your health profile" message="Check your connection and try again." onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const privacyCard = (
    <Card>
      <View style={styles.row}>
        <IconBadge name="lock-closed" tone="primary" />
        <AppText variant="subheading" style={styles.flex}>
          Your health data, your choice
        </AppText>
      </View>
      <View style={styles.points}>
        {[
          'We save the details you enter here (date of birth, height, goals) and the body measurements you add, such as weight, blood pressure, heart rate and blood sugar.',
          'It is used only to show your own trends, BMI and health suggestions in this app.',
          'Only you can see it. Other users, your ward and leaderboards never see it, and Chalega admin screens don’t show it.',
          'You can withdraw consent at any time, and delete all of it from this screen.',
          'Chalega Kolkata gives general wellness information, not medical advice or a diagnosis. Talk to a doctor about your health.',
        ].map((text) => (
          <View key={text} style={styles.point}>
            <Ionicons name="checkmark-circle" size={18} color={colors.success} style={styles.pointIcon} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              {text}
            </AppText>
          </View>
        ))}
      </View>
      <AppText variant="caption" tone="subtle" style={styles.mt12}>
        Consent version {HEALTH_CONSENT_VERSION}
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
              label={busy === 'consent' ? 'Saving…' : 'I agree, continue'}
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
          Before you add any health details, please read how we use them.
        </AppText>
        {privacyCard}
        {hasOldData ? (
          <>
            <SectionHeader title="Saved data" />
            <Card variant="muted">
              <AppText variant="caption" tone="muted">
                You withdrew consent earlier. Your saved health profile and measurements are still in your account until you delete them.
              </AppText>
              <Button
                label={busy === 'delete' ? 'Deleting…' : 'Delete all health profile data'}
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
              label={busy === 'save' ? 'Saving…' : 'Save health profile'}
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
              Only you can see these details. Every field is optional.
            </AppText>
          </View>
        </Card>

        <SectionHeader title="About you" />
        <Card>
          <AppText variant="caption" style={styles.label}>
            Date of birth
          </AppText>
          <View style={styles.dobRow}>
            <View style={styles.dobSmall}>
              <TextField label="Day" value={form.day} onChangeText={(v) => set('day', v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="DD" maxLength={2} />
            </View>
            <View style={styles.dobSmall}>
              <TextField label="Month" value={form.month} onChangeText={(v) => set('month', v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="MM" maxLength={2} />
            </View>
            <View style={styles.flex}>
              <TextField label="Year" value={form.year} onChangeText={(v) => set('year', v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="YYYY" maxLength={4} />
            </View>
          </View>
          {dobError && (submitted || form.year.length === 4) ? (
            <AppText variant="caption" tone="danger" style={styles.dobError}>
              {dobError}
            </AppText>
          ) : null}
          <TextField
            label="Height (cm)"
            value={form.height}
            onChangeText={(v) => set('height', v)}
            keyboardType="decimal-pad"
            placeholder="e.g. 165"
            maxLength={5}
            error={heightError}
          />
        </Card>

        <SectionHeader title="How active are you?" />
        <View style={styles.options}>
          {ACTIVITY_OPTIONS.map((o) => (
            <RadioOption
              key={o.value}
              title={o.title}
              description={o.description}
              icon={o.icon}
              selected={form.activity === o.value}
              onPress={() => set('activity', form.activity === o.value ? null : o.value)}
            />
          ))}
        </View>

        <SectionHeader title="Your main goal" />
        <View style={styles.options}>
          {GOAL_OPTIONS.map((o) => (
            <RadioOption
              key={o.value}
              title={o.title}
              icon={o.icon}
              selected={form.goal === o.value}
              onPress={() => set('goal', form.goal === o.value ? null : o.value)}
            />
          ))}
        </View>

        <Card style={styles.mt12}>
          <TextField
            label="Target weight (kg)"
            value={form.targetWeight}
            onChangeText={(v) => set('targetWeight', v)}
            keyboardType="decimal-pad"
            placeholder="Optional"
            maxLength={6}
            error={targetError}
            hint="Leave blank if you don’t have a target."
          />
        </Card>

        <SectionHeader title="Daily goals" />
        <Card>
          <View style={styles.goalRow}>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">Water</AppText>
              <AppText variant="caption" tone="muted">
                {form.water} glasses a day
              </AppText>
            </View>
            <QuantityStepper
              label="Water goal in glasses"
              value={form.water}
              min={HEALTH_LIMITS.waterGoalGlasses.min}
              onDecrement={() => set('water', Math.max(HEALTH_LIMITS.waterGoalGlasses.min, form.water - 1))}
              onIncrement={() => set('water', Math.min(HEALTH_LIMITS.waterGoalGlasses.max, form.water + 1))}
            />
          </View>
          <View style={[styles.goalRow, styles.divider]}>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">Sleep</AppText>
              <AppText variant="caption" tone="muted">
                {form.sleep} hours a night
              </AppText>
            </View>
            <QuantityStepper
              label="Sleep goal in hours"
              value={form.sleep}
              min={HEALTH_LIMITS.sleepGoalHours.min}
              onDecrement={() => set('sleep', Math.max(HEALTH_LIMITS.sleepGoalHours.min, form.sleep - 0.5))}
              onIncrement={() => set('sleep', Math.min(HEALTH_LIMITS.sleepGoalHours.max, form.sleep + 0.5))}
            />
          </View>
          <AppText variant="caption" tone="subtle" style={styles.mt12}>
            Your step goal is set in Profile settings.
          </AppText>
        </Card>

        <SectionHeader title="Privacy" />
        <Card variant="muted">
          <AppText variant="caption" tone="muted">
            You gave consent on{' '}
            {new Date(profile!.health_data_consent_at!).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}{' '}
            (version {profile!.consent_version}).
          </AppText>
          <View style={styles.actions}>
            <Button
              label={busy === 'withdraw' ? 'Withdrawing…' : 'Withdraw consent'}
              icon="hand-left-outline"
              variant="secondary"
              size="sm"
              loading={busy === 'withdraw'}
              disabled={busy !== null}
              onPress={withdraw}
            />
            <Button
              label={busy === 'delete' ? 'Deleting…' : 'Delete all'}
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
          General wellness information only. Not medical advice.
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
