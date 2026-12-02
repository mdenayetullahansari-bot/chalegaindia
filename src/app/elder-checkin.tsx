import React, { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { confirmAction } from '@/components/admin/adminDialogs';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { supabase } from '@/lib/supabase';
import {
  ElderStatus,
  FollowedElder,
  disableElderCheckIn,
  elderCheckIn,
  enableElderCheckIn,
  followElderWithCode,
  getFollowedElders,
  getMyElderStatus,
  removeAllElderContacts,
  removeElderContact,
  unfollowElder,
} from '@/services/communityService';
import { errorMessage } from '@/services/skillsService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  RadioOption,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  TextField,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

const HOURS = [
  { hour: 9, label: 'By 9 am' },
  { hour: 11, label: 'By 11 am' },
  { hour: 13, label: 'By 1 pm' },
];

const timeOf = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';

const dayOf = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'never';

const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'am' : 'pm'}`;

export default function ElderCheckInScreen() {
  if (!FEATURES.elderCheckIn) return <FeatureUnavailable title="Bhalo Achhen?" fallbackHref="/explore" />;
  return <ElderCheckIn />;
}

function ElderCheckIn() {
  const router = useRouter();
  const [status, setStatus] = useState<ElderStatus | null>(null);
  const [followed, setFollowed] = useState<FollowedElder[]>([]);
  const [isGuest, setIsGuest] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [hour, setHour] = useState(11);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: 'success' | 'danger' } | null>(null);

  const load = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const guest = !user || Boolean(user.is_anonymous);
      setIsGuest(guest);
      if (guest) {
        setState('ready');
        return;
      }
      const [mine, list] = await Promise.all([getMyElderStatus(), getFollowedElders()]);
      setStatus(mine);
      if (mine) setHour(mine.check_by_hour);
      setFollowed(list);
      setState('ready');
    } catch (e) {
      console.log('Elder check-in: load failed', e);
      setState('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const run = async (key: string, action: () => Promise<string | void>, confirm?: string) => {
    if (confirm && !(await confirmAction(confirm, 'Yes'))) return;
    setBusy(key);
    setMessage(null);
    try {
      const result = await action();
      if (typeof result === 'string' && result) setMessage({ text: result, tone: 'success' });
      await load();
    } catch (e) {
      setMessage({ text: errorMessage(e, 'That didn’t work. Please try again.'), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const header = <ScreenHeader title="Bhalo Achhen?" subtitle="Daily check-in for family" fallbackHref="/explore" />;

  if (state === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState />
      </Screen>
    );
  }

  if (state === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title="We couldn’t load check-ins" onRetry={() => { setState('loading'); load(); }} />
        </Card>
      </Screen>
    );
  }

  if (isGuest) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-add"
            title="Create an account first"
            message="Family check-ins need a real account, so the right people can see your status."
            actionLabel="Create account"
            onAction={() => router.push('/auth')}
          />
        </Card>
      </Screen>
    );
  }

  const enabled = Boolean(status?.enabled);

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      {/* My own check-in */}
      {enabled && status ? (
        <Card variant="hero">
          <AppText variant="overline" tone="onDarkMuted">
            Today
          </AppText>
          {status.checked_in_today ? (
            <>
              <View style={[styles.row, styles.mt8]}>
                <Ionicons name="checkmark-circle" size={32} color={palette.limeBright} />
                <AppText variant="title" tone="onDark">
                  You’ve checked in
                </AppText>
              </View>
              <AppText tone="onDarkMuted" style={styles.mt8}>
                Your family can see you’re fine (at {timeOf(status.last_checkin_at)}).
              </AppText>
            </>
          ) : (
            <>
              <AppText variant="title" tone="onDark" style={styles.mt8}>
                Are you well today?
              </AppText>
              <AppText tone="onDarkMuted" style={styles.mt8}>
                Tap once before {hourLabel(status.check_by_hour)} so your family knows you’re fine.
              </AppText>
              <Button
                label="I’m fine today"
                icon="happy"
                variant="onDark"
                loading={busy === 'checkin'}
                fullWidth
                onPress={() => run('checkin', async () => { await elderCheckIn(); })}
                style={styles.bigButton}
              />
            </>
          )}
        </Card>
      ) : (
        <Card variant="hero">
          <AppText variant="title" tone="onDark">
            One tap a day, peace of mind for family
          </AppText>
          <AppText tone="onDarkMuted" style={styles.mt8}>
            Turn this on, then tap “I’m fine today” each morning. Family members you share your code
            with can see if you’ve checked in.
          </AppText>
        </Card>
      )}

      {message ? (
        <AppText variant="caption" tone={message.tone} style={styles.mt12}>
          {message.text}
        </AppText>
      ) : null}

      <SectionHeader title={enabled ? 'My settings' : 'Turn on daily check-in'} />
      <View style={styles.options}>
        {HOURS.map((h) => (
          <RadioOption
            key={h.hour}
            title={h.label}
            description="Family see “not yet” after this time"
            selected={hour === h.hour}
            onPress={() => setHour(h.hour)}
          />
        ))}
      </View>
      <Button
        label={enabled ? 'Save time' : 'Turn on'}
        variant={enabled ? 'secondary' : 'primary'}
        loading={busy === 'enable'}
        fullWidth
        disabled={enabled && status?.check_by_hour === hour}
        onPress={() => run('enable', async () => { await enableElderCheckIn(hour); })}
        style={styles.mt12}
      />

      {enabled && status ? (
        <Card style={styles.mt12}>
          <AppText variant="overline" tone="muted">
            Your family code
          </AppText>
          <AppText variant="display" selectable style={styles.code}>
            {status.invite_code}
          </AppText>
          <AppText variant="caption" tone="muted">
            Share this code only with family or trusted neighbours. They enter it in their own Chalega
            app under “Family I look after”.
          </AppText>
          <AppText variant="bodyStrong" style={styles.mt12}>
            {status.contacts.length ? 'Who can see your check-ins' : 'No one follows your check-ins yet.'}
          </AppText>
          {status.contacts.map((c) => (
            <View key={c.id} style={[styles.rowBetween, styles.mt8]}>
              <AppText variant="body" style={styles.flex}>
                {c.name}
              </AppText>
              <Button
                label="Remove"
                size="sm"
                variant="ghost"
                loading={busy === `remove-${c.id}`}
                onPress={() =>
                  run(`remove-${c.id}`, () => removeElderContact(c.id), `Stop ${c.name} seeing your check-ins?`)
                }
              />
            </View>
          ))}
          {status.contacts.length ? (
            <AppText variant="caption" tone="muted" style={styles.mt8}>
              Don’t recognise someone? Remove them. “Remove everyone” also gives you a new code.
            </AppText>
          ) : null}
          <View style={[styles.buttonRow, styles.mt12]}>
            {status.contacts.length ? (
              <Button
                label="Remove everyone"
                size="sm"
                variant="secondary"
                loading={busy === 'remove'}
                onPress={() => run('remove', removeAllElderContacts, 'Remove all family members and get a new code?')}
              />
            ) : null}
            <Button
              label="Turn off"
              size="sm"
              variant="ghost"
              loading={busy === 'disable'}
              onPress={() => run('disable', disableElderCheckIn, 'Turn off daily check-ins?')}
            />
          </View>
        </Card>
      ) : null}

      {/* Family I look after */}
      <SectionHeader title="Family I look after" />
      {followed.length > 0 ? (
        <Card padded={false}>
          {followed.map((f, index) => (
            <View key={f.elder_id} style={[styles.person, index > 0 && styles.divider]}>
              <View style={styles.rowBetween}>
                <View style={styles.flex}>
                  <AppText variant="subheading">{f.name}</AppText>
                  <AppText variant="caption" tone="muted">
                    {f.checked_in_today
                      ? `Checked in today at ${timeOf(f.last_checkin_at)}`
                      : `Last check-in: ${dayOf(f.last_checkin_at)}`}
                  </AppText>
                </View>
                <StatusPill
                  label={
                    !f.enabled ? 'Paused' : f.checked_in_today ? 'Fine today' : f.overdue ? 'Not yet' : 'Waiting'
                  }
                  tone={!f.enabled ? 'neutral' : f.checked_in_today ? 'success' : f.overdue ? 'danger' : 'warning'}
                  icon={f.checked_in_today ? 'checkmark' : f.overdue ? 'alert' : undefined}
                />
              </View>
              {f.overdue && f.enabled ? (
                <AppText variant="caption" tone="danger" style={styles.mt8}>
                  No check-in since {hourLabel(f.check_by_hour)}. Consider giving them a call.
                </AppText>
              ) : null}
              <Button
                label="Stop following"
                size="sm"
                variant="ghost"
                loading={busy === `unfollow-${f.elder_id}`}
                onPress={() => run(`unfollow-${f.elder_id}`, () => unfollowElder(f.elder_id), `Stop following ${f.name}?`)}
              />
            </View>
          ))}
        </Card>
      ) : null}

      <Card style={followed.length ? styles.mt12 : undefined}>
        <TextField
          label="Enter a family member’s code"
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase())}
          autoCapitalize="characters"
          maxLength={8}
          placeholder="e.g. K7M2QX9P"
        />
        <Button
          label="Follow"
          size="sm"
          disabled={code.trim().length !== 8}
          loading={busy === 'follow'}
          onPress={() =>
            run('follow', async () => {
              const name = await followElderWithCode(code.trim());
              setCode('');
              return `You now follow ${name}.`;
            })
          }
        />
      </Card>

      <Card variant="muted" style={styles.mt24}>
        <AppText variant="caption" tone="muted">
          Chalega doesn’t send alerts yet: open this screen to see today’s status. This is a
          reassurance tool, not an emergency service. In an emergency call 112.
        </AppText>
        <Button
          label="Call 112"
          size="sm"
          variant="ghost"
          icon="call"
          onPress={() => Linking.openURL('tel:112')}
          style={styles.mt8}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  options: { gap: space.sm },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt24: { marginTop: space.xxl },
  bigButton: { marginTop: space.lg, minHeight: 56 },
  code: { letterSpacing: 4, marginVertical: space.sm, fontVariant: ['tabular-nums'] },
  person: { padding: space.lg, gap: space.xs },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
