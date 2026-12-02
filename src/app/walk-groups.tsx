import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { confirmAction } from '@/components/admin/adminDialogs';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { supabase } from '@/lib/supabase';
import {
  WalkGroup,
  createWalkGroup,
  formatTime,
  joinWalkGroup,
  leaveWalkGroup,
  listWalkGroups,
} from '@/services/communityService';
import { errorMessage, getMyWardId } from '@/services/skillsService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconBadge,
  LoadingState,
  RadioOption,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  TextField,
  colors,
  radius,
  space,
  tones,
} from '@/ui';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TIMES = ['05:30', '06:00', '06:30', '07:00', '17:00', '17:30', '18:00', '18:30'];

const daysLabel = (picked: string[]) =>
  picked.length === 7 ? 'Every day' : DAYS.filter((d) => picked.includes(d)).join(', ');

export default function WalkGroupsScreen() {
  if (!FEATURES.walkGroups) return <FeatureUnavailable title="Walk groups" fallbackHref="/walking" />;
  return <WalkGroups />;
}

function WalkGroups() {
  const router = useRouter();
  const [groups, setGroups] = useState<WalkGroup[]>([]);
  const [wardId, setWardId] = useState<number | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [mode, setMode] = useState<'list' | 'create' | 'created'>('list');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Create form
  const [name, setName] = useState('');
  const [meetingPoint, setMeetingPoint] = useState('');
  const [days, setDays] = useState<string[]>(['Mon', 'Wed', 'Fri']);
  const [time, setTime] = useState('06:00');
  const [womenOnly, setWomenOnly] = useState(false);
  const [description, setDescription] = useState('');
  const [attempted, setAttempted] = useState(false);

  const load = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setIsGuest(!user || Boolean(user.is_anonymous));
      const ward = await getMyWardId();
      setWardId(ward);
      setGroups(await listWalkGroups(ward));
      setState('ready');
    } catch (e) {
      console.log('Walk groups: load failed', e);
      setState('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const toggle = async (g: WalkGroup) => {
    if (g.is_member && !(await confirmAction(`Leave ${g.name}?`, 'Leave'))) return;
    setBusy(g.id);
    setMessage(null);
    try {
      if (g.is_member) await leaveWalkGroup(g.id);
      else await joinWalkGroup(g.id);
      await load();
    } catch (e) {
      setMessage(errorMessage(e, 'That didn’t work. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const errors = {
    name: name.trim().length < 3 ? 'Please give your group a name' : null,
    meetingPoint: meetingPoint.trim().length < 3 ? 'Where do you meet?' : null,
    days: days.length === 0 ? 'Pick at least one day' : null,
  };
  const valid = Object.values(errors).every((e) => e === null);

  const create = async () => {
    setAttempted(true);
    setMessage(null);
    if (!valid) return;
    setBusy('create');
    try {
      await createWalkGroup({
        name: name.trim(),
        meetingPoint: meetingPoint.trim(),
        wardId,
        days: daysLabel(days),
        startTime: time,
        womenOnly,
        description: description.trim(),
      });
      setMode('created');
      await load();
    } catch (e) {
      setMessage(errorMessage(e, 'We couldn’t create the group. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <ScreenHeader
      title={mode === 'create' ? 'Start a walk group' : 'Walk groups'}
      subtitle="Walk together, stay safe"
      fallbackHref="/walking"
      onBack={mode === 'create' ? () => setMode('list') : undefined}
    />
  );

  if (state === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Finding walk groups…" />
      </Screen>
    );
  }

  if (state === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title="We couldn’t load walk groups" onRetry={() => { setState('loading'); load(); }} />
        </Card>
      </Screen>
    );
  }

  if (mode === 'created') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="checkmark-circle"
            title="Group sent for review"
            message="The Chalega team checks every group before it appears to others. You’ll see it in the list as “Under review” until then."
            actionLabel="Back to walk groups"
            onAction={() => setMode('list')}
          />
        </Card>
      </Screen>
    );
  }

  if (mode === 'create') {
    return (
      <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Screen
          edges={['top', 'bottom']}
          header={header}
          footer={
            <View style={styles.footer}>
              <Button label="Send for review" icon="checkmark" loading={busy === 'create'} fullWidth onPress={create} />
            </View>
          }
        >
          <Card>
            <TextField
              label="Group name *"
              value={name}
              onChangeText={setName}
              placeholder="e.g. Padmapukur morning walkers"
              maxLength={60}
              error={attempted ? errors.name : null}
            />
            <TextField
              label="Meeting point *"
              value={meetingPoint}
              onChangeText={setMeetingPoint}
              icon="location-outline"
              placeholder="e.g. Rabindra Sarobar, gate no. 2"
              maxLength={120}
              error={attempted ? errors.meetingPoint : null}
            />
            <TextField
              label="About the group"
              value={description}
              onChangeText={setDescription}
              multiline
              textAlignVertical="top"
              placeholder="Pace, distance, who it’s for"
              maxLength={400}
            />
          </Card>

          <SectionHeader title="Days *" />
          <View style={styles.chips}>
            {DAYS.map((d) => {
              const on = days.includes(d);
              return (
                <Pressable
                  key={d}
                  onPress={() => setDays(on ? days.filter((x) => x !== d) : [...days, d])}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  style={[styles.chip, on && styles.chipActive]}
                >
                  <AppText variant="caption" style={[styles.chipText, on && styles.chipTextActive]}>
                    {d}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          {attempted && errors.days ? (
            <AppText variant="caption" tone="danger" style={styles.mt8}>
              {errors.days}
            </AppText>
          ) : null}

          <SectionHeader title="Start time" />
          <View style={styles.chips}>
            {TIMES.map((t) => (
              <Pressable
                key={t}
                onPress={() => setTime(t)}
                accessibilityRole="radio"
                accessibilityState={{ selected: time === t }}
                style={[styles.chip, time === t && styles.chipActive]}
              >
                <AppText variant="caption" style={[styles.chipText, time === t && styles.chipTextActive]}>
                  {formatTime(`${t}:00`)}
                </AppText>
              </Pressable>
            ))}
          </View>

          <SectionHeader title="Who can join" />
          <View style={styles.options}>
            <RadioOption title="Everyone" selected={!womenOnly} onPress={() => setWomenOnly(false)} />
            <RadioOption
              title="Women only"
              description="Only members whose profile says women can join. You must be a woman to start one."
              selected={womenOnly}
              onPress={() => setWomenOnly(true)}
            />
          </View>

          {message ? (
            <AppText variant="caption" tone="danger" style={styles.mt12}>
              {message}
            </AppText>
          ) : null}
        </Screen>
      </KeyboardAvoidingView>
    );
  }

  const mine = groups.filter((g) => g.is_member || g.is_mine);
  const others = groups.filter((g) => !g.is_member && !g.is_mine);

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card variant="hero">
        <AppText variant="title" tone="onDark">
          Walk with your neighbours
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt8}>
          Morning and evening groups in parks and lakes near you. Safer, more fun, and you’re more
          likely to keep going.
        </AppText>
        {!isGuest ? (
          <Button label="Start a group" icon="add" variant="onDark" onPress={() => { setAttempted(false); setMode('create'); }} style={styles.mt12} />
        ) : null}
      </Card>

      {isGuest ? (
        <Card style={styles.mt12}>
          <EmptyState
            icon="person-add"
            title="Create an account to join"
            message="You can look around as a guest. Joining or starting a group needs a free account."
            actionLabel="Create account"
            onAction={() => router.push('/auth')}
          />
        </Card>
      ) : null}

      {message ? (
        <AppText variant="caption" tone="danger" style={styles.mt12}>
          {message}
        </AppText>
      ) : null}

      {mine.length > 0 ? (
        <>
          <SectionHeader title="My groups" />
          <View style={styles.list}>
            {mine.map((g) => (
              <GroupCard key={g.id} group={g} busy={busy === g.id} canAct={!isGuest} onToggle={() => toggle(g)} />
            ))}
          </View>
        </>
      ) : null}

      <SectionHeader title={wardId ? `Groups near Ward ${wardId}` : 'Groups'} />
      {others.length === 0 ? (
        <Card>
          <EmptyState
            icon="people-outline"
            title="No groups yet"
            message="Be the first to start a walk group in your area."
          />
        </Card>
      ) : (
        <View style={styles.list}>
          {others.map((g) => (
            <GroupCard key={g.id} group={g} busy={busy === g.id} canAct={!isGuest} onToggle={() => toggle(g)} />
          ))}
        </View>
      )}

      <Card variant="muted" style={styles.mt24}>
        <AppText variant="caption" tone="muted">
          Meet in public places, walk in daylight where you can, and tell someone where you’re going.
          Groups are checked by Chalega before they appear.
        </AppText>
      </Card>
    </Screen>
  );
}

function GroupCard({
  group: g,
  busy,
  canAct,
  onToggle,
}: {
  group: WalkGroup;
  busy: boolean;
  canAct: boolean;
  onToggle: () => void;
}) {
  const live = g.status === 'approved';
  return (
    <Card>
      <View style={styles.row}>
        <IconBadge name={g.women_only ? 'woman' : 'people'} tone={g.women_only ? 'danger' : 'primary'} />
        <View style={styles.flex}>
          <AppText variant="subheading">{g.name}</AppText>
          <AppText variant="caption" tone="muted">
            {g.days} · {formatTime(g.start_time)}
          </AppText>
        </View>
        {!live ? (
          <StatusPill label={g.status === 'pending' ? 'Under review' : g.status === 'rejected' ? 'Not approved' : 'Archived'} tone={g.status === 'rejected' ? 'danger' : 'warning'} />
        ) : g.same_ward ? (
          <StatusPill label="Your ward" tone="success" />
        ) : null}
      </View>
      <View style={[styles.meetRow, styles.mt8]}>
        <Ionicons name="location-outline" size={14} color={colors.textMuted} />
        <AppText variant="caption" style={styles.flex}>
          {g.meeting_point}
        </AppText>
      </View>
      {g.description ? (
        <AppText variant="caption" tone="muted" style={styles.mt4}>
          {g.description}
        </AppText>
      ) : null}
      <View style={[styles.rowBetween, styles.mt12]}>
        <AppText variant="caption" tone="muted">
          {g.member_count} {g.member_count === 1 ? 'member' : 'members'}
          {g.women_only ? ' · Women only' : ''}
        </AppText>
        {live && canAct ? (
          <Button
            label={g.is_member ? 'Leave' : 'Join'}
            size="sm"
            variant={g.is_member ? 'secondary' : 'primary'}
            loading={busy}
            onPress={onToggle}
          />
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  meetRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  list: { gap: space.md },
  options: { gap: space.sm },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt24: { marginTop: space.xxl },
  footer: { paddingHorizontal: space.gutter, paddingVertical: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    minHeight: 40,
    minWidth: 52,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: { borderColor: colors.primary, backgroundColor: tones.primary.bg },
  chipText: { fontWeight: '600' },
  chipTextActive: { color: colors.primary },
});
