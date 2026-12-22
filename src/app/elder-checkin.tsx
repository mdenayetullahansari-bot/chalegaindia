import React, { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { confirmAction } from '@/components/admin/adminDialogs';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { Strings, useT } from '@/lib/i18n';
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
  space,
} from '@/ui';

const HOURS = [9, 11, 13];

const timeOf = (iso: string | null, t: Strings) => {
  if (!iso) return '';
  const d = new Date(iso);
  return t.dates.time(d.getHours(), d.getMinutes());
};

const dayOf = (iso: string | null, t: Strings) => {
  if (!iso) return t.elder.never;
  const d = new Date(iso);
  return `${d.getDate()} ${t.dates.monthsShort[d.getMonth()]}`;
};

export default function ElderCheckInScreen() {
  const title = useT().elder.title;
  if (!FEATURES.elderCheckIn) return <FeatureUnavailable title={title} fallbackHref="/explore" />;
  return <ElderCheckIn />;
}

function ElderCheckIn() {
  const t = useT();
  const w = t.elder;
  const hourLabel = (h: number) => t.dates.hour(h);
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
    if (confirm && !(await confirmAction(confirm, w.yes))) return;
    setBusy(key);
    setMessage(null);
    try {
      const result = await action();
      if (typeof result === 'string' && result) setMessage({ text: result, tone: 'success' });
      await load();
    } catch (e) {
      setMessage({ text: errorMessage(e, w.tryAgain), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/explore" />;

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
          <ErrorState title={w.loadError} onRetry={() => { setState('loading'); load(); }} />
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
            title={w.accountTitle}
            message={w.accountBody}
            actionLabel={w.createAccount}
            onAction={() => router.push('/auth')}
          />
        </Card>
      </Screen>
    );
  }

  const enabled = Boolean(status?.enabled);

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Button
        label={t.more.sos}
        icon="alert-circle"
        variant="danger"
        fullWidth
        onPress={() => router.push('/sos')}
        style={styles.sosButton}
      />

      {/* My own check-in */}
      {enabled && status ? (
        <Card variant="hero">
          <AppText variant="overline" tone="onDarkMuted">
            {w.today}
          </AppText>
          {status.checked_in_today ? (
            <>
              <View style={[styles.row, styles.mt8]}>
                <Ionicons name="checkmark-circle" size={32} color={palette.limeBright} />
                <AppText variant="title" tone="onDark">
                  {w.checkedIn}
                </AppText>
              </View>
              <AppText tone="onDarkMuted" style={styles.mt8}>
                {w.familySees(timeOf(status.last_checkin_at, t))}
              </AppText>
            </>
          ) : (
            <>
              <AppText variant="title" tone="onDark" style={styles.mt8}>
                {w.areYouWell}
              </AppText>
              <AppText tone="onDarkMuted" style={styles.mt8}>
                {w.tapBefore(hourLabel(status.check_by_hour))}
              </AppText>
              <Button
                label={w.imFine}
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
            {w.introTitle}
          </AppText>
          <AppText tone="onDarkMuted" style={styles.mt8}>
            {w.introBody}
          </AppText>
        </Card>
      )}

      {message ? (
        <AppText variant="caption" tone={message.tone} style={styles.mt12}>
          {message.text}
        </AppText>
      ) : null}

      <SectionHeader title={enabled ? w.mySettings : w.turnOnSection} />
      <View style={styles.options}>
        {HOURS.map((h) => (
          <RadioOption
            key={h}
            title={w.byHour(hourLabel(h))}
            description={w.hourHint}
            selected={hour === h}
            onPress={() => setHour(h)}
          />
        ))}
      </View>
      <Button
        label={enabled ? w.saveTime : w.turnOn}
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
            {w.yourCode}
          </AppText>
          <AppText variant="display" selectable style={styles.code}>
            {status.invite_code}
          </AppText>
          <AppText variant="caption" tone="muted">
            {w.codeNote}
          </AppText>
          <AppText variant="bodyStrong" style={styles.mt12}>
            {status.contacts.length ? w.whoCanSee : w.noOne}
          </AppText>
          {status.contacts.map((c) => (
            <View key={c.id} style={[styles.rowBetween, styles.mt8]}>
              <AppText variant="body" style={styles.flex}>
                {c.name}
              </AppText>
              <Button
                label={w.remove}
                size="sm"
                variant="ghost"
                loading={busy === `remove-${c.id}`}
                onPress={() =>
                  run(`remove-${c.id}`, () => removeElderContact(c.id), w.removeConfirm(c.name))
                }
              />
            </View>
          ))}
          {status.contacts.length ? (
            <AppText variant="caption" tone="muted" style={styles.mt8}>
              {w.dontRecognise}
            </AppText>
          ) : null}
          <View style={[styles.buttonRow, styles.mt12]}>
            {status.contacts.length ? (
              <Button
                label={w.removeEveryone}
                size="sm"
                variant="secondary"
                loading={busy === 'remove'}
                onPress={() => run('remove', removeAllElderContacts, w.removeEveryoneConfirm)}
              />
            ) : null}
            <Button
              label={w.turnOff}
              size="sm"
              variant="ghost"
              loading={busy === 'disable'}
              onPress={() => run('disable', disableElderCheckIn, w.turnOffConfirm)}
            />
          </View>
        </Card>
      ) : null}

      {/* Family I look after */}
      <SectionHeader title={w.lookAfter} />
      {followed.length > 0 ? (
        <Card padded={false}>
          {followed.map((f, index) => (
            <View key={f.elder_id} style={[styles.person, index > 0 && styles.divider]}>
              <View style={styles.rowBetween}>
                <View style={styles.flex}>
                  <AppText variant="subheading">{f.name}</AppText>
                  <AppText variant="caption" tone="muted">
                    {f.checked_in_today
                      ? w.checkedInAt(timeOf(f.last_checkin_at, t))
                      : w.lastCheckIn(dayOf(f.last_checkin_at, t))}
                  </AppText>
                </View>
                <StatusPill
                  label={
                    !f.enabled ? w.paused : f.checked_in_today ? w.fineToday : f.overdue ? w.notYet : w.waiting
                  }
                  tone={!f.enabled ? 'neutral' : f.checked_in_today ? 'success' : f.overdue ? 'danger' : 'warning'}
                  icon={f.checked_in_today ? 'checkmark' : f.overdue ? 'alert' : undefined}
                />
              </View>
              {f.overdue && f.enabled ? (
                <AppText variant="caption" tone="danger" style={styles.mt8}>
                  {w.noCheckIn(hourLabel(f.check_by_hour))}
                </AppText>
              ) : null}
              <Button
                label={w.stopFollowing}
                size="sm"
                variant="ghost"
                loading={busy === `unfollow-${f.elder_id}`}
                onPress={() => run(`unfollow-${f.elder_id}`, () => unfollowElder(f.elder_id), w.stopFollowingConfirm(f.name))}
              />
            </View>
          ))}
        </Card>
      ) : null}

      <Card style={followed.length ? styles.mt12 : undefined}>
        <TextField
          label={w.enterCode}
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase())}
          autoCapitalize="characters"
          maxLength={8}
          placeholder={w.egCode}
        />
        <Button
          label={w.follow}
          size="sm"
          disabled={code.trim().length !== 8}
          loading={busy === 'follow'}
          onPress={() =>
            run('follow', async () => {
              const name = await followElderWithCode(code.trim());
              setCode('');
              return w.nowFollow(name);
            })
          }
        />
      </Card>

      <Card variant="muted" style={styles.mt24}>
        <AppText variant="caption" tone="muted">
          {w.noAlerts}
        </AppText>
        <Button
          label={w.call112}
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
  sosButton: { marginBottom: space.md },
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
