import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { confirmDestructive } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import { supabase } from '@/lib/supabase';
import {
  Challenge,
  communityLabel,
  daysLeftLabel,
  joinChallenge,
  leaveChallenge,
  listChallenges,
  progressLabel,
} from '@/services/challengesService';
import { errorMessage } from '@/services/skillsService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconBadge,
  LoadingState,
  ProgressBar,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  colors,
  space,
} from '@/ui';
import type { IconName } from '@/ui/IconBadge';

/**
 * Community challenges: weekly and monthly goals that people take on
 * together. Progress comes from steps and check-ins the app already saves.
 * Other people only appear as totals; there are no ranks or prizes.
 */
export default function ChallengesScreen() {
  if (!FEATURES.communityChallenges) return <FeatureUnavailable title="Community challenges" />;
  return <Challenges />;
}

type Status = 'loading' | 'ready' | 'error' | 'signedOut';

const iconFor = (name: string): IconName =>
  (name in Ionicons.glyphMap ? name : 'trophy') as IconName;

function Challenges() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>('loading');
  const [items, setItems] = useState<Challenge[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: 'danger' | 'success' } | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setStatus('signedOut');
        return;
      }
      setItems(await listChallenges());
      setStatus('ready');
    } catch (e) {
      console.log('Challenges load error:', e);
      setStatus((s) => (s === 'ready' ? s : 'error'));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const run = async (key: string, action: () => Promise<string>) => {
    if (busy) return;
    setBusy(key);
    setMessage(null);
    try {
      setMessage({ text: await action(), tone: 'success' });
      await load();
    } catch (e) {
      setMessage({ text: errorMessage(e, 'That didn’t work. Check your connection and try again.'), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const header = <ScreenHeader title="Community challenges" subtitle="Take on a goal together" fallbackHref="/more" />;

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading challenges…" />
      </Screen>
    );
  }
  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="trophy-outline"
            title="Sign in to join a challenge"
            message="Create an account, then take on a weekly or monthly goal with your community."
            actionLabel="Sign in"
            onAction={() => router.replace('/auth')}
          />
        </Card>
      </Screen>
    );
  }
  if (status === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title="We couldn’t load challenges" message="Check your connection and try again." onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const mine = items.filter((c) => c.joined);
  const open = items.filter((c) => !c.joined);

  const renderCard = (c: Challenge) => (
    <ChallengeCard
      key={c.id}
      challenge={c}
      busy={busy}
      onJoin={() =>
        run(`join:${c.id}`, async () => {
          await joinChallenge(c.id);
          return `You joined “${c.title}”. Good luck!`;
        })
      }
      onLeave={() =>
        confirmDestructive({
          title: 'Leave this challenge?',
          message: 'Your steps and check-ins stay saved. You can join again any time before it ends.',
          confirmLabel: 'Leave',
          onConfirm: () =>
            void run(`leave:${c.id}`, async () => {
              await leaveChallenge(c.id);
              return `You left “${c.title}”.`;
            }),
        })
      }
    />
  );

  return (
    <Screen edges={['top', 'bottom']} header={header} onRefresh={load}>
      <Card>
        <View style={styles.row}>
          <IconBadge name="trophy" tone="warning" />
          <View style={styles.flex}>
            <AppText variant="subheading">Stronger together</AppText>
            <AppText variant="caption" tone="muted">
              Pick a goal for this week or month. Your steps and check-ins count automatically.
            </AppText>
          </View>
        </View>
      </Card>
      {message ? (
        <AppText variant="caption" tone={message.tone} style={styles.mt12}>
          {message.text}
        </AppText>
      ) : null}

      {items.length === 0 ? (
        <Card style={styles.mt16}>
          <EmptyState icon="trophy-outline" title="No challenges right now" message="New challenges will appear here." />
        </Card>
      ) : null}

      {mine.length > 0 ? (
        <>
          <SectionHeader title="Your challenges" />
          {mine.map(renderCard)}
        </>
      ) : null}
      {open.length > 0 ? (
        <>
          <SectionHeader title={mine.length > 0 ? 'More challenges' : 'Join a challenge'} />
          {open.map(renderCard)}
        </>
      ) : null}

      <Card variant="muted" style={styles.mt16}>
        <View style={styles.row}>
          <Ionicons name="shield-checkmark-outline" size={20} color={colors.textMuted} />
          <AppText variant="caption" tone="muted" style={styles.flex}>
            Others never see your name or your numbers. They only see how many people joined and finished, and the
            combined total once at least 3 people have joined.
          </AppText>
        </View>
      </Card>
    </Screen>
  );
}

function ChallengeCard({
  challenge: c,
  busy,
  onJoin,
  onLeave,
}: {
  challenge: Challenge;
  busy: string | null;
  onJoin: () => void;
  onLeave: () => void;
}) {
  const done = c.myProgress >= c.target;
  const progress = Math.min(1, c.myProgress / Math.max(1, c.target));
  const people =
    c.participants === 0
      ? 'Be the first to join'
      : `${c.participants.toLocaleString('en-IN')} ${c.participants === 1 ? 'person' : 'people'} joined`;
  const finished = c.finished > 0 ? ` · ${c.finished.toLocaleString('en-IN')} finished` : '';

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <IconBadge name={iconFor(c.icon)} tone={done && c.joined ? 'success' : 'primary'} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong">{c.title}</AppText>
          <AppText variant="caption" tone="muted">
            {c.cadence === 'weekly' ? 'This week' : 'This month'} · {daysLeftLabel(c.daysLeft)}
          </AppText>
        </View>
        {c.joined ? <StatusPill label={done ? 'Done' : 'Joined'} tone={done ? 'success' : 'primary'} /> : null}
      </View>

      {c.description ? (
        <AppText variant="caption" tone="muted" style={styles.mt8}>
          {c.description}
        </AppText>
      ) : null}

      <View style={styles.mt12}>
        <ProgressBar
          value={progress}
          color={done ? colors.success : colors.primary}
          accessibilityLabel={`Your progress: ${progressLabel(c.metric, c.myProgress, c.target)}`}
        />
        <AppText variant="caption" style={styles.mt4}>
          {c.joined ? 'You: ' : 'You so far: '}
          {progressLabel(c.metric, c.myProgress, c.target)}
        </AppText>
      </View>

      <View style={[styles.row, styles.mt8]}>
        <Ionicons name="people-outline" size={16} color={colors.textMuted} />
        <AppText variant="caption" tone="muted" style={styles.flex}>
          {people}
          {finished}
          {c.communityProgress !== null ? ` · ${communityLabel(c.metric, c.communityProgress)}` : ''}
        </AppText>
      </View>

      {c.joined ? (
        <Button
          label="Leave"
          icon="exit-outline"
          variant="ghost"
          size="sm"
          loading={busy === `leave:${c.id}`}
          disabled={busy !== null}
          onPress={onLeave}
          style={styles.mt8}
        />
      ) : (
        <Button
          label="Join challenge"
          icon="add"
          fullWidth
          loading={busy === `join:${c.id}`}
          disabled={busy !== null}
          onPress={onJoin}
          style={styles.mt12}
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  card: { marginBottom: space.md },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
});
