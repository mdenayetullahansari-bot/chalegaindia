import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { confirmDestructive } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import { useT } from '@/lib/i18n';
import { cleanInviteCode, takePendingFamilyCode } from '@/lib/invite';
import { supabase } from '@/lib/supabase';
import {
  CircleMember,
  FAMILY_LIMITS,
  MyCircle,
  createCircle,
  getMyCircle,
  inviteText,
  joinWithCode,
  leaveCircle,
  listMembers,
  newInviteCode,
  removeMember,
  setSharing,
} from '@/services/familyCircleService';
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
  TextField,
  colors,
  space,
} from '@/ui';

/**
 * Family Health Circle: a small private group that cheers each other on.
 * Members see each other's steps, streak and whether today's check-in is
 * done, only while that person shares. Health details are never shared.
 */
export default function FamilyCircleScreen() {
  if (!FEATURES.familyCircle) return <FeatureUnavailable title="Family Health Circle" />;
  return <FamilyCircle />;
}

type Status = 'loading' | 'ready' | 'error' | 'signedOut';

function FamilyCircle() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>('loading');
  const [circle, setCircle] = useState<MyCircle | null>(null);
  const [members, setMembers] = useState<CircleMember[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: 'danger' | 'success' } | null>(null);
  const [name, setName] = useState('');
  // An invite link (/invite?family=CODE) fills in the code; joining still needs a tap.
  const params = useLocalSearchParams<{ code?: string }>();
  const linkCode = cleanInviteCode(params.code);
  const [code, setCode] = useState(linkCode ?? '');
  useEffect(() => {
    if (linkCode) setCode(linkCode);
  }, [linkCode]);

  const load = useCallback(async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setStatus('signedOut');
        return;
      }
      const mine = await getMyCircle();
      setCircle(mine);
      setMembers(mine ? await listMembers() : []);
      if (!mine) {
        // A family invite opened before signing up.
        const pending = await takePendingFamilyCode();
        if (pending) setCode((c) => c || pending);
      }
      setStatus('ready');
    } catch (e) {
      console.log('Family circle load error:', e);
      setStatus((s) => (s === 'ready' ? s : 'error'));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  /** Runs a change, shows its message, then reloads. */
  const run = async (key: string, action: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(key);
    setMessage(null);
    try {
      const text = await action();
      if (text) setMessage({ text, tone: 'success' });
      await load();
    } catch (e) {
      setMessage({ text: errorMessage(e, 'That didn’t work. Check your connection and try again.'), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const shareCode = (c: MyCircle) => {
    if (!c.inviteCode) return;
    Share.share({ message: inviteText(c.name, c.inviteCode) }).catch((e) => console.log('Share failed:', e));
  };

  const header = <ScreenHeader title="Family Health Circle" subtitle="Cheer each other on" fallbackHref="/more" />;

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your circle…" />
      </Screen>
    );
  }
  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="people-outline"
            title="Sign in to use a family circle"
            message="Create an account, then start a circle or join one with a code."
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
          <ErrorState title="We couldn’t load your circle" message="Check your connection and try again." onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const notice = message ? (
    <AppText variant="caption" tone={message.tone} style={styles.mt12}>
      {message.text}
    </AppText>
  ) : null;

  const whatIsShared = (
    <Card variant="muted" style={styles.mt16}>
      <View style={styles.row}>
        <Ionicons name="shield-checkmark-outline" size={20} color={colors.textMuted} />
        <AppText variant="caption" tone="muted" style={styles.flex}>
          Members see only your name, today’s steps and goal, your walking streak, and whether you did today’s
          check-in. Never your mood, sleep, readings or records. You can stop sharing or leave at any time.
        </AppText>
      </View>
    </Card>
  );

  /* No circle yet: start one or join one ---------------------------------- */
  if (!circle) {
    return (
      <Screen edges={['top', 'bottom']} header={header} onRefresh={load}>
        <Card>
          <View style={styles.row}>
            <IconBadge name="people" tone="primary" />
            <View style={styles.flex}>
              <AppText variant="subheading">Walk together, even apart</AppText>
              <AppText variant="caption" tone="muted">
                Start a private circle for up to {FAMILY_LIMITS.members} family members and see each other’s daily
                steps.
              </AppText>
            </View>
          </View>
        </Card>

        <SectionHeader title="Start a circle" />
        <Card>
          <TextField
            label="Circle name"
            value={name}
            onChangeText={setName}
            maxLength={FAMILY_LIMITS.nameMax}
            placeholder="e.g. Sen family"
          />
          <Button
            label="Start circle"
            icon="add"
            fullWidth
            disabled={name.trim().length < FAMILY_LIMITS.nameMin}
            loading={busy === 'create'}
            onPress={() =>
              run('create', async () => {
                await createCircle(name);
                setName('');
                return 'Your circle is ready. Share the code with your family.';
              })
            }
            style={styles.mt12}
          />
        </Card>

        <SectionHeader title="Join with a code" />
        <Card>
          <TextField
            label="Code from your family"
            value={code}
            onChangeText={(t) => setCode(t.toUpperCase())}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={FAMILY_LIMITS.codeLength}
            placeholder="e.g. K7M2QX9P"
          />
          <Button
            label="Join circle"
            icon="enter-outline"
            variant="secondary"
            fullWidth
            disabled={code.trim().length !== FAMILY_LIMITS.codeLength}
            loading={busy === 'join'}
            onPress={() =>
              run('join', async () => {
                const joined = await joinWithCode(code);
                setCode('');
                return `You joined ${joined}.`;
              })
            }
            style={styles.mt12}
          />
        </Card>
        {notice}
        {whatIsShared}
      </Screen>
    );
  }

  /* In a circle ----------------------------------------------------------- */
  const me = members.find((m) => m.isMe);

  return (
    <Screen edges={['top', 'bottom']} header={header} onRefresh={load}>
      <Card>
        <View style={styles.row}>
          <IconBadge name="people" tone="primary" />
          <View style={styles.flex}>
            <AppText variant="subheading">{circle.name}</AppText>
            <AppText variant="caption" tone="muted">
              {circle.memberCount} of {FAMILY_LIMITS.members} people{circle.isOwner ? ' · You started this circle' : ''}
            </AppText>
          </View>
        </View>
      </Card>
      {notice}

      <FamilyGoalCard members={members} />

      <SectionHeader title="Today" />
      <Card padded={false}>
        {members.map((m, i) => (
          <MemberRow
            key={m.userId}
            member={m}
            divider={i > 0}
            canRemove={circle.isOwner && !m.isMe}
            onRemove={() =>
              confirmDestructive({
                title: `Remove ${m.name}?`,
                message: `${m.name} will leave the circle and stop seeing everyone’s steps. They can rejoin only with the current code.`,
                confirmLabel: 'Remove',
                onConfirm: () => void run('remove', async () => {
                  await removeMember(m.userId);
                  return `${m.name} was removed.`;
                }),
              })
            }
          />
        ))}
      </Card>

      {/* My sharing switch */}
      <Card style={styles.mt16}>
        <Pressable
          onPress={() =>
            run('sharing', async () => {
              await setSharing(!circle.mySharing);
              return circle.mySharing ? 'You stopped sharing. Others no longer see your activity.' : 'You’re sharing again.';
            })
          }
          disabled={busy !== null}
          accessibilityRole="switch"
          accessibilityState={{ checked: circle.mySharing, disabled: busy !== null }}
          style={styles.row}
        >
          <Ionicons name={circle.mySharing ? 'eye' : 'eye-off-outline'} size={24} color={circle.mySharing ? colors.primary : colors.textMuted} />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{circle.mySharing ? 'Sharing my activity' : 'Not sharing my activity'}</AppText>
            <AppText variant="caption" tone="muted">
              Steps, streak and check-in done. You still see others who share.
            </AppText>
          </View>
          <Ionicons name={circle.mySharing ? 'toggle' : 'toggle-outline'} size={36} color={circle.mySharing ? colors.primary : colors.textMuted} />
        </Pressable>
      </Card>

      {/* Invite (owner) */}
      {circle.isOwner && circle.inviteCode ? (
        <>
          <SectionHeader title="Invite family" />
          <Card>
            <AppText variant="caption" tone="muted">
              Circle code
            </AppText>
            <AppText variant="metricSm" selectable style={styles.code} accessibilityLabel={`Circle code ${circle.inviteCode.split('').join(' ')}`}>
              {circle.inviteCode}
            </AppText>
            <AppText variant="caption" tone="muted" style={styles.mt8}>
              Share it only with family. Anyone with the code can join until the circle is full.
            </AppText>
            <View style={[styles.buttons, styles.mt12]}>
              <Button label="Share code" icon="share-social" onPress={() => shareCode(circle)} style={styles.flex} />
              <Button
                label="New code"
                icon="refresh"
                variant="secondary"
                loading={busy === 'code'}
                onPress={() =>
                  run('code', async () => {
                    await newInviteCode();
                    return 'New code made. The old code no longer works.';
                  })
                }
                style={styles.flex}
              />
            </View>
          </Card>
        </>
      ) : null}

      {me && me.stepsToday !== null && me.stepGoal !== null && me.stepsToday < me.stepGoal ? (
        <Button
          label="Go for a walk"
          icon="walk"
          fullWidth
          onPress={() => router.push('/walking')}
          style={styles.mt16}
        />
      ) : null}

      {whatIsShared}

      <Button
        label="Leave circle"
        icon="exit-outline"
        variant="ghost"
        fullWidth
        loading={busy === 'leave'}
        onPress={() =>
          confirmDestructive({
            title: 'Leave this circle?',
            message: circle.isOwner && circle.memberCount > 1
              ? 'You’ll stop seeing everyone’s steps. The person who joined first after you will look after the circle.'
              : circle.memberCount > 1
                ? 'You’ll stop seeing everyone’s steps, and they’ll stop seeing yours.'
                : 'You’re the only member, so the circle will be deleted.',
            confirmLabel: 'Leave',
            onConfirm: () => void run('leave', async () => {
              await leaveCircle();
              return 'You left the circle.';
            }),
          })
        }
        style={styles.mt16}
      />
    </Screen>
  );
}

function MemberRow({
  member: m,
  divider,
  canRemove,
  onRemove,
}: {
  member: CircleMember;
  divider: boolean;
  canRemove: boolean;
  onRemove: () => void;
}) {
  const shares = m.stepsToday !== null && m.stepGoal !== null;
  const progress = shares ? Math.min(1, m.stepsToday! / Math.max(1, m.stepGoal!)) : 0;
  const reached = shares && m.stepsToday! >= m.stepGoal!;
  const label = shares
    ? `${m.name}${m.isMe ? ' (you)' : ''}: ${m.stepsToday} of ${m.stepGoal} steps, ${m.streakDays ?? 0} day streak, check-in ${m.checkedInToday ? 'done' : 'not done'}`
    : `${m.name}: not sharing`;
  return (
    <View style={[styles.member, divider && styles.divider]} accessible={!canRemove} accessibilityLabel={label}>
      <View style={styles.rowTop}>
        <AppText variant="bodyStrong" style={styles.flex} numberOfLines={1}>
          {m.name}
          {m.isMe ? ' (you)' : ''}
        </AppText>
        {m.isOwner ? <StatusPill label="Owner" tone="primary" /> : null}
        {canRemove ? (
          <Pressable
            onPress={onRemove}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${m.name}`}
            style={styles.remove}
          >
            <Ionicons name="person-remove-outline" size={18} color={colors.danger} />
          </Pressable>
        ) : null}
      </View>
      {shares ? (
        <>
          <View style={[styles.rowTop, styles.mt8]}>
            <AppText variant="caption" tone="muted" style={styles.flex}>
              {m.stepsToday!.toLocaleString('en-IN')} of {m.stepGoal!.toLocaleString('en-IN')} steps
            </AppText>
            <View style={styles.stat}>
              <Ionicons name="flame" size={14} color={colors.streak} />
              <AppText variant="caption" tone="muted">
                {m.streakDays ?? 0} {m.streakDays === 1 ? 'day' : 'days'}
              </AppText>
            </View>
            <View style={styles.stat}>
              <Ionicons
                name={m.checkedInToday ? 'checkmark-circle' : 'ellipse-outline'}
                size={14}
                color={m.checkedInToday ? colors.success : colors.textSubtle}
              />
              <AppText variant="caption" tone="muted">
                Check-in
              </AppText>
            </View>
          </View>
          <ProgressBar
            value={progress}
            height={6}
            color={reached ? colors.success : colors.primary}
            accessibilityLabel={`${Math.round(progress * 100)}% of step goal`}
          />
        </>
      ) : (
        <AppText variant="caption" tone="subtle" style={styles.mt4}>
          Not sharing activity
        </AppText>
      )}
    </View>
  );
}

/**
 * Team goal for today: everyone who shares, added together. Uses only what
 * family_list_members already returns (steps today and step goal of members
 * who share), so it needs nothing new on the server.
 */
function FamilyGoalCard({ members }: { members: CircleMember[] }) {
  const t = useT();
  const w = t.team;
  const sharing = members.filter((m) => m.stepsToday !== null && m.stepGoal !== null);
  const fmt = (n: number) => n.toLocaleString('en-IN');

  if (sharing.length < 2) {
    return (
      <Card variant="outline" style={styles.mt12}>
        <View style={styles.row}>
          <IconBadge name="people-circle-outline" tone="info" />
          <AppText variant="caption" tone="muted" style={styles.flex}>
            {w.needTwo}
          </AppText>
        </View>
      </Card>
    );
  }

  const total = sharing.reduce((sum, m) => sum + Math.max(0, m.stepsToday ?? 0), 0);
  const target = sharing.reduce((sum, m) => sum + Math.max(1, m.stepGoal ?? 0), 0);
  const reachedOwn = sharing.filter((m) => (m.stepsToday ?? 0) >= (m.stepGoal ?? Infinity)).length;
  const progress = Math.min(1, total / target);
  const done = total >= target;

  return (
    <Card style={styles.mt12}>
      <View style={styles.row}>
        <IconBadge name={done ? 'trophy' : 'people'} tone={done ? 'success' : 'primary'} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong">{w.title}</AppText>
          <AppText variant="caption" tone="muted">
            {w.together(fmt(total), fmt(target))}
          </AppText>
        </View>
      </View>
      <View style={styles.mt12}>
        <ProgressBar
          value={progress}
          height={10}
          color={done ? colors.success : colors.primary}
          accessibilityLabel={w.progressLabel(Math.round(progress * 100))}
        />
      </View>
      <AppText variant="caption" tone="muted" style={styles.mt8}>
        {done ? w.done : w.left(fmt(target - total))}
      </AppText>
      <AppText variant="caption" tone="muted" style={styles.mt4}>
        {w.reachedCount(reachedOwn, sharing.length)}
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  buttons: { flexDirection: 'row', gap: space.sm },
  member: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: 6 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  remove: { padding: 4 },
  code: { letterSpacing: 4, marginTop: 2 },
});
