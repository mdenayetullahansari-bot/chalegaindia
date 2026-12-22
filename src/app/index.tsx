import React, { useCallback, useRef, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from '@/lib/supabase';
import { localUserId } from '@/lib/localUser';
import { useT, type Strings } from '@/lib/i18n';
import { readTodayStepsFromHealthConnect, readYesterdayStepsFromHealthConnect } from '@/lib/healthConnect';
import { keepWalkNudgesFresh } from '@/lib/walkNudges';
import { stepStreakFromRows } from '@/lib/stepStreak';
import { syncDailySteps, syncStepsForDate } from '@/services/dailyStepsService';
import { AajKolkataCard } from '@/components/home/AajKolkataCard';
import { FestivalCard } from '@/components/home/FestivalCard';
import { FEATURES } from '@/lib/features';
import { useElderMode } from '@/lib/elderMode';
import { ElderHome } from '@/components/home/ElderHome';
import { PROFILE_STEPS, doneCount, getProfileCompletion } from '@/services/profileCompletionService';
import { ensureBackgroundStepSync } from '@/services/backgroundStepSync';
import { getHealthConnectStatus, requestBackgroundStepReads } from '@/lib/healthConnect';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  ListRow,
  ProgressBar,
  Screen,
  SectionHeader,
  SegmentedProgress,
  Skeleton,
  Stat,
  StatusPill,
  Tile,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

/* ------------------------------------------------------------------ */
/* Data helpers (unchanged from the previous Home implementation)     */
/* ------------------------------------------------------------------ */

const getLocalDateKey = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

/** Days in a row with steps, with one rest day a week (src/lib/stepStreak.ts). */
const getStreakFromSteps = (
  rows: { step_date: string; steps: number | null }[],
  today: string,
) => stepStreakFromRows(rows, today).days;

const getGreeting = (t: Strings) => {
  const hour = new Date().getHours();
  if (hour < 5) return t.home.goodEvening;
  if (hour < 12) return t.home.goodMorning;
  if (hour < 17) return t.home.goodAfternoon;
  return t.home.goodEvening;
};

/**
 * Refresh while Home is visible and the app is in front, so steps synced
 * from Walk show up. Each refresh is four requests, so once a minute keeps
 * data and battery use low on cheap phones (it was every 15 seconds).
 * Pull to refresh still updates at once.
 */
const REFRESH_INTERVAL_MS = 60000;
/** Set when the person taps Skip on the age and gender card. */
/** When the person last tapped Not now on the profile card (ms); the card returns after 7 days. */
const PROFILE_SNOOZE_KEY = 'home.profileCardSnoozed.v1';
const PROFILE_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
/** Set once the person has seen the background-steps battery tip. */
const BG_TIP_KEY = 'home.backgroundStepsTip.v1';
const WATER_TARGET = 8;

type HomeData = {
  signedIn: boolean;
  steps: number;
  goal: number;
  water: number;
  streak: number;
  points: number;
  mood: string;
  activity: string;
  sleep: string;
  lastCheckInDate: string;
  /** Age or gender missing, so the person can't join age-group competitions. */
  needsAgeGender: boolean;
  /** First name, for Elder mode's greeting. */
  name: string;
};

const EMPTY: HomeData = {
  signedIn: false,
  steps: 0,
  goal: 4000,
  water: 0,
  streak: 0,
  points: 0,
  mood: '',
  activity: '',
  sleep: '',
  lastCheckInDate: '',
  needsAgeGender: false,
  name: '',
};

async function fetchHomeData(): Promise<HomeData> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) throw userError;
  if (!user) return EMPTY;

  const todayKey = getLocalDateKey();

  const startDate = new Date(`${todayKey}T00:00:00`);
  startDate.setDate(startDate.getDate() - 30);
  const startDateKey = `${startDate.getFullYear()}-${String(
    startDate.getMonth() + 1,
  ).padStart(2, '0')}-${String(startDate.getDate()).padStart(2, '0')}`;

  const [
    { data: stepRows, error: stepsError },
    { data: profile, error: profileError },
    { data: healthCheckIn, error: healthError },
  ] = await Promise.all([
    supabase
      .from('daily_steps')
      .select('step_date, steps')
      .eq('user_id', user.id)
      .gte('step_date', startDateKey)
      .lte('step_date', todayKey)
      .order('step_date', { ascending: false }),
    supabase
      .from('profiles')
      .select('daily_step_goal, points, age, gender, full_name')
      .eq('id', user.id)
      .maybeSingle(),
    supabase
      .from('daily_health_checkins')
      .select('checkin_date, mood, water, activity, sleep')
      .eq('user_id', user.id)
      .eq('checkin_date', todayKey)
      .maybeSingle(),
  ]);

  if (stepsError) throw stepsError;
  if (profileError) throw profileError;
  if (healthError) throw healthError;

  const savedToday = Math.max(
    0,
    Number((stepRows ?? []).find((row) => row.step_date === todayKey)?.steps ?? 0) || 0,
  );

  // Health Connect (if the person connected it on Walk): keep the higher total.
  const fromHc = await readTodayStepsFromHealthConnect();
  const todaySteps = fromHc !== null && fromHc > savedToday ? fromHc : savedToday;
  if (todaySteps > savedToday) {
    syncDailySteps(todaySteps).catch((e) => console.warn('[HOME] Health Connect step sync failed:', e));
  }

  // Steps walked yesterday after the app was last opened would otherwise be
  // lost to challenges and competitions. The backend keeps the higher total.
  const yesterday = new Date(`${todayKey}T00:00:00`);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(
    yesterday.getDate(),
  ).padStart(2, '0')}`;
  const savedYesterday = Number((stepRows ?? []).find((row) => row.step_date === yesterdayKey)?.steps ?? 0) || 0;
  const yesterdayFromHc = await readYesterdayStepsFromHealthConnect();
  if (yesterdayFromHc !== null && yesterdayFromHc > savedYesterday) {
    syncStepsForDate(yesterdayKey, yesterdayFromHc).catch((e) =>
      console.warn('[HOME] Yesterday step catch-up failed:', e),
    );
  }

  const dailyGoal =
    typeof profile?.daily_step_goal === 'number' && profile.daily_step_goal > 0
      ? profile.daily_step_goal
      : 4000;

  return {
    signedIn: true,
    steps: todaySteps,
    goal: dailyGoal,
    streak: getStreakFromSteps(
      (stepRows ?? []).map((row) => ({ step_date: row.step_date, steps: row.steps })),
      todayKey,
    ),
    water: healthCheckIn ? Math.max(0, Number(healthCheckIn.water) || 0) : 0,
    mood: typeof healthCheckIn?.mood === 'string' ? healthCheckIn.mood : '',
    activity: typeof healthCheckIn?.activity === 'string' ? healthCheckIn.activity : '',
    sleep: typeof healthCheckIn?.sleep === 'string' ? healthCheckIn.sleep : '',
    lastCheckInDate: healthCheckIn?.checkin_date ?? '',
    needsAgeGender: typeof profile?.age !== 'number' || !profile?.gender,
    name: String(profile?.full_name ?? '').trim().split(' ')[0] ?? '',
    points: Math.max(0, Number(profile?.points) || 0),
  };
}

/* Last good numbers, kept on the phone per account ------------------ */

type SavedHome = { data: HomeData; savedAt: string };

const savedKey = (userId: string) => `home.v1.${userId}`;

async function saveHome(data: HomeData) {
  if (!data.signedIn) return;
  try {
    const userId = await localUserId();
    if (!userId) return;
    const saved: SavedHome = { data, savedAt: new Date().toISOString() };
    await AsyncStorage.setItem(savedKey(userId), JSON.stringify(saved));
  } catch {
    // Saving is a convenience; Home works without it.
  }
}

/**
 * The numbers saved by the last good load, for when the app opens without a
 * working connection. Day-specific numbers from an earlier day are cleared so
 * yesterday's steps are never shown as today's.
 */
async function readSavedHome(): Promise<SavedHome | null> {
  try {
    const userId = await localUserId();
    if (!userId) return null;
    const raw = await AsyncStorage.getItem(savedKey(userId));
    if (!raw) return null;
    const saved = JSON.parse(raw) as SavedHome;
    if (!saved?.data?.signedIn || typeof saved.savedAt !== 'string') return null;
    const sameDay = new Date(saved.savedAt).toDateString() === new Date().toDateString();
    if (sameDay) return saved;
    return {
      savedAt: saved.savedAt,
      data: { ...saved.data, steps: 0, water: 0, mood: '', activity: '', sleep: '' },
    };
  } catch {
    return null;
  }
}

/** "9:14 pm", or "4 Dec, 9:14 pm" for an earlier day. */
function savedAtLabel(iso: string, t: Strings): string {
  const d = new Date(iso);
  const time = t.dates.time(d.getHours(), d.getMinutes());
  if (d.toDateString() === new Date().toDateString()) return time;
  return t.dates.shortDayTime(d.getDate(), t.dates.monthsShort[d.getMonth()], time);
}

/**
 * Canonical Health Score — same model as the Health tab.
 * Walking 30 · Hydration 20 · Mood 15 · Activity 15 · Sleep 10 · Streak 5 · Check-in 5
 */
function computeHealthScore(d: HomeData, stepProgress: number, checkedIn: boolean) {
  const hydration = Math.round(Math.min(d.water / WATER_TARGET, 1) * 20);
  const walking = Math.round(stepProgress * 30);
  const mood =
    d.mood === 'great' ? 15 : d.mood === 'good' ? 13 : d.mood === 'okay' ? 9 : d.mood === 'care' ? 6 : 0;
  const activity =
    d.activity === 'walked' ? 15 : d.activity === 'movement' ? 11 : d.activity === 'not-yet' ? 3 : 0;
  const sleep =
    d.sleep === 'good' ? 10 : d.sleep === 'okay' ? 7 : d.sleep === 'not-enough' ? 4 : 0;
  const streak = Math.min(d.streak, 5);
  const checkIn = checkedIn ? 5 : 0;

  return Math.min(100, walking + hydration + mood + activity + sleep + streak + checkIn);
}

const fmt = (n: number) => n.toLocaleString('en-IN');

/* ------------------------------------------------------------------ */
/* Screen                                                             */
/* ------------------------------------------------------------------ */

export default function HomeScreen() {
  const router = useRouter();
  const t = useT();

  const [data, setData] = useState<HomeData>(EMPTY);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  /** When set, the numbers shown are not fresh: the time they were saved. */
  const [staleSince, setStaleSince] = useState<string | null>(null);
  /** Steps done of 4 on the profile card, or null to hide it (finished and claimed, or unknown). */
  const [profileDone, setProfileDone] = useState<number | null>(null);
  const [profileSnoozed, setProfileSnoozed] = useState(true);
  const elderMode = useElderMode();

  useFocusEffect(
    useCallback(() => {
      AsyncStorage.getItem(PROFILE_SNOOZE_KEY)
        .then((v) => setProfileSnoozed(!!v && Date.now() - Number(v) < PROFILE_SNOOZE_MS))
        .catch(() => setProfileSnoozed(false));
      getProfileCompletion()
        .then((c) => setProfileDone(c && !c.claimed ? doneCount(c) : null))
        .catch(() => setProfileDone(null));
    }, []),
  );

  /** 'ask': Health Connect is on but can't read in the background; 'tip': sync is on, show the battery tip once. */
  const [bgCard, setBgCard] = useState<'ask' | 'tip' | null>(null);
  const [bgWorking, setBgWorking] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return;
      (async () => {
        if ((await getHealthConnectStatus()) !== 'connected') return setBgCard(null);
        const on = await ensureBackgroundStepSync();
        const seen = await AsyncStorage.getItem(BG_TIP_KEY).catch(() => null);
        setBgCard(seen ? null : on ? 'tip' : 'ask');
      })().catch(() => setBgCard(null));
    }, []),
  );

  const allowBackgroundSteps = async () => {
    setBgWorking(true);
    try {
      const granted = await requestBackgroundStepReads();
      const on = granted && (await ensureBackgroundStepSync());
      setBgCard(on ? 'tip' : 'ask');
    } finally {
      setBgWorking(false);
    }
  };

  const closeBgTip = () => {
    setBgCard(null);
    AsyncStorage.setItem(BG_TIP_KEY, 'seen').catch(() => undefined);
  };

  const snoozeProfile = () => {
    setProfileSnoozed(true);
    AsyncStorage.setItem(PROFILE_SNOOZE_KEY, String(Date.now())).catch(() => undefined);
  };
  const hasLoaded = useRef(false);
  const lastGoodAt = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await fetchHomeData();
      setData(next);
      // Moves walk nudges forward once a day and quiets them once today's goal is reached.
      void keepWalkNudgesFresh({ steps: next.steps, goal: next.goal > 0 ? next.goal : 4000, streak: next.streak });
      setStatus('ready');
      setStaleSince(null);
      hasLoaded.current = true;
      lastGoodAt.current = new Date().toISOString();
      void saveHome(next);
    } catch (error) {
      console.log('Could not load Chalega home data:', error);
      if (hasLoaded.current) {
        // Keep showing the last good numbers, and say they are not fresh.
        setStaleSince((prev) => prev ?? lastGoodAt.current);
        return;
      }
      // Opened without a working connection: show the numbers saved on
      // this phone by the last good load, if there are any.
      const saved = await readSavedHome();
      if (saved) {
        setData(saved.data);
        setStatus('ready');
        setStaleSince(saved.savedAt);
        hasLoaded.current = true;
        lastGoodAt.current = saved.savedAt;
        return;
      }
      setStatus('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      const interval = setInterval(() => {
        if (AppState.currentState === 'active') load();
      }, REFRESH_INTERVAL_MS);
      // Back from another app: refresh at once instead of waiting for the next tick.
      const sub = AppState.addEventListener('change', (next) => {
        if (next === 'active') load();
      });
      return () => {
        clearInterval(interval);
        sub.remove();
      };
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const goal = data.goal > 0 ? data.goal : 4000;
  const stepProgress = Math.min(data.steps / goal, 1);
  const remaining = Math.max(goal - data.steps, 0);
  const goalReached = data.steps >= goal;
  const checkedInToday = data.lastCheckInDate === getLocalDateKey();
  const healthScore = computeHealthScore(data, stepProgress, checkedInToday);

  if (elderMode && data.signedIn && status !== 'error') {
    return <ElderHome steps={data.steps} goal={goal} name={data.name} />;
  }

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.flex}>
          <AppText variant="overline" tone="primary">
            Chalega Kolkata
          </AppText>
          <AppText variant="title" accessibilityRole="header" style={styles.mt4}>
            {getGreeting(t)}
          </AppText>
        </View>

        <Card
          onPress={() => router.push('/rewards')}
          accessibilityLabel={t.home.pointsLabel(fmt(data.points))}
          padded={false}
          style={styles.pointsChip}
        >
          <Ionicons name="star" size={16} color={colors.points} />
          <AppText variant="bodyStrong" style={styles.tabular}>
            {status === 'ready' ? fmt(data.points) : '—'}
          </AppText>
          <AppText variant="caption" tone="muted">
            {t.home.pts}
          </AppText>
        </Card>
      </View>

      {staleSince && status === 'ready' ? (
        <Card
          variant="muted"
          onPress={onRefresh}
          accessibilityLabel={t.home.staleLabel}
          style={styles.staleNote}
        >
          <View style={styles.rowGap}>
            <Ionicons name="cloud-offline-outline" size={18} color={colors.textMuted} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              {t.home.stale(savedAtLabel(staleSince, t))}
            </AppText>
          </View>
        </Card>
      ) : null}

      {status === 'error' ? (
        <Card>
          <ErrorState
            title={t.home.errorTitle}
            message={t.home.errorBody}
            onRetry={() => {
              setStatus('loading');
              load();
            }}
          />
        </Card>
      ) : (
        <>
          {status === 'ready' && data.signedIn && bgCard ? (
            <Card variant="outline" style={styles.ageGenderCard}>
              <View style={styles.rowGap}>
                <Ionicons name="sync-outline" size={20} color={colors.primary} />
                <AppText variant="bodyStrong" style={styles.flex}>
                  {bgCard === 'ask' ? t.home.bgAskTitle : t.home.bgTipTitle}
                </AppText>
              </View>
              <AppText tone="muted">{bgCard === 'ask' ? t.home.bgAskBody : t.home.bgTipBody}</AppText>
              <View style={styles.rowGap}>
                {bgCard === 'ask' ? (
                  <Button label={t.home.bgAskAction} size="sm" loading={bgWorking} onPress={allowBackgroundSteps} />
                ) : (
                  <Button label={t.home.bgTipAction} size="sm" onPress={() => Linking.openSettings().catch(() => undefined)} />
                )}
                <Button label={bgCard === 'ask' ? t.home.ageGenderSkip : t.home.bgTipDone} size="sm" variant="ghost" onPress={closeBgTip} />
              </View>
            </Card>
          ) : null}
          {status === 'ready' && data.signedIn && profileDone !== null && !profileSnoozed ? (
            <Card variant="outline" style={styles.ageGenderCard}>
              <View style={styles.rowGap}>
                <Ionicons name="person-circle-outline" size={20} color={colors.primary} />
                <AppText variant="bodyStrong" style={styles.flex}>
                  {profileDone === PROFILE_STEPS ? t.home.profileReadyTitle : t.home.profileTitle}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {t.home.profileCount(profileDone)}
                </AppText>
              </View>
              <AppText tone="muted">{profileDone === PROFILE_STEPS ? t.home.profileReadyBody : t.home.profileBody}</AppText>
              <ProgressBar value={profileDone / PROFILE_STEPS} />
              <View style={styles.rowGap}>
                <Button label={profileDone === PROFILE_STEPS ? t.home.profileClaim : t.home.profileAction} size="sm" onPress={() => router.push('/finish-profile')} />
                <Button label={t.home.ageGenderSkip} size="sm" variant="ghost" onPress={snoozeProfile} />
              </View>
            </Card>
          ) : null}

          {/* Today hero */}
          <Card variant="hero" style={styles.hero}>
            <View style={styles.heroTop}>
              <AppText variant="overline" tone="onDarkMuted">
                {t.home.todaysWalk}
              </AppText>
              {status === 'ready' ? (
                <View style={styles.scorePill}>
                  <Ionicons name="heart" size={12} color={palette.tealBright} />
                  <AppText variant="caption" tone="onDark" style={styles.bold}>
                    {t.home.healthScore(healthScore)}
                  </AppText>
                </View>
              ) : null}
            </View>

            {status === 'loading' ? (
              <View style={styles.heroSkeleton}>
                <Skeleton height={40} width="55%" style={styles.darkSkeleton} />
                <Skeleton height={8} style={styles.darkSkeleton} />
              </View>
            ) : (
              <>
                <View style={styles.stepsRow}>
                  <AppText variant="metric" tone="onDark" style={styles.tabular}>
                    {fmt(data.steps)}
                  </AppText>
                  <AppText tone="onDarkMuted" style={styles.stepsGoal}>
                    {t.home.ofGoal(fmt(goal))}
                  </AppText>
                </View>

                <ProgressBar
                  value={stepProgress}
                  color={goalReached ? palette.limeBright : palette.tealBright}
                  track={palette.midnight3}
                  height={10}
                  accessibilityLabel={t.home.goalProgress}
                />

                <AppText tone="onDarkMuted" style={styles.mt12}>
                  {goalReached
                    ? t.home.goalReached
                    : t.home.stepsToGo(fmt(remaining))}
                </AppText>
              </>
            )}

            <Button
              label={goalReached ? t.home.viewWalk : t.home.startWalking}
              icon="walk"
              variant="onDark"
              onPress={() => router.push('/walking')}
              style={styles.mt16}
            />
          </Card>

          {/* Weather, best time to walk, thought for the day */}
          <AajKolkataCard />

          {/* The next Kolkata festival, from two weeks before it */}
          <FestivalCard />

          {/* Today at a glance */}
          <View style={styles.statRow}>
            <Stat
              label={t.home.streak}
              icon="flame"
              tone="streak"
              value={status === 'loading' ? '—' : t.home.days(data.streak)}
              onPress={() => router.push('/missions')}
            />
            <Stat
              label={t.home.checkIn}
              icon={checkedInToday ? 'checkmark-circle' : 'heart-outline'}
              tone={checkedInToday ? 'success' : 'primary'}
              value={status === 'loading' ? '—' : checkedInToday ? t.home.done : t.home.toDo}
              onPress={() => router.push('/daily-health-checkin')}
            />
          </View>

          {/* Hydration */}
          <Card
            onPress={() => router.push('/daily-health-checkin')}
            accessibilityLabel={t.home.waterLabel(data.water, WATER_TARGET)}
            style={styles.mt12}
          >
            <View style={styles.rowBetween}>
              <View style={styles.rowGap}>
                <Ionicons name="water" size={18} color={colors.info} />
                <AppText variant="bodyStrong">{t.home.waterToday}</AppText>
              </View>
              <AppText variant="bodyStrong" style={styles.tabular}>
                {data.water}/{WATER_TARGET}
                <AppText variant="caption" tone="muted">{t.home.glasses}</AppText>
              </AppText>
            </View>
            <View style={styles.mt12}>
              <SegmentedProgress total={WATER_TARGET} filled={data.water} />
            </View>
          </Card>

          {/* Quick actions */}
          <Card padded={false} style={[styles.mt12, styles.tiles]}>
            <Tile label={t.home.tileMissions} icon="flag" tone="primary" onPress={() => router.push('/missions')} />
            <Tile label={t.home.tileRewards} icon="gift" tone="points" onPress={() => router.push('/rewards')} />
            <Tile label={t.home.tileHealth} icon="heart" tone="danger" onPress={() => router.push('/explore')} />
            <Tile label={t.home.tileCompete} icon="trophy" tone="streak" onPress={() => router.push('/competitions?from=home')} />
          </Card>

          {/* Today's mission */}
          <SectionHeader
            title={t.home.todaysMission}
            actionLabel={t.home.allMissions}
            onAction={() => router.push('/missions')}
          />
          <Card onPress={() => router.push('/missions')} accessibilityLabel={t.home.openMissions}>
            <View style={styles.rowBetween}>
              <View style={styles.flex}>
                <AppText variant="subheading">{t.home.walkSteps(fmt(goal))}</AppText>
                <AppText variant="caption" tone="muted" style={styles.mt4}>
                  {t.home.missionBody}
                </AppText>
              </View>
              <StatusPill
                label={goalReached ? t.home.complete : `${Math.round(stepProgress * 100)}%`}
                tone={goalReached ? 'success' : 'primary'}
                icon={goalReached ? 'checkmark' : undefined}
              />
            </View>
            <View style={styles.mt12}>
              <ProgressBar
                value={stepProgress}
                color={goalReached ? colors.success : colors.primary}
                accessibilityLabel={t.home.missionProgress}
              />
            </View>
          </Card>

          {/* Community */}
          <SectionHeader title={t.home.communitySection} />
          <Card padded={false}>
            <ListRow
              icon="leaf"
              tone="success"
              title={t.home.garden}
              subtitle={t.home.gardenSub}
              onPress={() => router.push('/garden')}
            />
            {FEATURES.shopping ? (
              <>
                <ListRow
                  divider
                  icon="basket"
                  tone="primary"
                  title={t.more.market}
                  subtitle={t.more.marketSub}
                  onPress={() => router.push('/community-market')}
                />
                <ListRow
                  divider
                  icon="restaurant"
                  tone="points"
                  title={t.more.kitchens}
                  subtitle={t.more.kitchensSub}
                  onPress={() => router.push('/home-kitchens')}
                />
              </>
            ) : null}
            {FEATURES.wardSkills ? (
              <ListRow
                divider
                icon="construct"
                tone="points"
                title={t.more.skills}
                subtitle={t.home.skillsSub}
                onPress={() => router.push('/skills')}
              />
            ) : null}
            {FEATURES.payItForward && FEATURES.shopping ? (
              <ListRow
                divider
                icon="heart-circle"
                tone="success"
                title={t.more.pif}
                subtitle={t.home.pifSub}
                onPress={() => router.push('/pay-it-forward')}
              />
            ) : null}
            {FEATURES.bazaarPrices ? (
              <ListRow
                divider
                icon="pricetags"
                tone="info"
                title={t.more.bazaar}
                subtitle={t.home.bazaarSub}
                onPress={() => router.push('/bazaar-prices')}
              />
            ) : null}
            <ListRow
              divider
              icon="location"
              tone="info"
              title={t.more.ward}
              subtitle={t.more.wardSub}
              onPress={() => router.push('/kmc-ward')}
            />
          </Card>

          {FEATURES.shopping ? (
            <>
            {/* Shop */}
            <SectionHeader title={t.home.shopSection} />
            <Card padded={false}>
              <ListRow
                icon="bag-handle"
                tone="primary"
                title={t.more.healthShop}
                subtitle={t.more.healthShopSub}
                onPress={() => router.push('/shop')}
              />
              <ListRow
                divider
                icon="receipt"
                tone="neutral"
                title={t.more.orders}
                subtitle={t.more.ordersSub}
                onPress={() => router.push('/customer-orders')}
              />
            </Card>
            </>
          ) : null}

          <AppText variant="caption" tone="subtle" align="center" style={styles.footer}>
            {t.home.footer}
          </AppText>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  staleNote: { marginBottom: space.md },
  ageGenderCard: { marginBottom: space.md, gap: space.sm },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  mt4: { marginTop: space.xs },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginBottom: space.xl,
  },
  pointsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
  },
  hero: { padding: space.xl, borderRadius: radius.xl },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scorePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: palette.midnight2,
  },
  heroSkeleton: { gap: space.md, marginTop: space.md },
  darkSkeleton: { backgroundColor: palette.midnight3 },
  stepsRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: space.sm,
    marginTop: space.sm,
    marginBottom: space.md,
  },
  stepsGoal: { fontWeight: '600' },
  statRow: { flexDirection: 'row', gap: space.md, marginTop: space.md },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  tiles: { flexDirection: 'row', padding: space.xs },
  footer: { marginTop: space.xxxl },
});
