import React, { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from '@/lib/supabase';
import { localUserId } from '@/lib/localUser';
import { readTodayStepsFromHealthConnect } from '@/lib/healthConnect';
import { syncDailySteps } from '@/services/dailyStepsService';
import { AajKolkataCard } from '@/components/home/AajKolkataCard';
import { FEATURES } from '@/lib/features';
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

const getStreakFromSteps = (
  rows: Array<{ step_date: string; steps: number | null }>,
  today: string,
) => {
  const stepsByDate = new Map<string, number>();

  for (const row of rows) {
    stepsByDate.set(row.step_date, Math.max(0, Number(row.steps) || 0));
  }

  let streak = 0;
  const cursor = new Date(`${today}T00:00:00`);

  while (true) {
    const year = cursor.getFullYear();
    const month = String(cursor.getMonth() + 1).padStart(2, '0');
    const day = String(cursor.getDate()).padStart(2, '0');
    const dateKey = `${year}-${month}-${day}`;

    if ((stepsByDate.get(dateKey) ?? 0) <= 0) {
      break;
    }

    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
};

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 5) return 'Good evening';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

/** Refresh while Home is visible so steps synced from Walk show up. */
const REFRESH_INTERVAL_MS = 15000;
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
      .select('daily_step_goal, points')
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
function savedAtLabel(iso: string): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === new Date().toDateString()) return time;
  return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${time}`;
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

  const [data, setData] = useState<HomeData>(EMPTY);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  /** When set, the numbers shown are not fresh: the time they were saved. */
  const [staleSince, setStaleSince] = useState<string | null>(null);
  const hasLoaded = useRef(false);
  const lastGoodAt = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await fetchHomeData();
      setData(next);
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
      const interval = setInterval(load, REFRESH_INTERVAL_MS);
      return () => clearInterval(interval);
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

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.flex}>
          <AppText variant="overline" tone="primary">
            Chalega Kolkata
          </AppText>
          <AppText variant="title" accessibilityRole="header" style={styles.mt4}>
            {getGreeting()}
          </AppText>
        </View>

        <Card
          onPress={() => router.push('/rewards')}
          accessibilityLabel={`${fmt(data.points)} Chalega Points. Open rewards`}
          padded={false}
          style={styles.pointsChip}
        >
          <Ionicons name="star" size={16} color={colors.points} />
          <AppText variant="bodyStrong" style={styles.tabular}>
            {status === 'ready' ? fmt(data.points) : '—'}
          </AppText>
          <AppText variant="caption" tone="muted">
            pts
          </AppText>
        </Card>
      </View>

      {staleSince && status === 'ready' ? (
        <Card
          variant="muted"
          onPress={onRefresh}
          accessibilityLabel="Can't refresh right now. Tap to try again"
          style={styles.staleNote}
        >
          <View style={styles.rowGap}>
            <Ionicons name="cloud-offline-outline" size={18} color={colors.textMuted} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              Can’t refresh right now. Showing your numbers from {savedAtLabel(staleSince)}. Tap to try again.
            </AppText>
          </View>
        </Card>
      ) : null}

      {status === 'error' ? (
        <Card>
          <ErrorState
            title="We couldn't load today's progress"
            message="Check your internet connection, then pull down or tap retry."
            onRetry={() => {
              setStatus('loading');
              load();
            }}
          />
        </Card>
      ) : (
        <>
          {/* Today hero */}
          <Card variant="hero" style={styles.hero}>
            <View style={styles.heroTop}>
              <AppText variant="overline" tone="onDarkMuted">
                Today’s walk
              </AppText>
              {status === 'ready' ? (
                <View style={styles.scorePill}>
                  <Ionicons name="heart" size={12} color={palette.tealBright} />
                  <AppText variant="caption" tone="onDark" style={styles.bold}>
                    Health score {healthScore}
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
                    / {fmt(goal)} steps
                  </AppText>
                </View>

                <ProgressBar
                  value={stepProgress}
                  color={goalReached ? palette.limeBright : palette.tealBright}
                  track={palette.midnight3}
                  height={10}
                  accessibilityLabel="Daily step goal progress"
                />

                <AppText tone="onDarkMuted" style={styles.mt12}>
                  {goalReached
                    ? 'Daily goal reached. Well walked!'
                    : `${fmt(remaining)} steps to go today.`}
                </AppText>
              </>
            )}

            <Button
              label={goalReached ? 'View walk' : 'Start walking'}
              icon="walk"
              variant="onDark"
              onPress={() => router.push('/walking')}
              style={styles.mt16}
            />
          </Card>

          {/* Weather, best time to walk, thought for the day */}
          <AajKolkataCard />

          {/* Today at a glance */}
          <View style={styles.statRow}>
            <Stat
              label="Streak"
              icon="flame"
              tone="streak"
              value={status === 'loading' ? '—' : `${data.streak} ${data.streak === 1 ? 'day' : 'days'}`}
              onPress={() => router.push('/missions')}
            />
            <Stat
              label="Check-in"
              icon={checkedInToday ? 'checkmark-circle' : 'heart-outline'}
              tone={checkedInToday ? 'success' : 'primary'}
              value={status === 'loading' ? '—' : checkedInToday ? 'Done' : 'To do'}
              onPress={() => router.push('/daily-health-checkin')}
            />
          </View>

          {/* Hydration */}
          <Card
            onPress={() => router.push('/daily-health-checkin')}
            accessibilityLabel={`Water: ${data.water} of ${WATER_TARGET} glasses. Update in health check-in`}
            style={styles.mt12}
          >
            <View style={styles.rowBetween}>
              <View style={styles.rowGap}>
                <Ionicons name="water" size={18} color={colors.info} />
                <AppText variant="bodyStrong">Water today</AppText>
              </View>
              <AppText variant="bodyStrong" style={styles.tabular}>
                {data.water}/{WATER_TARGET}
                <AppText variant="caption" tone="muted"> glasses</AppText>
              </AppText>
            </View>
            <View style={styles.mt12}>
              <SegmentedProgress total={WATER_TARGET} filled={data.water} />
            </View>
          </Card>

          {/* Quick actions */}
          <Card padded={false} style={[styles.mt12, styles.tiles]}>
            <Tile label="Missions" icon="flag" tone="primary" onPress={() => router.push('/missions')} />
            <Tile label="Rewards" icon="gift" tone="points" onPress={() => router.push('/rewards')} />
            <Tile label="Health" icon="heart" tone="danger" onPress={() => router.push('/explore')} />
            <Tile label="Compete" icon="trophy" tone="streak" onPress={() => router.push('/competitions?from=home')} />
          </Card>

          {/* Today's mission */}
          <SectionHeader
            title="Today’s mission"
            actionLabel="All missions"
            onAction={() => router.push('/missions')}
          />
          <Card onPress={() => router.push('/missions')} accessibilityLabel="Open daily missions">
            <View style={styles.rowBetween}>
              <View style={styles.flex}>
                <AppText variant="subheading">Walk {fmt(goal)} steps</AppText>
                <AppText variant="caption" tone="muted" style={styles.mt4}>
                  Complete your daily goal to earn Chalega Points.
                </AppText>
              </View>
              <StatusPill
                label={goalReached ? 'Complete' : `${Math.round(stepProgress * 100)}%`}
                tone={goalReached ? 'success' : 'primary'}
                icon={goalReached ? 'checkmark' : undefined}
              />
            </View>
            <View style={styles.mt12}>
              <ProgressBar
                value={stepProgress}
                color={goalReached ? colors.success : colors.primary}
                accessibilityLabel="Walking mission progress"
              />
            </View>
          </Card>

          {/* Community */}
          <SectionHeader title="In your community" />
          <Card padded={false}>
            <ListRow
              icon="leaf"
              tone="success"
              title="GardenVerse"
              subtitle="Learn to grow and care for plants at home"
              onPress={() => router.push('/garden')}
            />
            <ListRow
              divider
              icon="basket"
              tone="primary"
              title="Community Market"
              subtitle="Produce grown by Kolkata residents"
              onPress={() => router.push('/community-market')}
            />
            <ListRow
              divider
              icon="restaurant"
              tone="points"
              title="Home Kitchens"
              subtitle="Home-cooked food from your neighbourhood"
              onPress={() => router.push('/home-kitchens')}
            />
            {FEATURES.wardSkills ? (
              <ListRow
                divider
                icon="construct"
                tone="points"
                title="Ward Skills"
                subtitle="Book cooks, painters, AC repair and more nearby"
                onPress={() => router.push('/skills')}
              />
            ) : null}
            {FEATURES.payItForward ? (
              <ListRow
                divider
                icon="heart-circle"
                tone="success"
                title="Pay It Forward"
                subtitle="Baskets for neighbours in need, and where every rupee went"
                onPress={() => router.push('/pay-it-forward')}
              />
            ) : null}
            {FEATURES.bazaarPrices ? (
              <ListRow
                divider
                icon="pricetags"
                tone="info"
                title="Bazaar prices"
                subtitle="What fish and vegetables cost today"
                onPress={() => router.push('/bazaar-prices')}
              />
            ) : null}
            <ListRow
              divider
              icon="location"
              tone="info"
              title="My KMC Ward"
              subtitle="Your ward and local activity"
              onPress={() => router.push('/kmc-ward')}
            />
          </Card>

          {/* Shop */}
          <SectionHeader title="Shop" />
          <Card padded={false}>
            <ListRow
              icon="bag-handle"
              tone="primary"
              title="Health Shop"
              subtitle="Everyday products for an active lifestyle"
              onPress={() => router.push('/shop')}
            />
            <ListRow
              divider
              icon="receipt"
              tone="neutral"
              title="My orders"
              subtitle="Track and review your orders"
              onPress={() => router.push('/customer-orders')}
            />
          </Card>

          <AppText variant="caption" tone="subtle" align="center" style={styles.footer}>
            Move people · Healthy communities · A brighter tomorrow
          </AppText>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  staleNote: { marginBottom: space.md },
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
