import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import {
  MOVES,
  programmeByKey,
  sessionById,
  stepsSeconds,
  type Programme,
  type Session,
  type Step,
} from '@/lib/fitness/programmes';
import { doneToday, nextSession, sessionLabel } from '@/lib/fitness/progress';
import { completeFitnessSession, loadFitness, todayKolkata } from '@/services/fitnessProgressService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  IconBadge,
  LoadingState,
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
 * One session of a fitness programme: a guided, timed routine, or a walk
 * the user ticks off. Finishing saves progress on this phone.
 */
export default function FitnessSessionScreen() {
  const params = useLocalSearchParams();
  if (!FEATURES.fitnessProgrammes) return <FeatureUnavailable title="Fitness programmes" fallbackHref="/explore" />;
  // A new session (new params on the same screen) starts with fresh state.
  return <FitnessSession key={`${String(params.programme)}/${String(params.session)}`} />;
}

type Check = { kind: 'loading' } | { kind: 'ready' } | { kind: 'blocked'; title: string; message: string };

function FitnessSession() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const key = typeof params.programme === 'string' ? params.programme : '';
  const sessionId = typeof params.session === 'string' ? params.session : '';
  const programme = programmeByKey(key);
  const session = programme ? sessionById(programme, sessionId) : undefined;

  const [check, setCheck] = useState<Check>({ kind: 'loading' });
  const [saved, setSaved] = useState<{ finishedProgramme: boolean } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Only the programme's next session, and only if none was done today.
  useFocusEffect(
    useCallback(() => {
      if (!programme || !session) return;
      let live = true;
      loadFitness()
        .then((state) => {
          if (!live) return;
          const a = state.active;
          if (!a || a.key !== programme.key) {
            setCheck({ kind: 'blocked', title: 'Programme not started', message: 'Start this programme first.' });
          } else if (nextSession(programme, a)?.id !== session.id) {
            setCheck({ kind: 'blocked', title: 'Not this session', message: 'Do the sessions in order, one a day.' });
          } else if (doneToday(a, todayKolkata())) {
            setCheck({ kind: 'blocked', title: 'Done for today', message: 'Rest well. The next session is ready tomorrow.' });
          } else {
            setCheck({ kind: 'ready' });
          }
        })
        .catch(() => live && setCheck({ kind: 'blocked', title: 'Please sign in', message: 'Sign in to follow a programme.' }));
      return () => {
        live = false;
      };
    }, [programme, session]),
  );

  const finish = async () => {
    if (!programme || !session || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const r = await completeFitnessSession(programme, session.id);
      setSaved({ finishedProgramme: r.finishedProgramme });
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Couldn’t save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const header = (
    <ScreenHeader
      title={session?.title ?? 'Session'}
      subtitle={programme && session ? sessionLabel(programme, session) : undefined}
      fallbackHref="/fitness-programmes"
    />
  );
  const back = () => router.replace('/fitness-programmes');

  if (!programme || !session) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState icon="barbell-outline" title="Session not found" message="Open it from your programme." actionLabel="Fitness programmes" onAction={back} />
        </Card>
      </Screen>
    );
  }
  if (check.kind === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading…" />
      </Screen>
    );
  }
  if (saved) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card variant="hero" style={styles.stage}>
          <View style={styles.center}>
            <Ionicons name={saved.finishedProgramme ? 'trophy' : 'checkmark-circle'} size={52} color={palette.limeBright} />
            <AppText variant="title" tone="onDark" align="center" style={styles.mt8}>
              {saved.finishedProgramme ? 'Programme complete!' : 'Session done'}
            </AppText>
            <AppText tone="onDarkMuted" align="center" style={styles.mt4}>
              {saved.finishedProgramme
                ? `You finished “${programme.title}”. That’s a real habit now.`
                : 'Great work. Your next session is ready tomorrow.'}
            </AppText>
            <Button label="Back to programme" variant="onDark" icon="arrow-back" fullWidth onPress={back} style={styles.mt16} />
          </View>
        </Card>
      </Screen>
    );
  }
  if (check.kind === 'blocked') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState icon="calendar-outline" title={check.title} message={check.message} actionLabel="Back to programme" onAction={back} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      {session.kind === 'walk' ? (
        <WalkSession programme={programme} session={session} onDone={finish} saving={saving} onTracker={() => router.push('/walking')} />
      ) : (
        <Routine session={session} onDone={finish} saving={saving} />
      )}
      {saveError ? (
        <AppText variant="caption" tone="danger" style={styles.mt12}>
          {saveError}
        </AppText>
      ) : null}
      <Card variant="muted" style={styles.mt16}>
        <View style={styles.rowTop}>
          <Ionicons name="warning-outline" size={20} color={colors.danger} />
          <AppText variant="caption" tone="muted" style={styles.flex}>
            Stop at once if you feel chest pain, faintness, a racing heartbeat or sharp pain. Chest pain that doesn’t
            go away with rest: call 112.
          </AppText>
        </View>
      </Card>
    </Screen>
  );
}

