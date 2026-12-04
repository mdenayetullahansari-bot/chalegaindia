import React, { useCallback, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { confirmDestructive } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import { BEFORE_YOU_START, PROGRAMMES, STOP_SIGNS, programmeByKey, type Programme } from '@/lib/fitness/programmes';
import { doneCount, doneToday, nextSession, sessionLabel, type FitnessState } from '@/lib/fitness/progress';
import {
  loadFitness,
  startFitnessProgramme,
  stopFitnessProgramme,
  todayKolkata,
} from '@/services/fitnessProgressService';
import { SignedOutError } from '@/services/healthProfileService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconBadge,
  ListRow,
  LoadingState,
  ProgressBar,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  colors,
  space,
} from '@/ui';
import type { IconName } from '@/ui';

/**
 * Fitness programmes: fixed plans that build up week by week. Progress is
 * kept on this phone (src/services/fitnessProgressService.ts).
 */
export default function FitnessProgrammesScreen() {
  if (!FEATURES.fitnessProgrammes) return <FeatureUnavailable title="Fitness programmes" fallbackHref="/explore" />;
  return <FitnessProgrammes />;
}

type Status = 'loading' | 'ready' | 'error' | 'signedOut';

function FitnessProgrammes() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>('loading');
  const [state, setState] = useState<FitnessState | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setState(await loadFitness());
      setStatus('ready');
    } catch (e) {
      if (e instanceof SignedOutError) {
        setStatus('signedOut');
        return;
      }
      console.log('Fitness load error:', e);
      setStatus('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const header = (
    <ScreenHeader title="Fitness programmes" subtitle="Plans that build up week by week" fallbackHref="/explore" />
  );

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading…" />
      </Screen>
    );
  }
  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="barbell-outline"
            title="Sign in to follow a programme"
            message="Your progress is saved on this phone under your account."
            actionLabel="Sign in"
            onAction={() => router.replace('/auth')}
          />
        </Card>
      </Screen>
    );
  }
  if (status === 'error' || !state) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title="We couldn’t load your programme" message="Please try again." onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const today = todayKolkata();
  const active = state.active;
  const activeProgramme = active ? programmeByKey(active.key) : undefined;
  const justFinished = !active ? state.finished.at(-1) : undefined;
  const finishedToday = justFinished && justFinished.finishedOn === today ? programmeByKey(justFinished.key) : undefined;

  const start = (p: Programme) => {
    const go = async () => {
      if (busy) return;
      setBusy(true);
      setMessage(null);
      try {
        setState(await startFitnessProgramme(p.key));
        setMessage(`You started “${p.title}”. Your first session is ready.`);
      } catch (e) {
        setMessage(e instanceof Error ? e.message : 'That didn’t work. Please try again.');
      } finally {
        setBusy(false);
      }
    };
    if (activeProgramme) {
      confirmDestructive({
        title: 'Switch programme?',
        message: `You’ll stop “${activeProgramme.title}” and lose its progress.`,
        confirmLabel: 'Switch',
        onConfirm: () => void go(),
      });
    } else {
      void go();
    }
  };

  const stop = () => {
    if (!activeProgramme) return;
    confirmDestructive({
      title: 'Stop this programme?',
      message: `Your progress in “${activeProgramme.title}” will be cleared. You can start again any time.`,
      confirmLabel: 'Stop',
      onConfirm: () =>
        void (async () => {
          setState(await stopFitnessProgramme());
          setMessage('Programme stopped.');
        })().catch(() => setMessage('That didn’t work. Please try again.')),
    });
  };

  const others = PROGRAMMES.filter((p) => p.key !== active?.key);
  // People already on a programme have done the check before.
  const canStart = checked || !!activeProgramme;

  return (
    <Screen edges={['top', 'bottom']} header={header} onRefresh={load}>
      {finishedToday ? (
        <Card style={styles.mb16}>
          <View style={styles.row}>
            <IconBadge name="trophy" tone="warning" />
            <View style={styles.flex}>
              <AppText variant="subheading">You finished “{finishedToday.title}”!</AppText>
              <AppText variant="caption" tone="muted">
                Well done. Keep the habit going, or pick your next programme below.
              </AppText>
            </View>
          </View>
        </Card>
      ) : null}

      {active && activeProgramme ? (
        <ActiveCard
          programme={activeProgramme}
          state={state}
          today={today}
          onOpen={(sessionId) =>
            router.push({ pathname: '/fitness-session', params: { programme: activeProgramme.key, session: sessionId } })
          }
          onStop={stop}
        />
      ) : null}

      {message ? (
        <AppText variant="caption" tone="success" style={styles.mt12}>
          {message}
        </AppText>
      ) : null}

      {!activeProgramme ? (
        <Card style={styles.mt16}>
          <View style={styles.row}>
            <Ionicons name="medkit-outline" size={22} color={colors.warning} />
            <AppText variant="subheading" style={styles.flex}>
              Before you start
            </AppText>
          </View>
          <AppText variant="caption" tone="muted" style={styles.mt8}>
            Talk to a doctor first if any of these is true:
          </AppText>
          {BEFORE_YOU_START.map((line, i) => (
            <View key={i} style={[styles.bullet, styles.mt8]}>
              <AppText>•</AppText>
              <AppText style={styles.flex}>{line}</AppText>
            </View>
          ))}
          <Pressable
            onPress={() => setChecked((c) => !c)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            style={[styles.row, styles.mt12]}
          >
            <Ionicons
              name={checked ? 'checkbox' : 'square-outline'}
              size={26}
              color={checked ? colors.primary : colors.textMuted}
            />
            <AppText variant="bodyStrong" style={styles.flex}>
              None of these apply to me, or my doctor says it’s fine
            </AppText>
          </Pressable>
        </Card>
      ) : null}

      <SectionHeader title={activeProgramme ? 'Other programmes' : 'Choose a programme'} />
      {others.map((p) => (
        <ProgrammeCard key={p.key} programme={p} disabled={!canStart || busy} onStart={() => start(p)} />
      ))}

      <Card variant="muted" style={styles.mt16}>
        <View style={styles.row}>
          <Ionicons name="warning-outline" size={20} color={colors.danger} />
          <AppText variant="bodyStrong" style={styles.flex}>
            Stop at once and rest if you get:
          </AppText>
        </View>
        {STOP_SIGNS.map((line, i) => (
          <View key={i} style={[styles.bullet, styles.mt8]}>
            <AppText variant="caption">•</AppText>
            <AppText variant="caption" style={styles.flex}>
              {line}
            </AppText>
          </View>
        ))}
        <AppText variant="caption" tone="muted" style={styles.mt8}>
          Chest pain that doesn’t go away with rest can be a heart attack: call 112.
        </AppText>
      </Card>

      <SectionHeader title="Based on" />
      <Card padded={false}>
        {uniqueSources().map((s, i) => {
          const [publisher, ...page] = s.name.split(' – ');
          return (
            <ListRow
              key={s.url}
              divider={i > 0}
              icon="open-outline"
              tone="neutral"
              title={publisher}
              subtitle={page.join(' – ') || undefined}
              onPress={() => Linking.openURL(s.url).catch(() => undefined)}
            />
          );
        })}
      </Card>
      <AppText variant="caption" tone="subtle" style={styles.mt12}>
        General guidance for adults, not medical advice. Your progress is saved on this phone only.
      </AppText>
    </Screen>
  );
}

