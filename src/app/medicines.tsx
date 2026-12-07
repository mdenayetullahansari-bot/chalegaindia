import React, { useCallback, useState } from 'react';
import { AppState, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { confirmDestructive, showNotice } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import { useT } from '@/lib/i18n';
import {
  MEDICINE_LIMITS,
  Medicine,
  ReminderPermission,
  addMedicine,
  deleteMedicine,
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

/** "20:30" -> "8:30 pm" in the app language. */
const formatTime = (hhmm: string, t: ReturnType<typeof useT>) => {
  const [h, m] = hhmm.split(':').map(Number);
  return t.dates.time(h, m);
};

export default function MedicinesScreen() {
  const t = useT();
  if (!FEATURES.medicineReminders) return <FeatureUnavailable title={t.medicines.title} fallbackHref="/explore" />;
  return <Medicines />;
}

function Medicines() {
  const router = useRouter();
  const t = useT();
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
      title: t.medicines.removeTitle(m.name),
      message: t.medicines.removeBody,
      confirmLabel: t.medicines.remove,
      onConfirm: async () => {
        try {
          setMedicines(await deleteMedicine(m.id));
        } catch (e) {
          showNotice(t.medicines.notRemoved, e instanceof Error ? e.message : t.medicines.tryAgain);
        }
      },
    });
  };

  const header = <ScreenHeader title={t.medicines.title} subtitle={t.medicines.subtitle} fallbackHref="/explore" />;

  if (!available) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="download-outline"
            title={t.medicines.updateTitle}
            message={t.medicines.updateBody}
            actionLabel={t.medicines.goHealth}
            onAction={() => router.replace('/explore')}
          />
        </Card>
      </Screen>
    );
  }

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={t.medicines.loading} />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title={t.medicines.signInTitle}
            message={t.medicines.signInBody}
            actionLabel={t.medicines.goHealth}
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
          <ErrorState title={t.medicines.loadError} onRetry={() => { setStatus('loading'); load(); }} />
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
                <AppText variant="bodyStrong">{t.medicines.offTitle}</AppText>
                <AppText variant="caption" tone="muted">
                  {permission === 'denied' ? t.medicines.offDenied : t.medicines.offAsk}
                </AppText>
              </View>
            </View>
            {permission === 'denied' ? (
              <Button label={t.medicines.openSettings} size="sm" onPress={() => Linking.openSettings()} style={styles.mt12} />
            ) : (
              <Button label={t.medicines.allow} size="sm" icon="notifications" onPress={askPermission} style={styles.mt12} />
            )}
          </Card>
        ) : null}

        <SectionHeader title={t.medicines.yours} />
        {medicines.length === 0 ? (
          <Card>
            <EmptyState icon="medkit-outline" title={t.medicines.emptyTitle} message={t.medicines.emptyBody} />
          </Card>
        ) : (
          <Card padded={false}>
            {medicines.map((m, i) => (
              <View key={m.id} style={[styles.entryRow, i > 0 && styles.divider]}>
                <IconBadge name="medical" tone="info" />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{m.name}</AppText>
                  <AppText variant="caption" tone="muted">
                    {[m.dose, m.times.map((x) => formatTime(x, t)).join(', ')].filter(Boolean).join(' · ')}
                  </AppText>
                  {!m.showName ? (
                    <AppText variant="caption" tone="subtle">
                      {t.medicines.nameHidden}
                    </AppText>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => remove(m)}
                  accessibilityRole="button"
                  accessibilityLabel={t.medicines.removeA11y(m.name)}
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
            <SectionHeader title={t.medicines.addTitle} />
            <AddMedicineForm onAdded={setMedicines} />
          </>
        ) : (
          <AppText variant="caption" tone="muted" style={styles.mt12}>
            {t.medicines.limitReached(MEDICINE_LIMITS.medicinesMax)}
          </AppText>
        )}

        {Platform.OS === 'android' && medicines.length > 0 ? (
          <AppText variant="caption" tone="muted" style={styles.mt16}>
            {t.medicines.lateBefore}{' '}
            <AppText variant="caption" tone="primary" style={styles.bold} onPress={() => Linking.openSettings()}>
              {t.medicines.openSettings}
            </AppText>{' '}
            {t.medicines.lateAfter}
          </AppText>
        ) : null}

        <AppText variant="caption" tone="subtle" style={styles.mt16}>
          {t.medicines.disclaimer}
        </AppText>
      </Screen>
    </KeyboardAvoidingView>
  );
}

function AddMedicineForm({ onAdded }: { onAdded: (list: Medicine[]) => void }) {
  const t = useT();
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [times, setTimes] = useState<string[]>(['08:00']);
  const [custom, setCustom] = useState('');
  // Which problem, not its text, so the message follows the app language.
  const [customError, setCustomError] = useState<'format' | 'tooMany' | null>(null);
  const [showName, setShowName] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);

  const problem = validateMedicine({ name, dose, times, showName }, t.medicines);

  const toggle = (time: string) =>
    setTimes((cur) => (cur.includes(time) ? cur.filter((x) => x !== time) : [...cur, time].sort()));

  const addCustom = () => {
    const time = normaliseTime(custom);
    if (!time) {
      setCustomError('format');
      return;
    }
    if (!times.includes(time) && times.length >= MEDICINE_LIMITS.timesMax) {
      setCustomError('tooMany');
      return;
    }
    setCustomError(null);
    setCustom('');
    setTimes((cur) => (cur.includes(time) ? cur : [...cur, time].sort()));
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
      showNotice(t.medicines.notSaved, e instanceof Error ? e.message : t.medicines.tryAgain);
    } finally {
      setSaving(false);
    }
  };

  const allTimes = [...new Set([...PRESET_TIMES, ...times])].sort();

  return (
    <Card>
      <TextField
        label={t.medicines.nameLabel}
        value={name}
        onChangeText={setName}
        maxLength={MEDICINE_LIMITS.nameMax}
        placeholder={t.medicines.namePlaceholder}
        autoCapitalize="words"
        error={tried && !name.trim() ? t.medicines.errName : null}
      />
      <TextField
        label={t.medicines.doseLabel}
        value={dose}
        onChangeText={setDose}
        maxLength={MEDICINE_LIMITS.doseMax}
        placeholder={t.medicines.dosePlaceholder}
        hint={t.medicines.doseHint}
      />

      <AppText variant="caption" style={styles.label}>
        {t.medicines.remindAt}
      </AppText>
      <View style={styles.chips}>
        {allTimes.map((time) => (
          <Chip
            key={time}
            label={formatTime(time, t)}
            selected={times.includes(time)}
            onPress={() => toggle(time)}
            disabled={!times.includes(time) && times.length >= MEDICINE_LIMITS.timesMax}
          />
        ))}
      </View>
      <View style={[styles.customRow, styles.mt12]}>
        <View style={styles.flex}>
          <TextField
            label={t.medicines.anotherTime}
            value={custom}
            onChangeText={(v) => {
              setCustom(v);
              setCustomError(null);
            }}
            placeholder="HH:MM"
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            error={
              customError === 'format'
                ? t.medicines.errCustomTime
                : customError === 'tooMany'
                  ? t.medicines.errTooManyTimes(MEDICINE_LIMITS.timesMax)
                  : null
            }
            onSubmitEditing={addCustom}
          />
        </View>
        <Button label={t.medicines.addTime} size="sm" variant="secondary" onPress={addCustom} style={styles.addTime} />
      </View>
      {tried && times.length === 0 ? (
        <AppText variant="caption" tone="danger">
          {t.medicines.errNoTime}
        </AppText>
      ) : null}

      <AppText variant="caption" style={[styles.label, styles.mt12]}>
        {t.medicines.inNotification}
      </AppText>
      <RadioOption
        title={t.medicines.hideTitle}
        description={t.medicines.hideDesc}
        icon="eye-off-outline"
        selected={!showName}
        onPress={() => setShowName(false)}
      />
      <View style={styles.mt8} />
      <RadioOption
        title={t.medicines.showTitle}
        description={t.medicines.showDesc(`${name.trim() || t.medicines.exampleName}${dose.trim() ? `, ${dose.trim()}` : ''}`)}
        icon="eye-outline"
        selected={showName}
        onPress={() => setShowName(true)}
      />

      <Button label={t.medicines.save} icon="add" fullWidth loading={saving} onPress={save} style={styles.mt16} />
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