function WalkSession({
  programme,
  session,
  onDone,
  saving,
  onTracker,
}: {
  programme: Programme;
  session: Session;
  onDone: () => void;
  saving: boolean;
  onTracker: () => void;
}) {
  return (
    <>
      <Card variant="hero" style={styles.stage}>
        <View style={styles.center}>
          <View style={styles.moveIcon}>
            <Ionicons name="walk" size={40} color={palette.midnight} />
          </View>
          <AppText variant="title" tone="onDark" align="center">
            Walk briskly for {session.minutes} minutes
          </AppText>
          <AppText tone="onDarkMuted" align="center" style={styles.mt4}>
            Start slowly for a couple of minutes, then pick up the pace. Slow down again at the end.
          </AppText>
          <Button label="Open walk tracker" variant="onDark" icon="footsteps" fullWidth onPress={onTracker} style={styles.mt16} />
        </View>
      </Card>
      <SectionHeader title="Tips" />
      <Card>
        {programme.tips.map((tip, i) => (
          <View key={i} style={[styles.rowTop, i > 0 && styles.mt8]}>
            <Ionicons name="checkmark" size={18} color={colors.primary} />
            <AppText style={styles.flex}>{tip}</AppText>
          </View>
        ))}
      </Card>
      <Button
        label={`I walked ${session.minutes} minutes`}
        icon="checkmark"
        fullWidth
        loading={saving}
        onPress={onDone}
        style={styles.mt16}
      />
    </>
  );
}

const stepTitle = (s: Step) => (s.move === 'rest' ? 'Rest' : MOVES[s.move].title);

