import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT } from '@/lib/i18n';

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

type MoveId = 'neck' | 'shoulders' | 'reach' | 'twist' | 'ankles' | 'march';
/** Title and how-to come from t.stretch.moves[id]. */
type Move = { id: MoveId; seconds: number; icon: IconName };

const MOVES: Move[] = [
  { id: 'neck', seconds: 30, icon: 'happy-outline' },
  { id: 'shoulders', seconds: 30, icon: 'sync-outline' },
  { id: 'reach', seconds: 30, icon: 'arrow-up-outline' },
  { id: 'twist', seconds: 30, icon: 'refresh-outline' },
  { id: 'ankles', seconds: 30, icon: 'footsteps-outline' },
  { id: 'march', seconds: 45, icon: 'walk-outline' },
];

const TOTAL = MOVES.reduce((s, m) => s + m.seconds, 0);

export default function StretchBreakScreen() {
  const w = useT().stretch;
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
  const moveText = w.moves[move.id];
  const moveLeft = move.seconds - pos;

  useEffect(() => {
    if (running) AccessibilityInfo.announceForAccessibility?.(`${moveText.title}. ${moveText.how}`);
  }, [running, index, moveText]);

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
      header={<ScreenHeader title={w.header} subtitle={w.headerSub} fallbackHref="/explore" />}
    >
      <Card variant="hero" style={styles.stage}>
        {running ? (
          <>
            <View style={styles.rowBetween}>
              <AppText variant="overline" tone="onDarkMuted">
                {w.moveOf(index + 1, MOVES.length)}
              </AppText>
              <AppText variant="caption" tone="onDarkMuted" style={styles.tabular}>
                {w.left(`${Math.floor(totalLeft / 60)}:${String(totalLeft % 60).padStart(2, '0')}`)}
              </AppText>
            </View>
            <View style={styles.moveIcon}>
              <Ionicons name={move.icon} size={40} color={palette.midnight} />
            </View>
            <AppText variant="title" tone="onDark" align="center" accessibilityLiveRegion="polite">
              {moveText.title}
            </AppText>
            <AppText tone="onDarkMuted" align="center" style={styles.mt8}>
              {moveText.how}
            </AppText>
            <AppText variant="metric" tone="onDarkAccent" align="center" style={[styles.mt12, styles.tabular]}>
              {moveLeft}
            </AppText>
            <View style={styles.mt12}>
              <ProgressBar
                value={elapsed / TOTAL}
                color={palette.tealBright}
                track={palette.midnight3}
                accessibilityLabel={w.progress}
              />
            </View>
            <View style={styles.controls}>
              <Button label={w.stop} variant="secondary" icon="stop" onPress={() => setRunning(false)} style={styles.flex} fullWidth />
              {index < MOVES.length - 1 ? (
                <Button label={w.next} variant="onDark" icon="play-skip-forward" onPress={skip} style={styles.flex} fullWidth />
              ) : null}
            </View>
          </>
        ) : finished ? (
          <View style={styles.center}>
            <Ionicons name="checkmark-circle" size={48} color={palette.limeBright} />
            <AppText variant="title" tone="onDark" align="center" style={styles.mt8}>
              {w.doneTitle}
            </AppText>
            <AppText tone="onDarkMuted" align="center" style={styles.mt4}>
              {w.doneBody}
            </AppText>
            <Button label={w.again} variant="onDark" icon="refresh" fullWidth onPress={start} style={styles.mt16} />
          </View>
        ) : (
          <View style={styles.center}>
            <AppText variant="title" tone="onDark" align="center">
              {w.introTitle}
            </AppText>
            <AppText tone="onDarkMuted" align="center" style={styles.mt4}>
              {w.introBody}
            </AppText>
            <Button label={w.start} variant="onDark" icon="play" fullWidth onPress={start} style={styles.mt16} />
          </View>
        )}
      </Card>

      <SectionHeader title={w.theMoves} />
      <Card padded={false}>
        {MOVES.map((m, i) => (
          <View key={m.id} style={[styles.moveRow, i > 0 && styles.divider, running && i === index && styles.current]}>
            <IconBadge name={m.icon} tone={running && i < index ? 'success' : 'primary'} size="sm" />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{w.moves[m.id].title}</AppText>
              <AppText variant="caption" tone="muted">
                {w.moves[m.id].how}
              </AppText>
            </View>
            <AppText variant="caption" tone="muted" style={styles.tabular}>
              {w.seconds(m.seconds)}
            </AppText>
          </View>
        ))}
      </Card>

      <Card variant="muted" style={styles.mt16}>
        <View style={styles.row}>
          <Ionicons name="information-circle-outline" size={20} color={colors.textMuted} />
          <AppText variant="caption" tone="muted" style={styles.flex}>
            {w.note}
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
