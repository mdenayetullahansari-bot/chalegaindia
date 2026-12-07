import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT, type Strings } from '@/lib/i18n';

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

type Phase = { key: 'in' | 'hold' | 'out' | 'rest'; seconds: number };

/** Names and phase labels come from t.breathe. */
const PATTERNS: { id: 'calm' | 'box'; phases: Phase[] }[] = [
  {
    id: 'calm',
    phases: [
      { key: 'in', seconds: 4 },
      { key: 'out', seconds: 6 },
    ],
  },
  {
    id: 'box',
    phases: [
      { key: 'in', seconds: 4 },
      { key: 'hold', seconds: 4 },
      { key: 'out', seconds: 4 },
      { key: 'rest', seconds: 4 },
    ],
  },
];

const phaseLabel = (w: Strings['breathe'], key: Phase['key']) => (key === 'rest' ? w.phase.hold : w.phase[key]);

const DURATIONS = [1, 3, 5];

export default function BreathingScreen() {
  const w = useT().breathe;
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
    AccessibilityInfo.announceForAccessibility?.(phaseLabel(w, phase.key));
  }, [running, phaseIndex, pattern, scale, w]);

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
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title={w.header} subtitle={w.headerSub} fallbackHref="/explore" />}>
      {/* Circle */}
      <Card variant="hero" style={styles.stage}>
        <View style={styles.circleWrap}>
          <Animated.View style={[styles.halo, { transform: [{ scale }] }]} />
          <Animated.View style={[styles.circle, { transform: [{ scale }] }]} />
          <View style={styles.centerText} accessibilityLiveRegion="polite">
            {running ? (
              <>
                <AppText variant="title" tone="onDark" align="center">
                  {phaseLabel(w, phase.key)}
                </AppText>
                <AppText variant="metric" tone="onDarkAccent" align="center" style={styles.tabular}>
                  {phaseLeft}
                </AppText>
              </>
            ) : finished ? (
              <>
                <Ionicons name="checkmark-circle" size={40} color={palette.limeBright} />
                <AppText variant="heading" tone="onDark" align="center" style={styles.mt8}>
                  {w.wellDone}
                </AppText>
              </>
            ) : (
              <AppText variant="heading" tone="onDark" align="center">
                {w.ready}
              </AppText>
            )}
          </View>
        </View>

        <AppText tone="onDarkMuted" align="center" style={styles.tabular}>
          {running ? w.left(`${mm}:${ss}`) : finished ? w.complete(minutes) : w.session(minutes)}
        </AppText>

        <Button
          label={running ? w.stop : finished ? w.again : w.start}
          icon={running ? 'stop' : 'play'}
          variant="onDark"
          fullWidth
          onPress={running ? stop : start}
          style={styles.mt16}
        />
      </Card>

      {/* Settings */}
      <SectionHeader title={w.pattern} />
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
                <AppText variant="bodyStrong">{p.id === 'calm' ? w.calmName : w.boxName}</AppText>
                <AppText variant="caption" tone="muted">
                  {p.id === 'calm' ? w.calmBody : w.boxBody}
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

      <SectionHeader title={w.length} />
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
                {w.minutes(m)}
              </AppText>
            </Pressable>
          );
        })}
      </View>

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
