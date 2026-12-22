/**
 * Finish your profile: four short steps that unlock the ward and age-group
 * features (ward, age, gender) and SOS, Shabash and reminders
 * (notifications). Finishing all four earns 50 points, once.
 */
import React, { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { notify } from '@/components/admin/adminDialogs';
import { getStrings, useT } from '@/lib/i18n';
import { enableOrderUpdates } from '@/lib/pushNotifications';
import {
  claimProfileBonus,
  doneCount,
  PROFILE_STEPS,
  getProfileCompletion,
  saveAgeGender,
  type Gender,
  type ProfileCompletion,
} from '@/services/profileCompletionService';
import { AppText, Button, Card, ErrorState, LoadingState, ProgressBar, RadioOption, Screen, ScreenHeader, StatusPill, TextField, colors, space } from '@/ui';

const fp = () => getStrings().finishProfile;

function StepHeader({ done, number, title, why }: { done: boolean; number: number; title: string; why: string }) {
  return (
    <View style={styles.stepHead}>
      <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={done ? colors.success : colors.textSubtle} />
      <View style={styles.flex}>
        <AppText variant="bodyStrong">{`${number}. ${title}`}</AppText>
        <AppText variant="caption" tone="muted">
          {why}
        </AppText>
      </View>
    </View>
  );
}

export default function FinishProfileScreen() {
  const w = useT().finishProfile;
  const router = useRouter();
  const [c, setC] = useState<ProfileCompletion | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [age, setAge] = useState('');
  const [name, setName] = useState('');
  const [working, setWorking] = useState('');
  const [pushDenied, setPushDenied] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const next = await getProfileCompletion();
      setC(next);
      if (next?.age != null) setAge(String(next.age));
      if (next?.name) setName(next.name);
    } catch (e) {
      console.warn('[FINISH_PROFILE] Load failed:', e);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const run = async (key: string, task: () => Promise<void>) => {
    try {
      setWorking(key);
      await task();
      await load();
    } catch (e) {
      console.warn('[FINISH_PROFILE] Save failed:', e);
      notify(fp().saveFailed, fp().title);
    } finally {
      setWorking('');
    }
  };

  const saveName = () => {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (clean.length < 2 || clean.length > 60) {
      notify(fp().nameError, fp().title);
      return;
    }
    void run('name', () => saveAgeGender({ full_name: clean }));
  };

  const saveAge = () => {
    const n = Number(age.trim());
    if (!Number.isInteger(n) || n < 18 || n > 100) {
      notify(fp().ageError, fp().title);
      return;
    }
    void run('age', () => saveAgeGender({ age: n }));
  };

  const turnOnNotifications = () =>
    run('push', async () => {
      const result = await enableOrderUpdates();
      setPushDenied(result === 'denied');
      if (result === 'unavailable') notify(fp().pushUnavailable, fp().title);
    });

  const claim = () =>
    run('claim', async () => {
      const points = await claimProfileBonus();
      notify(points > 0 ? fp().claimed(points) : fp().allSet, fp().title);
    });

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (failed || !c) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={w.errorTitle} message={w.errorBody} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const done = doneCount(c);
  const all = done === PROFILE_STEPS;

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card variant="hero" style={styles.gap}>
        <AppText variant="overline" tone="onDarkMuted">
          {w.progress(done)}
        </AppText>
        <AppText variant="subheading" tone="onDark">
          {all ? w.heroDone : w.heroTitle}
        </AppText>
        <AppText tone="onDarkMuted">{w.heroBody}</AppText>
        <ProgressBar value={done / PROFILE_STEPS} />
      </Card>

      <Card style={[styles.gap, styles.mt]}>
        <StepHeader done={c.name !== null} number={1} title={w.nameTitle} why={w.nameWhy} />
        <View style={styles.inline}>
          <View style={styles.flex}>
            <TextField label={w.nameLabel} value={name} onChangeText={setName} maxLength={60} autoCapitalize="words" placeholder="Firdous Ansari" />
          </View>
          <Button
            label={w.save}
            size="sm"
            variant={c.name !== null && c.name === name.trim() ? 'ghost' : 'primary'}
            loading={working === 'name'}
            disabled={!!working}
            onPress={saveName}
          />
        </View>
      </Card>

      <Card style={[styles.gap, styles.mt]}>
        <StepHeader done={c.ward} number={2} title={c.ward && c.wardNumber ? w.wardDone(c.wardNumber) : w.wardTitle} why={w.wardWhy} />
        <Button
          label={c.ward ? w.wardChange : w.wardFind}
          icon="location"
          size="sm"
          variant={c.ward ? 'ghost' : 'primary'}
          onPress={() => router.push('/kmc-ward')}
        />
      </Card>

      <Card style={[styles.gap, styles.mt]}>
        <StepHeader done={c.age !== null} number={3} title={w.ageTitle} why={w.ageWhy} />
        <View style={styles.inline}>
          <View style={styles.flex}>
            <TextField label={w.ageLabel} value={age} onChangeText={setAge} keyboardType="number-pad" maxLength={3} placeholder="45" />
          </View>
          <Button
            label={w.save}
            size="sm"
            variant={c.age !== null && String(c.age) === age.trim() ? 'ghost' : 'primary'}
            loading={working === 'age'}
            disabled={!!working}
            onPress={saveAge}
          />
        </View>
      </Card>

      <Card style={[styles.gap, styles.mt]}>
        <StepHeader done={c.gender !== null} number={4} title={w.genderTitle} why={w.genderWhy} />
        {(['women', 'men'] as Gender[]).map((g) => (
          <RadioOption
            key={g}
            title={g === 'women' ? w.women : w.men}
            selected={c.gender === g}
            disabled={!!working}
            onPress={() => {
              if (c.gender !== g) void run('gender', () => saveAgeGender({ gender: g }));
            }}
          />
        ))}
      </Card>

      <Card style={[styles.gap, styles.mt]}>
        <StepHeader done={c.notifications} number={5} title={w.pushTitle} why={w.pushWhy} />
        {c.notifications ? (
          <StatusPill label={w.pushOn} tone="success" icon="notifications" />
        ) : pushDenied ? (
          <>
            <AppText variant="caption" tone="muted">
              {w.pushDenied}
            </AppText>
            <Button label={w.openSettings} icon="settings" size="sm" variant="secondary" onPress={() => Linking.openSettings().catch(() => undefined)} />
          </>
        ) : (
          <Button label={w.pushTurnOn} icon="notifications" size="sm" loading={working === 'push'} disabled={!!working} onPress={turnOnNotifications} />
        )}
      </Card>

      <View style={styles.mt}>
        {c.claimed ? (
          <StatusPill label={w.claimedPill} tone="success" icon="checkmark-circle" />
        ) : (
          <Button label={all ? w.claim : w.claimLocked(PROFILE_STEPS - done)} icon="gift" fullWidth disabled={!all || !!working} loading={working === 'claim'} onPress={claim} />
        )}
      </View>
      <AppText variant="caption" tone="muted" align="center" style={styles.mt}>
        {w.privacy}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  mt: { marginTop: space.lg },
  flex: { flex: 1, gap: 2 },
  stepHead: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  inline: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
});