function Routine({ session, onDone, saving }: { session: Session; onDone: () => void; saving: boolean }) {
  const steps = session.steps;
  const total = stepsSeconds(steps);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const finished = elapsed >= total;

  // Pause when leaving the screen.
  useFocusEffect(
    useCallback(() => {
      return () => setRunning(false);
    }, []),
  );

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (running && finished) setRunning(false);
  }, [running, finished]);

  let pos = Math.min(elapsed, total - 1);
  let index = 0;
  while (index < steps.length - 1 && pos >= steps[index].seconds) {
    pos -= steps[index].seconds;
    index += 1;
  }
  const step = steps[index];
  const left = step.seconds - pos;
  const move = step.move === 'rest' ? null : MOVES[step.move];
  const upNext = steps[index + 1];

  useEffect(() => {
    if (!running) return;
    AccessibilityInfo.announceForAccessibility?.(move ? `${move.title}. ${move.how}` : `Rest. Next: ${upNext ? stepTitle(upNext) : ''}`);
  }, [running, index, move, upNext]);

  const skip = () => {
    const nextStart = steps.slice(0, index + 1).reduce((s, x) => s + x.seconds, 0);
    setElapsed(Math.min(nextStart, total));
  };
  const totalLeft = Math.max(0, total - elapsed);
  const started = elapsed > 0;

  // Distinct moves, in order, for the list below.
  const seen = new Set<string>();
  const moveList = steps.filter((s) => s.move !== 'rest' && !seen.has(s.move) && seen.add(s.move));

  return (
    <>
      <Card variant="hero" style={styles.stage}>
        {finished ? (
          <View style={styles.center}>
            <Ionicons name="checkmark-circle" size={48} color={palette.limeBright} />
            <AppText variant="title" tone="onDark" align="center" style={styles.mt8}>
              Routine complete
            </AppText>
            <Button label="Save session" variant="onDark" icon="checkmark" fullWidth loading={saving} onPress={onDone} style={styles.mt16} />
          </View>
        ) : started ? (
          <>
            <View style={styles.rowBetween}>
              <AppText variant="overline" tone="onDarkMuted">
                {move ? `Step ${index + 1} of ${steps.length}` : 'Rest'}
              </AppText>
              <AppText variant="caption" tone="onDarkMuted" style={styles.tabular}>
                {Math.floor(totalLeft / 60)}:{String(totalLeft % 60).padStart(2, '0')} left
              </AppText>
            </View>
            <View style={styles.moveIcon}>
              <Ionicons name={(move?.icon ?? 'pause') as IconName} size={40} color={palette.midnight} />
            </View>
            {/* Fixed height so the buttons below don't jump between steps. */}
            <View style={styles.words}>
              <AppText variant="title" tone="onDark" align="center" accessibilityLiveRegion="polite">
                {move ? move.title : 'Rest'}
              </AppText>
              <AppText tone="onDarkMuted" align="center" style={styles.mt8}>
                {move ? move.how : upNext ? `Next: ${stepTitle(upNext)}` : 'Breathe easy.'}
              </AppText>
              {move?.easier ? (
                <AppText variant="caption" tone="onDarkMuted" align="center" style={styles.mt4}>
                  Easier: {move.easier}
                </AppText>
              ) : null}
            </View>
            <AppText variant="metric" tone="onDarkAccent" align="center" style={[styles.mt12, styles.tabular]}>
              {left}
            </AppText>
            <View style={styles.mt12}>
              <ProgressBar value={elapsed / total} color={palette.tealBright} track={palette.midnight3} accessibilityLabel="Routine progress" />
            </View>
            <View style={styles.controls}>
              <Button
                label={running ? 'Pause' : 'Resume'}
                variant="secondary"
                icon={running ? 'pause' : 'play'}
                onPress={() => setRunning((r) => !r)}
                style={styles.flex}
                fullWidth
              />
              <Button label="Next" variant="onDark" icon="play-skip-forward" onPress={skip} style={styles.flex} fullWidth />
            </View>
          </>
        ) : (
          <View style={styles.center}>
            <AppText variant="title" tone="onDark" align="center">
              About {session.minutes} minutes
            </AppText>
            <AppText tone="onDarkMuted" align="center" style={styles.mt4}>
              Have a sturdy chair and a wall or counter nearby. The timer guides you through each move.
            </AppText>
            <Button label="Start routine" variant="onDark" icon="play" fullWidth onPress={() => setRunning(true)} style={styles.mt16} />
          </View>
        )}
      </Card>

      <SectionHeader title="The moves" />
      <Card padded={false}>
        {moveList.map((s, i) => {
          const m = MOVES[s.move as keyof typeof MOVES];
          return (
            <View key={s.move} style={[styles.moveRow, i > 0 && styles.divider]}>
              <IconBadge name={m.icon as IconName} tone="primary" size="sm" />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{m.title}</AppText>
                <AppText variant="caption" tone="muted">
                  {m.how}
                </AppText>
              </View>
              <AppText variant="caption" tone="muted" style={styles.tabular}>
                {s.seconds}s
              </AppText>
            </View>
          );
        })}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stage: { padding: space.xl, borderRadius: radius.xl },
  center: { alignItems: 'center' },
  words: { minHeight: 230 },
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
});
