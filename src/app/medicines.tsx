import React, { useCallback, useState } from 'react';
import { AppState, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { confirmDestructive, showNotice } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import {
  MEDICINE_LIMITS,
  Medicine,
  ReminderPermission,
  addMedicine,
  deleteMedicine,
  formatTime,
  getReminderPermission,
  listMyMedicines,
  normaliseTime,
  notificationsAvailable,
  requestReminderPermission,
  syncMedicineReminders,
  validateMedicine,
} from '@/lib/medicineReminders';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconBadge,
  LoadingState,
  RadioOption,
  Screen,
  ScreenHeader,
  SectionHeader,
  TextField,
  colors,
  radius,
  space,
  touch,
} from '@/ui';

/**
 * Medicine reminders: the user's own list of medicines and daily times, kept
 * on this phone only, with a local notification at each time. The app gives
 * no dosing advice and does not check interactions.
 */

const PRESET_TIMES = ['08:00', '14:00', '20:00', '22:00'];

export default function MedicinesScreen() {
  if (!FEATURES.medicineReminders) return <FeatureUnavailable title="Medicine reminders" fallbackHref="/explore" />;
  return <Medicines />;
}

function Medicines() {
  const router = useRouter();
  const available = notificationsAvailable();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'signedOut'>('loading');
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [permission, setPermission] = useState<ReminderPermission>('undetermined');

  const load = useCallback(async () => {
    try {
      const [list, perm] = await Promise.all([listMyMedicines(), getReminderPermission()]);
      if (list === null) {
        setStatus('signedOut');
        return;
      }
      setMedicines(list);
      setPermission(perm);
      setStatus('ready');
    } catch (e) {
      console.log('Medicines load failed:', e);
      setStatus('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      // Coming back from Settings may have changed the permission.
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') load();
      });
      return () => sub.remove();
    }, [load]),
  );

  const askPermission = async () => {
    const result = await requestReminderPermission();
    setPermission(result);
    if (result === 'granted') await syncMedicineReminders(medicines);
  };

  const remove = (m: Medicine) => {
    confirmDestructive({
      title: `Remove ${m.name}?`,
      message: 'Its reminders stop too.',
      confirmLabel: 'Remove',
      onConfirm: async () => {
        try {
          setMedicines(await deleteMedicine(m.id));
        } catch (e) {
          showNotice('Could not remove', e instanceof Error ? e.message : 'Please try again.');
        }
      },
    });
  };

  const header = <ScreenHeader title="Medicine reminders" subtitle="Daily reminders" fallbackHref="/explore" />;

  if (!available) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="download-outline"
            title="Update the app to use reminders"
            message="Medicine reminders need the latest version of Chalega Kolkata."
            actionLabel="Go to Health"
            onAction={() => router.replace('/explore')}
          />
        </Card>
      </Screen>
    );
  }

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your medicines…" />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title="Sign in to use medicine reminders"
            message="Your list is kept on this phone for your account only."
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
          <ErrorState title="We couldn’t load your medicines" onRetry={() => { setStatus('loading'); load(); }} />
        </Card>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} header={header} onRefresh={load}>
        {permission !== 'granted' ? (
          <Card variant="outline">
            <View style={styles.row}>
              <IconBadge name="notifications-off-outline" tone="warning" />
              <View style={styles.flexShrink}>
                <AppText variant="bodyStrong">Reminders are off</AppText>
                <AppText variant="caption" tone="muted">
                  {permission === 'denied'
                    ? 'Notifications are turned off for this app. Turn them on in Settings to get reminders.'
                    : 'Allow notifications so the app can remind you at the times you choose.'}
                </AppText>
              </View>
            </View>
            {permission === 'denied' ? (
              <Button label="Open Settings" size="sm" onPress={() => Linking.openSettings()} style={styles.mt12} />
            ) : (
              <Button label="Allow notifications" size="sm" icon="notifications" onPress={askPermission} style={styles.mt12} />
            )}
          </Card>
        ) : null}

        <SectionHeader title="Your medicines" />
        {medicines.length === 0 ? (
          <Card>
            <EmptyState icon="medkit-outline" title="No medicines yet" message="Add a medicine and the times you take it." />
          </Card>
        ) : (
          <Card padded={false}>
            {medicines.map((m, i) => (
              <View key={m.id} style={[styles.entryRow, i > 0 && styles.divider]}>
                <IconBadge name="medical" tone="info" />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{m.name}</AppText>
                  <AppText variant="caption" tone="muted">
                    {[m.dose, m.times.map(formatTime).join(', ')].filter(Boolean).join(' · ')}
                  </AppText>
                  {!m.showName ? (
                    <AppText variant="caption" tone="subtle">
                      Name hidden in the notification
                    </AppText>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => remove(m)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${m.name}`}
                  hitSlop={4}
                  style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                >
                  <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
                </Pressable>
              </View>
            ))}
          </Card>
        )}

        {medicines.length < MEDICINE_LIMITS.medicinesMax ? (
          <>
            <SectionHeader title="Add a medicine" />
            <AddMedicineForm onAdded={setMedicines} />
          </>
        ) : (
          <AppText variant="caption" tone="muted" style={styles.mt12}>
            You can keep up to {MEDICINE_LIMITS.medicinesMax} medicines. Remove one to add another.
          </AppText>
        )}

        {Platform.OS === 'android' && medicines.length > 0 ? (
          <AppText variant="caption" tone="muted" style={styles.mt16}>
            Reminder late?{' '}
            <AppText variant="caption" tone="primary" style={styles.bold} onPress={() => Linking.openSettings()}>
              Open Settings
            </AppText>{' '}
            and turn on “Alarms & reminders” for this app.
          </AppText>
        ) : null}

        <AppText variant="caption" tone="subtle" style={styles.mt16}>
          Reminders only. This app does not give dosing advice or check how medicines interact. Follow your doctor or
          pharmacist. Your list is kept on this phone, is not backed up, and is removed from reminders when you sign out.
        </AppText>
      </Screen>
    </KeyboardAvoidingView>
  );
}

function AddMedicineForm({ onAdded }: { onAdded: (list: Medicine[]) => void }) {
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [times, setTimes] = useState<string[]>(['08:00']);
  const [custom, setCustom] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const [showName, setShowName] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);

  const problem = validateMedicine({ name, dose, times, showName });

  const toggle = (t: string) =>
    setTimes((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t].sort()));

  const addCustom = () => {
    const t = normaliseTime(custom);
    if (!t) {
      setCustomError('Use 24-hour time, like 07:30 or 21:15.');
      return;
    }
    if (!times.includes(t) && times.length >= MEDICINE_LIMITS.timesMax) {
      setCustomError(`Choose up to ${MEDICINE_LIMITS.timesMax} times.`);
      return;
    }
    setCustomError(null);
    setCustom('');
    setTimes((cur) => (cur.includes(t) ? cur : [...cur, t].sort()));
  };

  const save = async () => {
    setTried(true);
    if (problem) return;
    setSaving(true);
    try {
      onAdded(await addMedicine({ name, dose, times, showName }));
      setName('');
      setDose('');
      setTimes(['08:00']);
      setShowName(false);
      setTried(false);
    } catch (e) {
      showNotice('Could not save', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const allTimes = [...new Set([...PRESET_TIMES, ...times])].sort();

  return (
    <Card>
      <TextField
        label="Medicine name"
        value={name}
        onChangeText={setName}
        maxLength={MEDICINE_LIMITS.nameMax}
        placeholder="e.g. Metformin"
        autoCapitalize="words"
        error={tried && !name.trim() ? 'Enter the medicine name.' : null}
      />
      <TextField
        label="Dose (optional)"
        value={dose}
        onChangeText={setDose}
        maxLength={MEDICINE_LIMITS.doseMax}
        placeholder="e.g. 1 tablet"
        hint="As your doctor or the label says."
      />

      <AppText variant="caption" style={styles.label}>
        Remind me at
      </AppText>
      <View style={styles.chips}>
        {allTimes.map((t) => (
          <Chip
            key={t}
            label={formatTime(t)}
            selected={times.includes(t)}
            onPress={() => toggle(t)}
            disabled={!times.includes(t) && times.length >= MEDICINE_LIMITS.timesMax}
          />
        ))}
      </View>
      <View style={[styles.customRow, styles.mt12]}>
        <View style={styles.flex}>
          <TextField
            label="Another time (24-hour)"
            value={custom}
            onChangeText={(v) => {
              setCustom(v);
              setCustomError(null);
            }}
            placeholder="HH:MM"
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            error={customError}
            onSubmitEditing={addCustom}
          />
        </View>
        <Button label="Add time" size="sm" variant="secondary" onPress={addCustom} style={styles.addTime} />
      </View>
      {tried && times.length === 0 ? (
        <AppText variant="caption" tone="danger">
          Choose at least one time.
        </AppText>
      ) : null}

      <AppText variant="caption" style={[styles.label, styles.mt12]}>
        In the notification
      </AppText>
      <RadioOption
        title="Don’t show the name"
        description="“Time for your medicine.” Nothing private on the lock screen."
        icon="eye-off-outline"
        selected={!showName}
        onPress={() => setShowName(false)}
      />
      <View style={styles.mt8} />
      <RadioOption
        title="Show the name"
        description={`“Time for ${name.trim() || 'Metformin'}${dose.trim() ? `, ${dose.trim()}` : ''}.”`}
        icon="eye-outline"
        selected={showName}
        onPress={() => setShowName(true)}
      />

      <Button label="Save medicine" icon="add" fullWidth loading={saving} onPress={save} style={styles.mt16} />
    </Card>
  );
}

function Chip({
  label,
  selected,
  onPress,
  disabled = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled }}
      style={[styles.chip, selected && styles.chipSelected, disabled && styles.disabled]}
    >
      {selected ? <Ionicons name="checkmark" size={16} color={colors.primary} /> : null}
      <AppText variant="caption" tone={selected ? 'primary' : 'muted'} style={styles.bold}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  bold: { fontWeight: '700' },
  label: { fontWeight: '700', color: colors.text, marginBottom: space.xs + 2 },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  customRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  addTime: { marginTop: 26 },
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
  disabled: { opacity: 0.4 },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: touch.min },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { opacity: 0.7 },
  iconButton: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
});
