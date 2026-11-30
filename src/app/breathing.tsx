import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import {
  AppText,
  Button,
  Card,
  Screen,
  ScreenHeader,
  SectionHeader,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

/**
 * Guided breathing — runs entirely on the device, nothing is saved.
 * Two widely used paced-breathing patterns; no health claims are made.
 */

type Phase = { key: 'in' | 'hold' | 'out' | 'rest'; label: string; seconds: number };

const PATTERNS: { id: string; name: string; description: string; phases: Phase[] }[] = [
  {
    id: 'calm',
    name: 'Calm breathing',
    description: 'Breathe in for 4, out for 6. A slower out-breath feels settling for many people.',
    phases: [
      { key: 'in', label: 'Breathe in', seconds: 4 },
      { key: 'out', label: 'Breathe out', seconds: 6 },
    ],
  },
  {
    id: 'box',
    name: 'Box breathing',
    description: 'In 4, hold 4, out 4, hold 4. Even and steady, easy to remember.',
    phases: [
      { key: 'in', label: 'Breathe in', seconds: 4 },
      { key: 'hold', label: 'Hold', seconds: 4 },
      { key: 'out', label: 'Breathe out', seconds: 4 },
      { key: 'rest', label: 'Hold', seconds: 4 },
    ],
  },
];

const DURATIONS = [1, 3, 5];

export default function BreathingScreen() {
  const [patternId, setPatternId] = useState('calm');
  const [minutes, setMinutes] = useState(3);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [finished, setFinished] = useState(false);

  const pattern = PATTERNS.find((p) => p.id === patternId) ?? PATTERNS[0];
  const scale = useRef(new Animated.Value(0.55)).current;

  // Derive the current phase from elapsed seconds (no chained state updates).
  const total = minutes * 60;
  const cycle = pattern.phases.reduce((s, p) => s + p.seconds, 0);
  let pos = elapsed % cycle;
  let phaseIndex = 0;
  while (pos >= pattern.phases[phaseIndex].seconds) {
    pos -= pattern.phases[phaseIndex].seconds;
    phaseIndex += 1;
  }
  const phaseLeft = pattern.phases[phaseIndex].seconds - pos;
  const totalLeft = Math.max(0, total - elapsed);

  // Stop if the user leaves the screen.
  useFocusEffect(
    React.useCallback(() => {
      return () => setRunning(false);
    }, []),
  );

  // Animate the circle for each phase.
  useEffect(() => {
    if (!running) return;
    const phase = pattern.phases[phaseIndex];
    const to = phase.key === 'in' ? 1 : phase.key === 'out' ? 0.55 : undefined;
    if (to !== undefined) {
      Animated.timing(scale, {
        toValue: to,
        duration: phase.seconds * 1000,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }).start();
    }
    AccessibilityInfo.announceForAccessibility?.(phase.label);
  }, [running, phaseIndex, pattern, scale]);

  // One-second ticker.
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [running]);

  // End of session.
  useEffect(() => {
    if (running && elapsed >= total) {
      setRunning(false);
      setFinished(true);
      Animated.timing(scale, { toValue: 0.55, duration: 600, useNativeDriver: true }).start();
    }
  }, [running, elapsed, total, scale]);

  const start = () => {
    scale.setValue(0.55);
    setFinished(false);
    setElapsed(0);
    setRunning(true);
  };

  const stop = () => {
    setRunning(false);
    Animated.timing(scale, { toValue: 0.55, duration: 400, useNativeDriver: true }).start();
  };

  const phase = pattern.phases[phaseIndex];
  const mm = Math.floor(totalLeft / 60);
  const ss = String(totalLeft % 60).padStart(2, '0');

  return (
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title="Breathe" subtitle="Guided breathing" fallbackHref="/explore" />}>
      {/* Circle */}
      <Card variant="hero" style={styles.stage}>
        <View style={styles.circleWrap}>
          <Animated.View style={[styles.halo, { transform: [{ scale }] }]} />
          <Animated.View style={[styles.circle, { transform: [{ scale }] }]} />
          <View style={styles.centerText} accessibilityLiveRegion="polite">
            {running ? (
              <>
                <AppText variant="title" tone="onDark" align="center">
                  {phase.label}
                </AppText>
                <AppText variant="metric" tone="onDarkAccent" align="center" style={styles.tabular}>
                  {phaseLeft}
                </AppText>
              </>
            ) : finished ? (
              <>
                <Ionicons name="checkmark-circle" size={40} color={palette.limeBright} />
                <AppText variant="heading" tone="onDark" align="center" style={styles.mt8}>
                  Well done
                </AppText>
              </>
            ) : (
              <AppText variant="heading" tone="onDark" align="center">
                Ready when you are
              </AppText>
            )}
          </View>
        </View>

        <AppText tone="onDarkMuted" align="center" style={styles.tabular}>
          {running ? `${mm}:${ss} left` : finished ? `${minutes} minute${minutes === 1 ? '' : 's'} complete` : `${minutes} minute session`}
        </AppText>

        <Button
          label={running ? 'Stop' : finished ? 'Go again' : 'Start'}
          icon={running ? 'stop' : 'play'}
          variant="onDark"
          fullWidth
          onPress={running ? stop : start}
          style={styles.mt16}
        />
      </Card>

      {/* Settings */}
      <SectionHeader title="Pattern" />
      <View style={styles.options}>
        {PATTERNS.map((p) => {
          const selected = p.id === patternId;
          return (
            <Pressable
              key={p.id}
              disabled={running}
              onPress={() => setPatternId(p.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: running }}
              aria-checked={selected}
              style={[styles.option, selected && styles.optionOn, running && styles.disabled]}
            >
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{p.name}</AppText>
                <AppText variant="caption" tone="muted">
                  {p.description}
                </AppText>
              </View>
              <Ionicons
                name={selected ? 'radio-button-on' : 'radio-button-off'}
                size={22}
                color={selected ? colors.primary : colors.textSubtle}
              />
            </Pressable>
          );
        })}
      </View>

      <SectionHeader title="Length" />
      <View style={styles.durations} accessibilityRole="radiogroup">
        {DURATIONS.map((m) => {
          const selected = m === minutes;
          return (
            <Pressable
              key={m}
              disabled={running}
              onPress={() => setMinutes(m)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: running }}
              aria-checked={selected}
              style={[styles.duration, selected && styles.optionOn, running && styles.disabled]}
            >
              <AppText variant="bodyStrong" tone={selected ? 'primary' : 'default'}>
                {m} min
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <Card variant="muted" style={styles.mt16}>
        <View style={styles.row}>
          <Ionicons name="information-circle-outline" size={20} color={colors.textMuted} />
          <AppText variant="caption" tone="muted" style={styles.flex}>
            Sit comfortably and breathe gently through your nose if you can. If you feel dizzy or
            uncomfortable, stop and breathe normally. This is a relaxation exercise, not a
            treatment.
          </AppText>
        </View>
      </Card>
    </Screen>
  );
}

const CIRCLE = 220;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  mt8: { marginTop: space.sm },
  mt16: { marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  stage: { padding: space.xl, borderRadius: radius.xl, alignItems: 'stretch' },
  circleWrap: {
    height: CIRCLE + 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.md,
  },
  halo: {
    position: 'absolute',
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    backgroundColor: palette.midnight3,
  },
  circle: {
    position: 'absolute',
    width: CIRCLE * 0.82,
    height: CIRCLE * 0.82,
    borderRadius: (CIRCLE * 0.82) / 2,
    backgroundColor: palette.midnight2,
    borderWidth: 3,
    borderColor: palette.tealBright,
  },
  centerText: { alignItems: 'center', paddingHorizontal: space.lg },
  options: { gap: space.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  optionOn: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primarySoft },
  disabled: { opacity: 0.5 },
  durations: { flexDirection: 'row', gap: space.sm },
  duration: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
