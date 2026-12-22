/**
 * Chalega fitness check: walk at your usual comfortable-but-quick pace for 6
 * minutes. Steps per minute give a level and a plan: a daily step goal you
 * can reach, and minutes a day at a target pace. Do it again in 4 weeks.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Vibration, View } from 'react-native';
import { Pedometer } from 'expo-sensors';
import { useFocusEffect, useRouter } from 'expo-router';

import { notify } from '@/components/admin/adminDialogs';
import { CHECK_SECONDS, MIN_CHECK_SECONDS, cadenceOf, planFromCheck, type FitnessPlan } from '@/lib/fitnessPlan';
import { planGoal } from '@/lib/goalPlan';
import { readStepsBetween } from '@/lib/healthConnect';
import { getStrings, useT } from '@/lib/i18n';
import { listMyFitnessChecks, loadPlanInputs, saveFitnessCheck, type FitnessCheck } from '@/services/fitnessCheckService';
import { AppText, Button, Card, ListRow, LoadingState, ProgressBar, Screen, ScreenHeader, StatusPill, colors, radius, space } from '@/ui';

type Phase = 'intro' | 'running' | 'result';
const fc = () => getStrings().fitnessCheck;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function FitnessCheckScreen() {
  const w = useT().fitnessCheck;
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('intro');
  const [history, setHistory] = useState<FitnessCheck[]>([]);
  const [loading, setLoading] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [steps, setSteps] = useState(0);
  const [result, setResult] = useState<{ steps: number; seconds: number; plan: FitnessPlan } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const startedAt = useRef(0);
  const stepsRef = useRef(0);
  const sub = useRef<{ remove: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      setHistory(await listMyFitnessChecks());
    } catch (e) {
      console.warn('[FITNESS_CHECK] History failed:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadHistory();
    }, [loadHistory]),
  );

  const stopSensors = useCallback(() => {
    sub.current?.remove();
    sub.current = null;
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => stopSensors, [stopSensors]);

  const finish = useCallback(async () => {
    stopSensors();
    Vibration.vibrate([0, 400, 200, 400]);
    const seconds = Math.min(Math.round((Date.now() - startedAt.current) / 1000), CHECK_SECONDS);
    // Health Connect may have counted steps the live sensor missed with the screen off.
    const fromHealth = await readStepsBetween(new Date(startedAt.current), new Date()).catch(() => null);
    const counted = Math.max(stepsRef.current, fromHealth ?? 0);
    if (seconds < MIN_CHECK_SECONDS) {
      setPhase('intro');
      notify(fc().tooShort, fc().title);
      return;
    }
    const inputs = await loadPlanInputs().catch(() => ({ age: null, recent: [] as number[] }));
    const plan = planFromCheck(cadenceOf(counted, seconds), planGoal(inputs.recent, inputs.age));
    setResult({ steps: counted, seconds, plan });
    setSaved(false);
    setPhase('result');
  }, [stopSensors]);

  const start = async () => {
    if (Platform.OS === 'web' || !(await Pedometer.isAvailableAsync().catch(() => false))) {
      notify(fc().noSensor, fc().title);
      return;
    }
    const permission = await Pedometer.requestPermissionsAsync().catch(() => ({ granted: false }));
    if (!permission.granted) {
      notify(fc().noPermission, fc().title);
      return;
    }
    stepsRef.current = 0;
    setSteps(0);
    setElapsed(0);
    startedAt.current = Date.now();
    sub.current = Pedometer.watchStepCount((r) => {
      stepsRef.current = r.steps;
      setSteps(r.steps);
    });
    timer.current = setInterval(() => {
      const s = (Date.now() - startedAt.current) / 1000;
      setElapsed(s);
      if (s >= CHECK_SECONDS) void finish();
    }, 1000);
    setPhase('running');
  };

  const save = async (applyGoal: boolean) => {
    if (!result) return;
    try {
      setSaving(true);
      await saveFitnessCheck(result.steps, result.seconds, applyGoal ? result.plan.goal : null);
      setSaved(true);
      await loadHistory();
      notify(applyGoal ? fc().savedWithGoal(result.plan.goal.toLocaleString('en-IN')) : fc().saved, fc().title);
    } catch (e) {
      const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : '';
      notify(msg.includes('3 times') ? fc().limit : fc().saveFailed, fc().title);
    } finally {
      setSaving(false);
    }
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/walking" />;
  const fmt = (n: number) => n.toLocaleString('en-IN');
  const last = history[0];
  const previous = result && saved ? history[1] : history[0];

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (phase === 'running') {
    const left = Math.max(CHECK_SECONDS - elapsed, 0);
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card variant="hero" style={styles.center}>
          <AppText variant="overline" tone="onDarkMuted">
            {w.timeLeft}
          </AppText>
          <AppText variant="metric" tone="onDark" style={styles.big}>
            {clock(left)}
          </AppText>
          <AppText tone="onDarkMuted">{w.stepsSoFar(fmt(steps))}</AppText>
        </Card>
        <View style={styles.mt}>
          <ProgressBar value={elapsed / CHECK_SECONDS} />
        </View>
        <Card variant="muted" style={[styles.gap, styles.mt]}>
          <AppText>{w.duringTip}</AppText>
          <AppText variant="caption" tone="muted">
            {w.screenOn}
          </AppText>
        </Card>
        <View style={styles.mt}>
          <Button label={w.stopEarly} variant="secondary" fullWidth onPress={() => void finish()} />
        </View>
        <AppText variant="caption" tone="danger" align="center" style={styles.mt}>
          {w.stopIfUnwell}
        </AppText>
      </Screen>
    );
  }

  if (phase === 'result' && result) {
    const p = result.plan;
    const change = previous ? p.cadence - previous.cadence : null;
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card variant="hero" style={styles.gap}>
          <AppText variant="overline" tone="onDarkMuted">
            {w.yourLevel}
          </AppText>
          <AppText variant="title" tone="onDark">
            {w.levels[p.level]}
          </AppText>
          <AppText tone="onDarkMuted">{w.resultLine(fmt(result.steps), clock(result.seconds), p.cadence)}</AppText>
          {change !== null ? (
            <AppText tone="onDarkAccent">{change >= 0 ? w.better(change) : w.lower(-change)}</AppText>
          ) : null}
        </Card>

        <AppText style={styles.mt}>{w.levelNotes[p.level]}</AppText>

        <AppText variant="heading" accessibilityRole="header" style={styles.section}>
          {w.planTitle}
        </AppText>
        <Card padded={false}>
          <ListRow icon="footsteps" tone="success" title={w.planGoal(fmt(p.goal))} subtitle={w.planGoalSub} />
          <ListRow divider icon="speedometer" tone="points" title={w.planPace(p.minutesPerDay, p.targetCadence)} subtitle={w.planPaceSub} />
          <ListRow divider icon="calendar" tone="info" title={w.planRetest(p.retestOn)} subtitle={w.planRetestSub} />
        </Card>

        <View style={[styles.gap, styles.mt]}>
          {saved ? (
            <StatusPill label={w.savedPill} tone="success" icon="checkmark-circle" />
          ) : (
            <>
              <Button label={w.useGoal(fmt(p.goal))} icon="flag" loading={saving} onPress={() => save(true)} />
              <Button label={w.saveOnly} variant="ghost" disabled={saving} onPress={() => save(false)} />
            </>
          )}
          <Button label={w.done} variant="secondary" onPress={() => router.back()} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card variant="hero" style={styles.gap}>
        <AppText variant="subheading" tone="onDark">
          {w.heroTitle}
        </AppText>
        <AppText tone="onDarkMuted">{w.heroBody}</AppText>
      </Card>

      <Card style={[styles.gap, styles.mt]}>
        <AppText variant="bodyStrong">{w.howTitle}</AppText>
        {w.steps.map((s, i) => (
          <View key={i} style={styles.stepRow}>
            <View style={styles.num}>
              <AppText variant="caption" style={styles.numText}>
                {i + 1}
              </AppText>
            </View>
            <AppText style={styles.flex}>{s}</AppText>
          </View>
        ))}
      </Card>

      <Card variant="muted" style={[styles.gap, styles.mt]}>
        <AppText variant="bodyStrong">{w.safetyTitle}</AppText>
        <AppText variant="caption" tone="muted">
          {w.safety}
        </AppText>
      </Card>

      <View style={styles.mt}>
        <Button label={w.start} icon="play" fullWidth onPress={start} />
      </View>

      {last ? (
        <>
          <AppText variant="heading" accessibilityRole="header" style={styles.section}>
            {w.historyTitle}
          </AppText>
          <Card padded={false}>
            {history.slice(0, 6).map((h, i) => (
              <ListRow
                key={h.id}
                divider={i > 0}
                icon="pulse"
                tone="primary"
                title={`${w.levels[h.level]} · ${w.perMinute(h.cadence)}`}
                subtitle={new Date(h.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
              />
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  mt: { marginTop: space.lg },
  section: { marginTop: space.xxl, marginBottom: space.md },
  center: { alignItems: 'center', gap: space.sm, paddingVertical: space.xxl },
  big: { fontSize: 56, lineHeight: 64 },
  flex: { flex: 1 },
  stepRow: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  num: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numText: { fontWeight: '700', color: colors.primary },
});
