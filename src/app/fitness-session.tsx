import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  type MoveKey,
  type Programme,
  type Session,
  type Step,
} from '@/lib/fitness/programmes';
import { doneToday, nextSession } from '@/lib/fitness/progress';
import { moveText, programmeText, sessionLabelText, sessionTitle } from '@/lib/fitness/text';
import { Strings, useT } from '@/lib/i18n';
import { StoryShareBar } from '@/components/share/StoryShareBar';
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
  const title = useT().fitness.title;
  if (!FEATURES.fitnessProgrammes) return <FeatureUnavailable title={title} fallbackHref="/explore" />;
  // A new session (new params on the same screen) starts with fresh state.
  return <FitnessSession key={`${String(params.programme)}/${String(params.session)}`} />;
}

type Check = { kind: 'loading' } | { kind: 'ready' } | { kind: 'blocked'; title: string; message: string };

function FitnessSession() {
  const w = useT().fitness;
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
            setCheck({ kind: 'blocked', title: w.notStartedTitle, message: w.notStartedBody });
          } else if (nextSession(programme, a)?.id !== session.id) {
            setCheck({ kind: 'blocked', title: w.notThisTitle, message: w.notThisBody });
          } else if (doneToday(a, todayKolkata())) {
            setCheck({ kind: 'blocked', title: w.doneTodayTitle, message: w.doneTodayBody });
          } else {
            setCheck({ kind: 'ready' });
          }
        })
        .catch(() => live && setCheck({ kind: 'blocked', title: w.pleaseSignIn, message: w.signInFollow }));
      return () => {
        live = false;
      };
    }, [programme, session, w]),
  );

  const finish = async () => {
    if (!programme || !session || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const r = await completeFitnessSession(programme, session.id);
      setSaved({ finishedProgramme: r.finishedProgramme });
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : w.couldntSave);
    } finally {
      setSaving(false);
    }
  };

  const header = (
    <ScreenHeader
      title={session ? sessionTitle(session, w) : w.session}
      subtitle={programme && session ? sessionLabelText(programme, session, w) : undefined}
      fallbackHref="/fitness-programmes"
    />
  );
  const back = () => router.replace('/fitness-programmes');

  if (!programme || !session) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState icon="barbell-outline" title={w.notFoundTitle} message={w.notFoundBody} actionLabel={w.title} onAction={back} />
        </Card>
      </Screen>
    );
  }
  if (check.kind === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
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
              {saved.finishedProgramme ? w.completeTitle : w.sessionDone}
            </AppText>
            <AppText tone="onDarkMuted" align="center" style={styles.mt4}>
              {saved.finishedProgramme
                ? w.completeBody(programmeText(programme, w).title)
                : w.sessionDoneBody}
            </AppText>
            <Button label={w.backToProgramme} variant="onDark" icon="arrow-back" fullWidth onPress={back} style={styles.mt16} />
          </View>
        </Card>
        {saved.finishedProgramme ? (
          <ProgrammeShare title={programmeText(programme, w).title} />
        ) : null}
      </Screen>
    );
  }
  if (check.kind === 'blocked') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState icon="calendar-outline" title={check.title} message={check.message} actionLabel={w.backToProgramme} onAction={back} />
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
            {w.stopWarning}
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
  const w = useT().fitness;
  return (
    <>
      <Card variant="hero" style={styles.stage}>
        <View style={styles.center}>
          <View style={styles.moveIcon}>
            <Ionicons name="walk" size={40} color={palette.midnight} />
          </View>
          <AppText variant="title" tone="onDark" align="center">
            {w.walkBriskly(session.minutes)}
          </AppText>
          <AppText tone="onDarkMuted" align="center" style={styles.mt4}>
            {w.walkHow}
          </AppText>
          <Button label={w.openTracker} variant="onDark" icon="footsteps" fullWidth onPress={onTracker} style={styles.mt16} />
        </View>
      </Card>
      <SectionHeader title={w.tips} />
      <Card>
        {programmeText(programme, w).tips.map((tip, i) => (
          <View key={i} style={[styles.rowTop, i > 0 && styles.mt8]}>
            <Ionicons name="checkmark" size={18} color={colors.primary} />
            <AppText style={styles.flex}>{tip}</AppText>
          </View>
        ))}
      </Card>
      <Button
        label={w.walked(session.minutes)}
        icon="checkmark"
        fullWidth
        loading={saving}
        onPress={onDone}
        style={styles.mt16}
      />
    </>
  );
}