const uniqueSources = () => {
  const seen = new Set<string>();
  return PROGRAMMES.flatMap((p) => p.sources).filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true)));
};

function ActiveCard({
  programme: p,
  state,
  today,
  onOpen,
  onStop,
}: {
  programme: Programme;
  state: FitnessState;
  today: string;
  onOpen: (sessionId: string) => void;
  onStop: () => void;
}) {
  const active = state.active!;
  const done = doneCount(p, active);
  const total = p.sessions.length;
  const next = nextSession(p, active);
  const restToday = doneToday(active, today);

  return (
    <Card>
      <View style={styles.row}>
        <IconBadge name={p.icon as IconName} tone={p.tone} />
        <View style={styles.flex}>
          <AppText variant="overline" tone="muted">
            Your programme
          </AppText>
          <AppText variant="subheading">{p.title}</AppText>
        </View>
      </View>
      <View style={styles.mt12}>
        <ProgressBar value={done / total} accessibilityLabel={`${done} of ${total} sessions done`} />
        <AppText variant="caption" tone="muted" style={styles.mt4}>
          {done} of {total} sessions done
        </AppText>
      </View>

      {next ? (
        <Card variant="muted" style={styles.mt12}>
          <AppText variant="caption" tone="muted">
            {restToday ? 'Next, from tomorrow' : 'Today'} · {sessionLabel(p, next)}
          </AppText>
          <AppText variant="bodyStrong" style={styles.mt4}>
            {next.title}
          </AppText>
          <AppText variant="caption" tone="muted">
            About {next.minutes} minutes
          </AppText>
        </Card>
      ) : null}

      {next && !restToday ? (
        <Button label="Start today’s session" icon="play" fullWidth onPress={() => onOpen(next.id)} style={styles.mt12} />
      ) : (
        <View style={[styles.row, styles.mt12]}>
          <Ionicons name="checkmark-circle" size={22} color={colors.success} />
          <AppText variant="bodyStrong" style={styles.flex}>
            Today’s session is done. Rest well!
          </AppText>
        </View>
      )}
      <Button label="Stop programme" icon="close" variant="ghost" size="sm" onPress={onStop} style={styles.mt8} />
    </Card>
  );
}

function ProgrammeCard({
  programme: p,
  disabled,
  onStart,
}: {
  programme: Programme;
  disabled: boolean;
  onStart: () => void;
}) {
  return (
    <Card style={styles.mb12}>
      <View style={styles.row}>
        <IconBadge name={p.icon as IconName} tone={p.tone} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong">{p.title}</AppText>
          <AppText variant="caption" tone="muted">
            {p.subtitle}
          </AppText>
        </View>
        <StatusPill label={p.level} tone="neutral" />
      </View>
      <AppText style={styles.mt8}>{p.about}</AppText>
      <AppText variant="caption" tone="muted" style={styles.mt8}>
        For: {p.forWho}
      </AppText>
      {p.tips.map((tip, i) => (
        <View key={i} style={[styles.bullet, styles.mt4]}>
          <Ionicons name="checkmark" size={16} color={colors.primary} />
          <AppText variant="caption" style={styles.flex}>
            {tip}
          </AppText>
        </View>
      ))}
      <Button
        label="Start this programme"
        icon="play"
        variant="secondary"
        fullWidth
        disabled={disabled}
        onPress={onStart}
        style={styles.mt12}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  bullet: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  mb12: { marginBottom: space.md },
  mb16: { marginBottom: space.lg },
});
