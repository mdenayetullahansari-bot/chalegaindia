import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { confirmDestructive } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import { getStrings, useT } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import {
  WalkGroup,
  createWalkGroup,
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

/** Stored on the group in English, e.g. "Mon, Wed, Fri" or "Every day". */
const daysLabel = (picked: string[]) =>
  picked.length === 7 ? 'Every day' : DAYS.filter((d) => picked.includes(d)).join(', ');

/** Index into t.dates.weekdaysShort (Sunday first). */
const DAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

type T = ReturnType<typeof useT>;

const dayName = (t: T, d: string) => (d in DAY_INDEX ? t.dates.weekdaysShort[DAY_INDEX[d]] : d);

/** The stored English days, shown in the app's language. */
const daysText = (t: T, stored: string) =>
  stored === 'Every day' ? t.walkGroups.everyDay : stored.split(', ').map((d) => dayName(t, d)).join(', ');

/** "06:00" or "06:00:00" → "6:00 am" in the app's language. */
const timeText = (t: T, value: string) => {
  const [h, m] = value.split(':').map(Number);
  return t.dates.time(h, m);
};

export default function WalkGroupsScreen() {
  const t = useT();
  if (!FEATURES.walkGroups) return <FeatureUnavailable title={t.walkGroups.title} fallbackHref="/walking" />;
  return <WalkGroups />;
}

function WalkGroups() {
  const router = useRouter();
  const t = useT();
  const w = t.walkGroups;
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

  const toggle = (g: WalkGroup) => {
    if (!g.is_member) {
      void act(g);
      return;
    }
    const s = getStrings().walkGroups;
    confirmDestructive({
      title: s.leaveTitle,
      message: s.leaveBody(g.name),
      confirmLabel: s.leave,
      onConfirm: () => void act(g),
    });
  };

  const act = async (g: WalkGroup) => {
    setBusy(g.id);
    setMessage(null);
    try {
      if (g.is_member) await leaveWalkGroup(g.id);
      else await joinWalkGroup(g.id);
      await load();
    } catch (e) {
      setMessage(errorMessage(e, getStrings().walkGroups.failed));
    } finally {
      setBusy(null);
    }
  };

  const errors = {
    name: name.trim().length < 3 ? w.nameError : null,
    meetingPoint: meetingPoint.trim().length < 3 ? w.meetError : null,
    days: days.length === 0 ? w.daysError : null,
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
      setMessage(errorMessage(e, getStrings().walkGroups.createFailed));
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <ScreenHeader
      title={mode === 'create' ? w.createTitle : w.title}
      subtitle={w.subtitle}
      fallbackHref="/walking"
      onBack={mode === 'create' ? () => setMode('list') : undefined}
    />
  );

  if (state === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (state === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={w.loadError} onRetry={() => { setState('loading'); load(); }} />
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
            title={w.sentTitle}
            message={w.sentBody}
            actionLabel={w.back}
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
              <Button label={w.send} icon="checkmark" loading={busy === 'create'} fullWidth onPress={create} />
            </View>
          }
        >
          <Card>
            <TextField
              label={w.name}
              value={name}
              onChangeText={setName}
              placeholder={w.namePlaceholder}
              maxLength={60}
              error={attempted ? errors.name : null}
            />
            <TextField
              label={w.meetingPoint}
              value={meetingPoint}
              onChangeText={setMeetingPoint}
              icon="location-outline"
              placeholder={w.meetPlaceholder}
              maxLength={120}
              error={attempted ? errors.meetingPoint : null}
            />
            <TextField
              label={w.about}
              value={description}
              onChangeText={setDescription}
              multiline
              textAlignVertical="top"
              placeholder={w.aboutPlaceholder}
              maxLength={400}
            />
          </Card>

          <SectionHeader title={w.days} />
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
                    {dayName(t, d)}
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

          <SectionHeader title={w.startTime} />
          <View style={styles.chips}>
            {TIMES.map((slot) => (
              <Pressable
                key={slot}
                onPress={() => setTime(slot)}
                accessibilityRole="radio"
                accessibilityState={{ selected: time === slot }}
                style={[styles.chip, time === slot && styles.chipActive]}
              >
                <AppText variant="caption" style={[styles.chipText, time === slot && styles.chipTextActive]}>
                  {timeText(t, slot)}
                </AppText>
              </Pressable>
            ))}
          </View>

          <SectionHeader title={w.who} />
          <View style={styles.options}>
            <RadioOption title={w.everyone} selected={!womenOnly} onPress={() => setWomenOnly(false)} />
            <RadioOption
              title={w.womenOnly}
              description={w.womenOnlyBody}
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
          {w.heroTitle}
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt8}>
          {w.heroBody}
        </AppText>
        {!isGuest ? (
          <Button label={w.start} icon="add" variant="onDark" onPress={() => { setAttempted(false); setMode('create'); }} style={styles.mt12} />
        ) : null}
      </Card>

      {isGuest ? (
        <Card style={styles.mt12}>
          <EmptyState
            icon="person-add"
            title={w.guestTitle}
            message={w.guestBody}
            actionLabel={w.createAccount}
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
          <SectionHeader title={w.mine} />
          <View style={styles.list}>
            {mine.map((g) => (
              <GroupCard key={g.id} group={g} busy={busy === g.id} canAct={!isGuest} onToggle={() => toggle(g)} />
            ))}
          </View>
        </>
      ) : null}

      <SectionHeader title={wardId ? w.near(wardId) : w.groups} />
      {others.length === 0 ? (
        <Card>
          <EmptyState
            icon="people-outline"
            title={w.emptyTitle}
            message={w.emptyBody}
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
          {w.safety}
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
  const t = useT();
  const w = t.walkGroups;
  const live = g.status === 'approved';
  return (
    <Card>
      <View style={styles.row}>
        <IconBadge name={g.women_only ? 'woman' : 'people'} tone={g.women_only ? 'danger' : 'primary'} />
        <View style={styles.flex}>
          <AppText variant="subheading">{g.name}</AppText>
          <AppText variant="caption" tone="muted">
            {daysText(t, g.days)} · {timeText(t, g.start_time)}
          </AppText>
        </View>
        {!live ? (
          <StatusPill label={g.status === 'pending' ? w.underReview : g.status === 'rejected' ? w.notApproved : w.archived} tone={g.status === 'rejected' ? 'danger' : 'warning'} />
        ) : g.same_ward ? (
          <StatusPill label={w.yourWard} tone="success" />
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
          {w.members(g.member_count)}
          {g.women_only ? w.womenOnlyTag : ''}
        </AppText>
        {live && canAct ? (
          <Button
            label={g.is_member ? w.leave : w.join}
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