const stepTitle = (s: Step, w: Strings['fitness']) => (s.move === 'rest' ? w.rest : moveText(s.move, w).title);

function Routine({ session, onDone, saving }: { session: Session; onDone: () => void; saving: boolean }) {
  const w = useT().fitness;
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
  const stepMove = step.move;
  const move = useMemo(
    () => (stepMove === 'rest' ? null : { ...moveText(stepMove, w), icon: MOVES[stepMove].icon }),
    [stepMove, w],
  );
  const upNext = steps[index + 1];

  useEffect(() => {
    if (!running) return;
    AccessibilityInfo.announceForAccessibility?.(move ? `${move.title}. ${move.how}` : w.restNext(upNext ? stepTitle(upNext, w) : ''));
  }, [running, index, move, upNext, w]);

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
              {w.routineComplete}
            </AppText>
            <Button label={w.saveSession} variant="onDark" icon="checkmark" fullWidth loading={saving} onPress={onDone} style={styles.mt16} />
          </View>
        ) : started ? (
          <>
            <View style={styles.rowBetween}>
              <AppText variant="overline" tone="onDarkMuted">
                {move ? w.stepOf(index + 1, steps.length) : w.rest}
              </AppText>
              <AppText variant="caption" tone="onDarkMuted" style={styles.tabular}>
                {w.left(`${Math.floor(totalLeft / 60)}:${String(totalLeft % 60).padStart(2, '0')}`)}
              </AppText>
            </View>
            <View style={styles.moveIcon}>
              <Ionicons name={(move?.icon ?? 'pause') as IconName} size={40} color={palette.midnight} />
            </View>
            {/* Fixed height so the buttons below don't jump between steps. */}
            <View style={styles.words}>
              <AppText variant="title" tone="onDark" align="center" accessibilityLiveRegion="polite">
                {move ? move.title : w.rest}
              </AppText>
              <AppText tone="onDarkMuted" align="center" style={styles.mt8}>
                {move ? move.how : upNext ? w.next(stepTitle(upNext, w)) : w.breatheEasy}
              </AppText>
              {move?.easier ? (
                <AppText variant="caption" tone="onDarkMuted" align="center" style={styles.mt4}>
                  {w.easier(move.easier)}
                </AppText>
              ) : null}
            </View>
            <AppText variant="metric" tone="onDarkAccent" align="center" style={[styles.mt12, styles.tabular]}>
              {left}
            </AppText>
            <View style={styles.mt12}>
              <ProgressBar value={elapsed / total} color={palette.tealBright} track={palette.midnight3} accessibilityLabel={w.routineProgress} />
            </View>
            <View style={styles.controls}>
              <Button
                label={running ? w.pause : w.resume}
                variant="secondary"
                icon={running ? 'pause' : 'play'}
                onPress={() => setRunning((r) => !r)}
                style={styles.flex}
                fullWidth
              />
              <Button label={w.nextBtn} variant="onDark" icon="play-skip-forward" onPress={skip} style={styles.flex} fullWidth />
            </View>
          </>
        ) : (
          <View style={styles.center}>
            <AppText variant="title" tone="onDark" align="center">
              {w.aboutMinutes(session.minutes)}
            </AppText>
            <AppText tone="onDarkMuted" align="center" style={styles.mt4}>
              {w.haveChair}
            </AppText>
            <Button label={w.startRoutine} variant="onDark" icon="play" fullWidth onPress={() => setRunning(true)} style={styles.mt16} />
          </View>
        )}
      </Card>

      <SectionHeader title={w.theMoves} />
      <Card padded={false}>
        {moveList.map((s, i) => {
          const key = s.move as MoveKey;
          const m = { ...moveText(key, w), icon: MOVES[key].icon };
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
                {w.seconds(s.seconds)}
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

/** Share card for a finished programme: its name only, shared when the person taps. */
function ProgrammeShare({ title }: { title: string }) {
  const s = useT().storyShare;
  return (
    <Card style={styles.mt16}>
      <AppText variant="subheading">{s.programmeLabel(title)}</AppText>
      <AppText variant="caption" tone="muted" style={styles.mt4}>
        {s.milestoneBody}
      </AppText>
      <StoryShareBar
        card={{
          kicker: s.milestoneKicker,
          icon: 'trophy',
          big: s.programmeBig,
          label: s.programmeLabel(title),
          footer: s.footer,
        }}
        fallbackText={(link) => s.milestoneText(s.programmeLabel(title), link)}
      />
    </Card>
  );
}
