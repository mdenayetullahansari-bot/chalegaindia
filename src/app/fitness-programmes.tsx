import React, { useCallback, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { confirmDestructive } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import { PROGRAMMES, programmeByKey, type Programme } from '@/lib/fitness/programmes';
import { doneCount, doneToday, nextSession, type FitnessState } from '@/lib/fitness/progress';
import { beforeYouStart, programmeText, sessionLabelText, sessionTitle, stopSigns } from '@/lib/fitness/text';
import { useT } from '@/lib/i18n';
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
  const title = useT().fitness.title;
  if (!FEATURES.fitnessProgrammes) return <FeatureUnavailable title={title} fallbackHref="/explore" />;
  return <FitnessProgrammes />;
}

type Status = 'loading' | 'ready' | 'error' | 'signedOut';

function FitnessProgrammes() {
  const w = useT().fitness;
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
    <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/explore" />
  );

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }
  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="barbell-outline"
            title={w.signInTitle}
            message={w.signInBody}
            actionLabel={w.signIn}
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
          <ErrorState title={w.loadError} message={w.pleaseTryAgain} onRetry={load} />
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
        setMessage(w.started(programmeText(p, w).title));
      } catch (e) {
        setMessage(e instanceof SignedOutError ? w.signInFollow : w.tryAgain);
      } finally {
        setBusy(false);
      }
    };
    if (activeProgramme) {
      confirmDestructive({
        title: w.switchTitle,
        message: w.switchBody(programmeText(activeProgramme, w).title),
        confirmLabel: w.switchLabel,
        onConfirm: () => void go(),
      });
    } else {
      void go();
    }
  };

  const stop = () => {
    if (!activeProgramme) return;
    confirmDestructive({
      title: w.stopTitle,
      message: w.stopBody(programmeText(activeProgramme, w).title),
      confirmLabel: w.stopLabel,
      onConfirm: () =>
        void (async () => {
          setState(await stopFitnessProgramme());
          setMessage(w.stopped);
        })().catch(() => setMessage(w.tryAgain)),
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
              <AppText variant="subheading">{w.finishedTitle(programmeText(finishedToday, w).title)}</AppText>
              <AppText variant="caption" tone="muted">
                {w.finishedBody}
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
              {w.beforeTitle}
            </AppText>
          </View>
          <AppText variant="caption" tone="muted" style={styles.mt8}>
            {w.beforeIntro}
          </AppText>
          {beforeYouStart(w).map((line, i) => (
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
              {w.checkLabel}
            </AppText>
          </Pressable>
        </Card>
      ) : null}

      <SectionHeader title={activeProgramme ? w.otherProgrammes : w.choose} />
      {others.map((p) => (
        <ProgrammeCard key={p.key} programme={p} disabled={!canStart || busy} onStart={() => start(p)} />
      ))}

      <Card variant="muted" style={styles.mt16}>
        <View style={styles.row}>
          <Ionicons name="warning-outline" size={20} color={colors.danger} />
          <AppText variant="bodyStrong" style={styles.flex}>
            {w.stopIf}
          </AppText>
        </View>
        {stopSigns(w).map((line, i) => (
          <View key={i} style={[styles.bullet, styles.mt8]}>
            <AppText variant="caption">•</AppText>
            <AppText variant="caption" style={styles.flex}>
              {line}
            </AppText>
          </View>
        ))}
        <AppText variant="caption" tone="muted" style={styles.mt8}>
          {w.chestPain}
        </AppText>
      </Card>

      <SectionHeader title={w.basedOn} />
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
        {w.footer}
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
  const w = useT().fitness;

  return (
    <Card>
      <View style={styles.row}>
        <IconBadge name={p.icon as IconName} tone={p.tone} />
        <View style={styles.flex}>
          <AppText variant="overline" tone="muted">
            {w.yourProgramme}
          </AppText>
          <AppText variant="subheading">{programmeText(p, w).title}</AppText>
        </View>
      </View>
      <View style={styles.mt12}>
        <ProgressBar value={done / total} accessibilityLabel={w.doneOf(done, total)} />
        <AppText variant="caption" tone="muted" style={styles.mt4}>
          {w.doneOf(done, total)}
        </AppText>
      </View>

      {next ? (
        <Card variant="muted" style={styles.mt12}>
          <AppText variant="caption" tone="muted">
            {restToday ? w.nextTomorrow : w.today} · {sessionLabelText(p, next, w)}
          </AppText>
          <AppText variant="bodyStrong" style={styles.mt4}>
            {sessionTitle(next, w)}
          </AppText>
          <AppText variant="caption" tone="muted">
            {w.aboutMinutes(next.minutes)}
          </AppText>
        </Card>
      ) : null}

      {next && !restToday ? (
        <Button label={w.startToday} icon="play" fullWidth onPress={() => onOpen(next.id)} style={styles.mt12} />
      ) : (
        <View style={[styles.row, styles.mt12]}>
          <Ionicons name="checkmark-circle" size={22} color={colors.success} />
          <AppText variant="bodyStrong" style={styles.flex}>
            {w.todayDone}
          </AppText>
        </View>
      )}
      <Button label={w.stopProgramme} icon="close" variant="ghost" size="sm" onPress={onStop} style={styles.mt8} />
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
  const w = useT().fitness;
  const text = programmeText(p, w);
  return (
    <Card style={styles.mb12}>
      <View style={styles.row}>
        <IconBadge name={p.icon as IconName} tone={p.tone} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong">{text.title}</AppText>
          <AppText variant="caption" tone="muted">
            {text.subtitle}
          </AppText>
        </View>
        <StatusPill label={text.level} tone="neutral" />
      </View>
      <AppText style={styles.mt8}>{text.about}</AppText>
      <AppText variant="caption" tone="muted" style={styles.mt8}>
        {w.forWho(text.forWho)}
      </AppText>
      {text.tips.map((tip, i) => (
        <View key={i} style={[styles.bullet, styles.mt4]}>
          <Ionicons name="checkmark" size={16} color={colors.primary} />
          <AppText variant="caption" style={styles.flex}>
            {tip}
          </AppText>
        </View>
      ))}
      <Button
        label={w.startThis}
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
