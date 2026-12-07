/**
 * More → Walk nudges: up to three short walk reminders a day at times the
 * person picks, quiet once today's goal is reached. See src/lib/walkNudges.ts.
 */
import React, { useCallback, useState } from 'react';
import { AppState, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { showNotice } from '@/lib/confirm';
import { useT } from '@/lib/i18n';
import {
  ReminderPermission,
  getReminderPermission,
  notificationsAvailable,
  requestReminderPermission,
} from '@/lib/medicineReminders';
import { NUDGE_MAX, NUDGE_TIMES, getWalkNudgeTimes, setWalkNudgeTimes, syncWalkNudges } from '@/lib/walkNudges';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  IconBadge,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  colors,
  radius,
  space,
  touch,
} from '@/ui';

export default function WalkNudgesScreen() {
  const t = useT();
  const w = t.nudges;
  const available = notificationsAvailable();
  const [times, setTimes] = useState<string[] | null | 'loading'>('loading');
  const [permission, setPermission] = useState<ReminderPermission>('undetermined');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [saved, perm] = await Promise.all([getWalkNudgeTimes(), getReminderPermission()]);
      setTimes(saved);
      setPermission(perm);
    } catch (e) {
      console.log('Walk nudges load failed:', e);
      setTimes([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      // Coming back from Settings may have changed the permission.
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') void load();
      });
      return () => sub.remove();
    }, [load]),
  );

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/more" />;

  if (!available) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState icon="download-outline" title={t.medicines.updateTitle} message={t.medicines.updateBody} />
        </Card>
      </Screen>
    );
  }

  if (times === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (times === null) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState icon="person-outline" title={w.signInTitle} message={w.signInBody} />
        </Card>
      </Screen>
    );
  }

  const toggle = async (time: string) => {
    const next = times.includes(time) ? times.filter((x) => x !== time) : [...times, time];
    if (next.length > NUDGE_MAX) return;
    setSaving(true);
    try {
      setTimes(await setWalkNudgeTimes(next));
    } catch (e) {
      showNotice(w.notSaved, e instanceof Error ? e.message : w.tryAgain);
    } finally {
      setSaving(false);
    }
  };

  const askPermission = async () => {
    const result = await requestReminderPermission();
    setPermission(result);
    if (result === 'granted') await syncWalkNudges();
  };

  const full = times.length >= NUDGE_MAX;

  return (
    <Screen edges={['top', 'bottom']} header={header} onRefresh={load}>
      {permission !== 'granted' ? (
        <Card variant="outline">
          <View style={styles.row}>
            <IconBadge name="notifications-off-outline" tone="warning" />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{t.medicines.offTitle}</AppText>
              <AppText variant="caption" tone="muted">
                {permission === 'denied' ? t.medicines.offDenied : w.offAsk}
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

      <Card style={permission !== 'granted' ? styles.mt12 : undefined}>
        <View style={styles.row}>
          <IconBadge name="walk" tone="success" />
          <AppText style={styles.flex}>{w.intro}</AppText>
        </View>
      </Card>

      <SectionHeader title={w.timesSection} />
      <Card>
        <AppText variant="caption" tone="muted">
          {times.length === 0 ? w.off : w.chosen(times.length, NUDGE_MAX)}
        </AppText>
        <View style={[styles.chips, styles.mt12]}>
          {NUDGE_TIMES.map((time) => {
            const selected = times.includes(time);
            const [h, m] = time.split(':').map(Number);
            return (
              <Chip
                key={time}
                label={t.dates.time(h, m)}
                selected={selected}
                disabled={saving || (!selected && full)}
                onPress={() => toggle(time)}
              />
            );
          })}
        </View>
      </Card>

      <SectionHeader title={w.howSection} />
      <Card>
        {[w.how1, w.how2, w.how3].map((line) => (
          <View key={line} style={[styles.row, styles.howRow]}>
            <Ionicons name="checkmark-circle-outline" size={18} color={colors.success} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              {line}
            </AppText>
          </View>
        ))}
      </Card>
    </Screen>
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
  bold: { fontWeight: '700' },
  mt12: { marginTop: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  howRow: { alignItems: 'flex-start', marginBottom: space.sm },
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
});
