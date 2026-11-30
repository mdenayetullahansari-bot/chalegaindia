import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import {
  AppText,
  Button,
  Card,
  IconBadge,
  ProgressBar,
  Screen,
  ScreenHeader,
  SectionHeader,
  colors,
  palette,
  radius,
  space,
} from '@/ui';
import type { IconName } from '@/ui';

/**
 * A short, gentle movement break for people who sit for long periods.
 * Runs on-device; nothing is saved. General movement guidance only.
 */

type Move = { title: string; how: string; seconds: number; icon: IconName };

const MOVES: Move[] = [
  {
    title: 'Neck tilt',
    how: 'Slowly tilt your head towards one shoulder, pause, then the other side. Keep your shoulders relaxed.',
    seconds: 30,
    icon: 'happy-outline',
  },
  {
    title: 'Shoulder rolls',
    how: 'Roll your shoulders up, back and down in slow circles. Switch direction halfway.',
    seconds: 30,
    icon: 'sync-outline',
  },
  {
    title: 'Overhead reach',
    how: 'Interlace your fingers and reach your arms up overhead. Breathe slowly and lengthen through your sides.',
    seconds: 30,
    icon: 'arrow-up-outline',
  },
  {
    title: 'Seated twist',
    how: 'Sit tall, place one hand on the opposite knee and gently turn your upper body. Switch sides halfway.',
    seconds: 30,
    icon: 'refresh-outline',
  },
  {
    title: 'Ankle circles',
    how: 'Lift one foot slightly and draw slow circles with your ankle. Switch feet halfway.',
    seconds: 30,
    icon: 'footsteps-outline',
  },
  {
    title: 'Stand and march',
    how: 'Stand up and march gently on the spot, swinging your arms. Hold a chair or wall for balance if needed.',
    seconds: 45,
    icon: 'walk-outline',
  },
];

const TOTAL = MOVES.reduce((s, m) => s + m.seconds, 0);

export default function StretchBreakScreen() {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [finished, setFinished] = useState(false);

  useFocusEffect(
    React.useCallback(() => {
      return () => setRunning(false);
    }, []),
  );

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (running && elapsed >= TOTAL) {
      setRunning(false);
      setFinished(true);
    }
  }, [running, elapsed]);

  // Derive the current move from elapsed time.
  let pos = Math.min(elapsed, TOTAL - 1);
  let index = 0;
  while (index < MOVES.length - 1 && pos >= MOVES[index].seconds) {
    pos -= MOVES[index].seconds;
    index += 1;
  }
  const move = MOVES[index];
  const moveLeft = move.seconds - pos;

  useEffect(() => {
    if (running) AccessibilityInfo.announceForAccessibility?.(`${move.title}. ${move.how}`);
  }, [running, index, move]);

  const start = () => {
    setFinished(false);
    setElapsed(0);
    setRunning(true);
  };

  const skip = () => {
    const nextStart = MOVES.slice(0, index + 1).reduce((s, m) => s + m.seconds, 0);
    setElapsed(Math.min(nextStart, TOTAL));
  };

  const totalLeft = Math.max(0, TOTAL - elapsed);

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title="Stretch break" subtitle="About 3 minutes · no equipment" fallbackHref="/explore" />}
    >
      <Card variant="hero" style={styles.stage}>
        {running ? (
          <>
            <View style={styles.rowBetween}>
              <AppText variant="overline" tone="onDarkMuted">
                Move {index + 1} of {MOVES.length}
              </AppText>
              <AppText variant="caption" tone="onDarkMuted" style={styles.tabular}>
                {Math.floor(totalLeft / 60)}:{String(totalLeft % 60).padStart(2, '0')} left
              </AppText>
            </View>
            <View style={styles.moveIcon}>
              <Ionicons name={move.icon} size={40} color={palette.midnight} />
            </View>
            <AppText variant="title" tone="onDark" align="center" accessibilityLiveRegion="polite">
              {move.title}
            </AppText>
            <AppText tone="onDarkMuted" align="center" style={styles.mt8}>
              {move.how}
            </AppText>
            <AppText variant="metric" tone="onDarkAccent" align="center" style={[styles.mt12, styles.tabular]}>
              {moveLeft}
            </AppText>
            <View style={styles.mt12}>
              <ProgressBar
                value={elapsed / TOTAL}
                color={palette.tealBright}
                track={palette.midnight3}
                accessibilityLabel="Stretch break progress"
              />
            </View>
            <View style={styles.controls}>
              <Button label="Stop" variant="secondary" icon="stop" onPress={() => setRunning(false)} style={styles.flex} fullWidth />
              {index < MOVES.length - 1 ? (
                <Button label="Next move" variant="onDark" icon="play-skip-forward" onPress={skip} style={styles.flex} fullWidth />
              ) : null}
            </View>
          </>
        ) : finished ? (
          <View style={styles.center}>
            <Ionicons name="checkmark-circle" size={48} color={palette.limeBright} />
            <AppText variant="title" tone="onDark" align="center" style={styles.mt8}>
              Break complete
            </AppText>
            <AppText tone="onDarkMuted" align="center" style={styles.mt4}>
              A few minutes of movement every hour or so helps break up long periods of sitting.
            </AppText>
            <Button label="Do it again" variant="onDark" icon="refresh" fullWidth onPress={start} style={styles.mt16} />
          </View>
        ) : (
          <View style={styles.center}>
            <AppText variant="title" tone="onDark" align="center">
              Sitting for a while?
            </AppText>
            <AppText tone="onDarkMuted" align="center" style={styles.mt4}>
              Six gentle moves you can do at your desk or at home. The timer guides you through each
              one.
            </AppText>
            <Button label="Start break" variant="onDark" icon="play" fullWidth onPress={start} style={styles.mt16} />
          </View>
        )}
      </Card>

      <SectionHeader title="The moves" />
      <Card padded={false}>
        {MOVES.map((m, i) => (
          <View key={m.title} style={[styles.moveRow, i > 0 && styles.divider, running && i === index && styles.current]}>
            <IconBadge name={m.icon} tone={running && i < index ? 'success' : 'primary'} size="sm" />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{m.title}</AppText>
              <AppText variant="caption" tone="muted">
                {m.how}
              </AppText>
            </View>
            <AppText variant="caption" tone="muted" style={styles.tabular}>
              {m.seconds}s
            </AppText>
          </View>
        ))}
      </Card>

      <Card variant="muted" style={styles.mt16}>
        <View style={styles.row}>
          <Ionicons name="information-circle-outline" size={20} color={colors.textMuted} />
          <AppText variant="caption" tone="muted" style={styles.flex}>
            Move slowly and only as far as feels comfortable. Stop any movement that causes pain. If
            you have an injury or a health condition, check with a healthcare professional first.
          </AppText>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stage: { padding: space.xl, borderRadius: radius.xl },
  center: { alignItems: 'center' },
  moveIcon: {
    alignSelf: 'center',
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: palette.limeBright,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: space.lg,
  },
  controls: { flexDirection: 'row', gap: space.sm, marginTop: space.lg },
  moveRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  current: { backgroundColor: colors.primarySoft },
});
