/**
 * Elder mode Home: large text and four big buttons. Today's steps, a one-tap
 * "I'm fine today" check-in for family, SOS, medicines and Record a walk.
 */
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { setElderMode } from '@/lib/elderMode';
import { FEATURES } from '@/lib/features';
import { useT } from '@/lib/i18n';
import { elderCheckIn, getMyElderStatus, type ElderStatus } from '@/services/communityService';
import { AppText, ProgressBar, Screen, colors, palette, radius, space } from '@/ui';

type Props = { steps: number; goal: number; name: string };

function BigButton({
  icon,
  label,
  color,
  onPress,
  disabled,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  color: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.big, { backgroundColor: color }, (pressed || disabled) && styles.pressed]}
    >
      <Ionicons name={icon} size={34} color={palette.white} />
      <AppText style={styles.bigText}>{label}</AppText>
    </Pressable>
  );
}

export function ElderHome({ steps, goal, name }: Props) {
  const router = useRouter();
  const w = useT().elderHome;
  const [status, setStatus] = useState<ElderStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useFocusEffect(
    useCallback(() => {
      if (!FEATURES.elderCheckIn) return;
      getMyElderStatus()
        .then(setStatus)
        .catch(() => setStatus(null));
    }, []),
  );

  const checkIn = async () => {
    if (!status?.enabled) {
      router.push('/elder-checkin');
      return;
    }
    try {
      setBusy(true);
      await elderCheckIn();
      setStatus(await getMyElderStatus());
      setMessage(w.thanks);
    } catch {
      setMessage(w.tryAgain);
    } finally {
      setBusy(false);
    }
  };

  const go = (path: Href) => router.push(path);
  const fmt = (n: number) => n.toLocaleString('en-IN');

  return (
    <Screen>
      <AppText style={styles.hello} accessibilityRole="header">
        {name ? w.hello(name) : w.helloPlain}
      </AppText>

      <View style={styles.stepsCard}>
        <AppText style={styles.stepsLabel}>{w.stepsToday}</AppText>
        <AppText style={styles.steps}>{fmt(steps)}</AppText>
        <ProgressBar value={goal > 0 ? steps / goal : 0} height={14} />
        <AppText style={styles.goal}>{w.goal(fmt(goal))}</AppText>
      </View>

      {FEATURES.elderCheckIn ? (
        status?.checked_in_today ? (
          <View style={styles.done}>
            <Ionicons name="checkmark-circle" size={34} color={colors.success} />
            <AppText style={styles.doneText}>{w.checkedIn}</AppText>
          </View>
        ) : (
          <BigButton icon="happy" label={status?.enabled ? w.imFine : w.setUpCheckIn} color={colors.success} onPress={checkIn} disabled={busy} />
        )
      ) : null}
      {message ? <AppText style={styles.message}>{message}</AppText> : null}

      <BigButton icon="alert-circle" label={w.sos} color={colors.danger} onPress={() => go('/sos')} />
      <BigButton icon="medkit" label={w.medicines} color={colors.info} onPress={() => go('/medicines')} />
      <BigButton icon="walk" label={w.walk} color={colors.primary} onPress={() => go('/record-walk')} />

      <Pressable onPress={() => setElderMode(false)} accessibilityRole="button" style={styles.switch}>
        <AppText style={styles.switchText}>{w.fullApp}</AppText>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hello: { fontSize: 30, lineHeight: 38, fontWeight: '800', color: colors.text, marginBottom: space.lg },
  stepsCard: { backgroundColor: colors.hero, borderRadius: radius.xl, padding: space.xl, gap: space.sm, marginBottom: space.lg },
  stepsLabel: { fontSize: 20, color: colors.textOnDarkMuted, fontWeight: '600' },
  steps: { fontSize: 56, lineHeight: 64, fontWeight: '800', color: colors.textOnDark, fontVariant: ['tabular-nums'] },
  goal: { fontSize: 18, color: colors.textOnDarkMuted },
  big: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 80,
    borderRadius: radius.xl,
    paddingHorizontal: space.xl,
    marginBottom: space.md,
  },
  pressed: { opacity: 0.8 },
  bigText: { fontSize: 24, fontWeight: '800', color: palette.white, flex: 1 },
  done: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 80,
    borderRadius: radius.xl,
    paddingHorizontal: space.xl,
    marginBottom: space.md,
    backgroundColor: colors.successSoft,
  },
  doneText: { fontSize: 22, fontWeight: '700', color: colors.success, flex: 1 },
  message: { fontSize: 18, color: colors.textMuted, marginBottom: space.md },
  switch: { alignItems: 'center', paddingVertical: space.lg },
  switchText: { fontSize: 18, color: colors.primary, fontWeight: '700' },
});
