import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pedometer } from 'expo-sensors';
import { Alert, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { supabase } from '../lib/supabase';
import { completeStreakDay } from '../lib/streak';
import { syncDailySteps } from '../services/dailyStepsService';
import { qualifyMyReferral } from '@/services/referralService';
import { getLevel } from '@/lib/levels';
import {
  connectHealthConnect,
  disconnectHealthConnect,
  getHealthConnectStatus,
  readTodayStepsFromHealthConnect,
  type HealthConnectStatus,
} from '@/lib/healthConnect';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  IconBadge,
  PageTitle,
  ProgressBar,
  Screen,
  SectionHeader,
  Stat,
  StatusPill,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

/* ------------------------------------------------------------------ */
/* Constants                                                          */
/* ------------------------------------------------------------------ */

const DAILY_GOAL = 4000;
const WALK_MISSION_POINTS = 40;
const WALK_MISSION_GOAL = 4000;
const GOAL_OPTIONS = [4000, 6000, 8000, 10000];
const WALKING_DATA_KEY = 'chalega_walking_data';
/** How often the points balance refreshes while this screen is focused. */
const POINTS_REFRESH_MS = 15000;

type DayData = {
  key: string;
  label: string;
  steps: number;
  isToday: boolean;
};

const fmt = (n: number) => n.toLocaleString('en-IN');

const toDateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;

const getTodayKey = () => toDateKey(new Date());

/** The last seven days (oldest first), labelled with weekday initials. */
const buildWeek = (stepsByDate: Map<string, number>): DayData[] => {
  const labels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const today = new Date();
  const days: DayData[] = [];

  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(today);
    d.setDate(today.getDate() - offset);
    const key = toDateKey(d);
    days.push({
      key,
      label: labels[d.getDay()],
      steps: stepsByDate.get(key) ?? 0,
      isToday: offset === 0,
    });
  }

  return days;
};

/** Consecutive days with steps, ending today — same rule as Home. */
const streakFromSteps = (stepsByDate: Map<string, number>) => {
  let streak = 0;
  const cursor = new Date();

  while ((stepsByDate.get(toDateKey(cursor)) ?? 0) > 0) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
};

/* ------------------------------------------------------------------ */
/* Screen                                                             */
/* ------------------------------------------------------------------ */

export default function WalkingScreen() {
  const router = useRouter();

  const [steps, setSteps] = useState(0);
  const [goal, setGoal] = useState(DAILY_GOAL);
  /** Local streak used by the streak engine (lib/streak). */
  const [streak, setStreak] = useState(0);
  const [points, setPoints] = useState<number | null>(null);
  const [tracking, setTracking] = useState(false);
  const [walkMissionComplete, setWalkMissionComplete] = useState(false);

  const [history, setHistory] = useState<Map<string, number> | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const [goalPickerOpen, setGoalPickerOpen] = useState(false);
  const [savingGoal, setSavingGoal] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [pedometerAvailable, setPedometerAvailable] = useState<boolean | null>(null);
  const [pedometerPermission, setPedometerPermission] = useState(false);
  const [sensorBaseSteps, setSensorBaseSteps] = useState<number | null>(null);
  const referralQualificationAttempted = useRef(false);
  const [hcStatus, setHcStatus] = useState<HealthConnectStatus>('unavailable');
  const [hcBusy, setHcBusy] = useState(false);
  const stepsRef = useRef(0);
  stepsRef.current = steps;

  const progress = Math.min(steps / goal, 1);
  const remainingSteps = Math.max(goal - steps, 0);
  const missionRemaining = Math.max(WALK_MISSION_GOAL - steps, 0);
  const todayComplete = steps >= goal;

  // Rough public estimates; labelled as such in the UI.
  const distanceKm = (steps * 0.00072).toFixed(2);
  const calories = Math.round(steps * 0.04);
  const activeMinutes = Math.round(steps / 100);

  const levelInfo = useMemo(() => getLevel(points), [points]);

  const week = useMemo(() => {
    const map = new Map(history ?? []);
    // Show live steps for today even before the next server sync lands.
    map.set(getTodayKey(), Math.max(map.get(getTodayKey()) ?? 0, steps));
    return buildWeek(map);
  }, [history, steps]);

  const displayStreak = useMemo(() => {
    const map = new Map(history ?? []);
    map.set(getTodayKey(), Math.max(map.get(getTodayKey()) ?? 0, steps));
    return streakFromSteps(map);
  }, [history, steps]);

  const weekTotal = week.reduce((sum, d) => sum + d.steps, 0);
  const daysOnGoal = week.filter((d) => d.steps >= goal).length;
  const weekMax = Math.max(goal, ...week.map((d) => d.steps));

  /* ---------------------------------------------------------------- */
  /* LOAD WALKING DATA                                                */
  /*                                                                  */
  /* The local cache holds today's steps/goal/streak only. Points     */
  /* always come from the server profile and are never written here.  */
  /* ---------------------------------------------------------------- */

  const loadWalkingData = async () => {
    const todayKey = getTodayKey();
    let localSteps = 0;
    let localGoal: number | null = null;
    let localStreak = 0;

    try {
      const saved = await AsyncStorage.getItem(WALKING_DATA_KEY);

      if (saved) {
        const data = JSON.parse(saved);
        const savedDate = typeof data.date === 'string' ? data.date : null;
        const isNewDay = savedDate !== null && savedDate !== todayKey;

        if (!isNewDay && typeof data.steps === 'number') localSteps = data.steps;
        if (typeof data.goal === 'number' && data.goal > 0) localGoal = data.goal;
        if (typeof data.streak === 'number') localStreak = data.streak;
      }
    } catch (error) {
      console.log('Could not read walking cache:', error);
    }

    let serverToday = 0;
    let profileGoal: number | null = null;

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      // A failed lookup (e.g. offline) is an error, not "signed out".
      if (userError && userError.name !== 'AuthSessionMissingError') throw userError;

      if (user) {
        const start = new Date();
        start.setDate(start.getDate() - 30);

        const [stepsResult, profileResult] = await Promise.all([
          supabase
            .from('daily_steps')
            .select('step_date, steps')
            .eq('user_id', user.id)
            .gte('step_date', toDateKey(start))
            .lte('step_date', todayKey),
          supabase
            .from('profiles')
            .select('points, daily_step_goal')
            .eq('id', user.id)
            .maybeSingle(),
        ]);

        if (stepsResult.error) throw stepsResult.error;

        const map = new Map<string, number>();
        for (const row of stepsResult.data ?? []) {
          map.set(row.step_date, Math.max(0, Number(row.steps) || 0));
        }
        serverToday = map.get(todayKey) ?? 0;
        setHistory(map);
        setHistoryError(false);

        if (!profileResult.error) {
          setPoints(Math.max(0, Number(profileResult.data?.points ?? 0)));
          const g = profileResult.data?.daily_step_goal;
          if (typeof g === 'number' && g > 0) profileGoal = g;
        }
      } else {
        setHistory(new Map());
      }
    } catch (error) {
      console.log('Could not load walking history:', error);
      setHistoryError(true);
    }

    // Never show fewer steps than the server already recorded today.
    const nextSteps = Math.max(localSteps, serverToday);
    const nextGoal = profileGoal ?? localGoal ?? DAILY_GOAL;

    // walkMissionComplete deliberately starts false on each load: the
    // auto-complete effect re-runs the idempotent reward RPCs, which also
    // retries the streak reward if it failed last time.
    setSteps(nextSteps);
    setGoal(nextGoal);
    setStreak(localStreak);

    await saveWalkingData(nextSteps, nextGoal, localStreak);
    await pullHealthConnectSteps(nextSteps, nextGoal, localStreak);
  };

  useEffect(() => {
    loadWalkingData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------------------------------------------------------- */
  /* HEALTH CONNECT — today's total from other apps; keep the higher. */
  /* ---------------------------------------------------------------- */

  const pullHealthConnectSteps = async (current = stepsRef.current, nextGoal = goal, nextStreak = streak) => {
    setHcStatus(await getHealthConnectStatus());
    const fromHc = await readTodayStepsFromHealthConnect();
    if (fromHc === null || fromHc <= current) return;
    // While live tracking runs, new phone steps are added on top of this.
    if (tracking) setSensorBaseSteps((base) => Math.max(base ?? 0, fromHc));
    setSteps((prev) => Math.max(prev, fromHc));
    await saveWalkingData(fromHc, nextGoal, nextStreak);
    try {
      await syncDailySteps(fromHc);
    } catch (e) {
      console.warn('[WALK] Health Connect step sync failed:', e);
    }
  };

  useFocusEffect(
    useCallback(() => {
      void pullHealthConnectSteps();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const connectHc = async () => {
    setHcBusy(true);
    try {
      const status = await connectHealthConnect();
      setHcStatus(status);
      if (status === 'connected') {
        await pullHealthConnectSteps();
      } else if (status === 'not_connected') {
        Alert.alert('Not connected', 'Chalega needs permission to read your steps in Health Connect.');
      }
    } catch (e) {
      console.log('Health Connect connect failed:', e);
      Alert.alert('Health Connect', 'Could not connect right now. Please try again.');
    } finally {
      setHcBusy(false);
    }
  };

  const disconnectHc = async () => {
    await disconnectHealthConnect();
    setHcStatus('not_connected');
  };

  /* Keep the server points balance fresh while this screen is focused. */
  useFocusEffect(
    useCallback(() => {
      const refreshPoints = async () => {
        try {
          const { data, error } = await supabase.from('profiles').select('points').single();
          if (!error) setPoints(Math.max(0, Number(data?.points ?? 0)));
        } catch (error) {
          console.log('Could not refresh Chalega points:', error);
        }
      };

      refreshPoints();
      const interval = setInterval(refreshPoints, POINTS_REFRESH_MS);
      return () => clearInterval(interval);
    }, []),
  );

  /* Automatic walking mission completion when the goal is reached. */
  useEffect(() => {
    if (steps >= WALK_MISSION_GOAL && !walkMissionComplete) {
      completeWalkMissionIfNeeded();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, goal, walkMissionComplete]);

  /* ---------------------------------------------------------------- */
  /* SAVE WALKING DATA — local cache only, never the points wallet.   */
  /* ---------------------------------------------------------------- */

  const saveWalkingData = async (nextSteps: number, nextGoal = goal, nextStreak = streak) => {
    try {
      await AsyncStorage.setItem(
        WALKING_DATA_KEY,
        JSON.stringify({
          steps: nextSteps,
          goal: nextGoal,
          streak: nextStreak,
          week: [],
          date: getTodayKey(),
        }),
      );
    } catch (error) {
      console.log('Could not save walking data:', error);
    }
  };

  /* ---------------------------------------------------------------- */
  /* WALKING MISSION (server-authoritative reward RPCs, unchanged)     */
  /* ---------------------------------------------------------------- */

  const completeWalkMissionIfNeeded = async (): Promise<boolean> => {
    try {
      if (steps < WALK_MISSION_GOAL) {
        return false;
      }

      const todayKey = getTodayKey();

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        throw new Error('No authenticated user');
      }

      await syncDailySteps(steps);

      if (steps >= 1000) {
        try {
          await qualifyMyReferral();
        } catch (referralError) {
          console.warn('[REFERRAL] Qualification check failed:', referralError);
        }
      }

      const { error: missionSaveError } = await supabase.from('user_missions').upsert(
        {
          user_id: user.id,
          mission_id: 4,
          mission_date: todayKey,
          progress: 1,
          completed: true,
          completed_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,mission_id,mission_date' },
      );

      if (missionSaveError) {
        throw missionSaveError;
      }

      const { data: missionRewardResult, error: missionRewardError } = await supabase.rpc(
        'award_daily_mission_reward',
        { p_mission_id: 4, p_mission_date: todayKey },
      );

      if (missionRewardError) {
        throw missionRewardError;
      }

      const missionResult = {
        awarded: missionRewardResult?.already_awarded !== true,
        balance: Number(missionRewardResult?.balance ?? 0),
      };

      setPoints(missionResult.balance);
      setWalkMissionComplete(true);

      await AsyncStorage.setItem(`chalega_walk_mission_${todayKey}`, 'true');

      const nextStreak = await completeStreakDay(todayKey, streak);
      setStreak(nextStreak);

      const {
        data: { user: streakUser },
      } = await supabase.auth.getUser();
      if (!streakUser) throw new Error('No authenticated streakUser');
      const { error: streakMissionSaveError } = await supabase.from('user_missions').upsert(
        {
          user_id: streakUser.id,
          mission_id: 7,
          mission_date: todayKey,
          progress: 1,
          completed: true,
          completed_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,mission_id,mission_date' },
      );
      if (streakMissionSaveError) throw streakMissionSaveError;
      const { data: streakRewardResult, error: streakRewardError } = await supabase.rpc(
        'award_daily_mission_reward',
        { p_mission_id: 7, p_mission_date: todayKey },
      );
      if (streakRewardError) throw streakRewardError;
      setPoints(Number(streakRewardResult?.balance ?? 0));

      await saveWalkingData(steps, goal, nextStreak);

      // Only announce when the mission reward was newly awarded by the server.
      if (missionResult.awarded) {
        setNotice(
          `Walking mission complete. The server added +${WALK_MISSION_POINTS} mission points and today’s streak reward to your balance.`,
        );
      }
      return true;
    } catch (error) {
      console.log('Could not complete walking mission:', error);
      return false;
    }
  };

  /* ---------------------------------------------------------------- */
  /* DEV-ONLY STEP SIMULATOR (local web dev builds only)              */
  /* ---------------------------------------------------------------- */

  const isDevRuntime = typeof __DEV__ !== 'undefined' ? __DEV__ : false;
  const WEB_TEST_CONTROLS = isDevRuntime && Platform.OS === 'web';

  const addSteps = (amount: number) => {
    const nextSteps = Math.min(steps + amount, 200000);
    setSteps(nextSteps);
    saveWalkingData(nextSteps, goal, streak);
  };

  /* ---------------------------------------------------------------- */
  /* START / STOP PHONE TRACKING                                      */
  /* ---------------------------------------------------------------- */

  const startTracking = async () => {
    if (tracking) {
      setTracking(false);
      setSensorBaseSteps(null);
      return;
    }

    try {
      const available = await Pedometer.isAvailableAsync();
      setPedometerAvailable(available);

      if (!available) {
        Alert.alert(
          'Step tracking unavailable',
          'Your phone does not currently provide step data to Chalega.',
        );
        return;
      }

      const permission = await Pedometer.requestPermissionsAsync();

      if (!permission.granted) {
        setPedometerPermission(false);
        Alert.alert(
          'Permission needed',
          'Please allow physical activity access so Chalega can count your steps.',
        );
        return;
      }

      setPedometerPermission(true);

      // Android's live listener reports steps since subscription began,
      // so keep the steps already counted today as the base.
      const baseSteps = steps;
      setSensorBaseSteps(baseSteps);
      setTracking(true);

      await saveWalkingData(baseSteps, goal, streak);
    } catch (error) {
      console.log('Pedometer error:', error);
      Alert.alert(
        'Step tracking error',
        'Chalega could not access your step data right now. Please try again.',
      );
    }
  };

  /* ---------------------------------------------------------------- */
  /* CHANGE GOAL — saved to the profile so Home and Health agree.     */
  /* ---------------------------------------------------------------- */

  const changeGoal = async (nextGoal: number) => {
    if (nextGoal === goal) {
      setGoalPickerOpen(false);
      return;
    }

    const previous = goal;
    setGoal(nextGoal);
    setSavingGoal(true);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { error } = await supabase
          .from('profiles')
          .update({ daily_step_goal: nextGoal })
          .eq('id', user.id);
        if (error) throw error;
      }

      await saveWalkingData(steps, nextGoal, streak);
      setGoalPickerOpen(false);
    } catch (error) {
      console.log('Could not save step goal:', error);
      setGoal(previous);
      Alert.alert('Goal not saved', 'Please check your connection and try again.');
    } finally {
      setSavingGoal(false);
    }
  };

  /* ---------------------------------------------------------------- */
  /* CLAIM BUTTON                                                     */
  /* ---------------------------------------------------------------- */

  const completeMission = async () => {
    if (steps < WALK_MISSION_GOAL || walkMissionComplete) return;
    setClaiming(true);
    const ok = await completeWalkMissionIfNeeded();
    setClaiming(false);
    if (!ok) {
      Alert.alert(
        'Reward not claimed yet',
        'Please make sure you are signed in and connected, then try again.',
      );
    }
  };

  /* ---------------------------------------------------------------- */
  /* LIVE PEDOMETER                                                   */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    if (!tracking) {
      return;
    }

    let subscription: { remove: () => void } | null = null;
    let cancelled = false;

    const startLiveTracking = async () => {
      try {
        const available = await Pedometer.isAvailableAsync();

        if (!available || cancelled) {
          return;
        }

        subscription = Pedometer.watchStepCount((result) => {
          if (cancelled) {
            return;
          }

          const nextSteps = Math.max(steps, result.steps + (sensorBaseSteps ?? 0));

          setSteps(nextSteps);

          // Local cache only — never the points wallet.
          saveWalkingData(nextSteps, goal, streak);

          void syncDailySteps(nextSteps)
            .then(() => {
              if (nextSteps >= 1000 && !referralQualificationAttempted.current) {
                referralQualificationAttempted.current = true;

                return qualifyMyReferral().catch((referralError) => {
                  console.warn('[REFERRAL] Qualification check failed:', referralError);
                });
              }

              return undefined;
            })
            .catch((syncError) => {
              console.warn('[WALK] Daily step sync failed:', syncError);
            });
        });
      } catch (error) {
        console.log('Could not start live pedometer:', error);
      }
    };

    startLiveTracking();

    return () => {
      cancelled = true;
      subscription?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracking, sensorBaseSteps]);

  /* ---------------------------------------------------------------- */
  /* UI                                                               */
  /* ---------------------------------------------------------------- */

  const sensorLine =
    pedometerAvailable === false
      ? 'Step sensor isn’t available on this device'
      : tracking && pedometerPermission
        ? 'Counting your steps live'
        : 'Tap start to count steps with your phone';

  return (
    <Screen>
      <PageTitle
        eyebrow="Chalega Kolkata"
        title="Walk"
        right={
          <Card
            onPress={() => router.push('/points-activity')}
            accessibilityLabel={`${points === null ? 'Loading' : fmt(points)} Chalega Points. Open points activity`}
            padded={false}
            style={styles.pointsChip}
          >
            <Ionicons name="star" size={16} color={colors.points} />
            <AppText variant="bodyStrong" style={styles.tabular}>
              {points === null ? '—' : fmt(points)}
            </AppText>
            <AppText variant="caption" tone="muted">
              pts
            </AppText>
          </Card>
        }
      />

      {/* Today hero */}
      <Card variant="hero" style={styles.hero}>
        <View style={styles.rowBetween}>
          <AppText variant="overline" tone="onDarkMuted">
            Today
          </AppText>
          <View style={styles.livePill}>
            <View
              style={[
                styles.liveDot,
                { backgroundColor: tracking ? palette.limeBright : palette.onDark2 },
              ]}
            />
            <AppText variant="caption" tone="onDark" style={styles.bold}>
              {tracking ? 'Tracking' : 'Paused'}
            </AppText>
          </View>
        </View>

        <View style={styles.stepsRow}>
          <AppText variant="metric" tone="onDark" style={styles.tabular}>
            {fmt(steps)}
          </AppText>
          <AppText tone="onDarkMuted" style={styles.semibold}>
            / {fmt(goal)} steps
          </AppText>
        </View>

        <ProgressBar
          value={progress}
          color={todayComplete ? palette.limeBright : palette.tealBright}
          track={palette.midnight3}
          height={10}
          accessibilityLabel="Daily step goal progress"
        />

        <View style={[styles.rowBetween, styles.mt12]}>
          <AppText tone="onDarkMuted">
            {todayComplete ? 'Daily goal reached. Well walked!' : `${fmt(remainingSteps)} steps to go`}
          </AppText>
          <AppText variant="caption" tone="onDarkAccent" style={styles.bold}>
            {Math.round(progress * 100)}%
          </AppText>
        </View>

        <Button
          label={tracking ? 'Pause tracking' : 'Start walking'}
          icon={tracking ? 'pause' : 'play'}
          variant="onDark"
          fullWidth
          onPress={startTracking}
          style={styles.mt16}
          accessibilityHint="Uses your phone's step sensor"
        />

        <AppText variant="caption" tone="onDarkMuted" align="center" style={styles.mt8}>
          {sensorLine}
        </AppText>
      </Card>

      {hcStatus === 'not_connected' || hcStatus === 'needs_update' ? (
        <Card style={styles.mt12}>
          <View style={styles.rowGap}>
            <IconBadge name="fitness" tone="success" />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">Count steps from Health Connect</AppText>
              <AppText variant="caption" tone="muted">
                {hcStatus === 'needs_update'
                  ? 'Install or update Health Connect to use steps from Google Fit, Samsung Health or your watch.'
                  : 'Use steps from Google Fit, Samsung Health or your watch, even when Chalega is closed. Chalega only reads steps.'}
              </AppText>
            </View>
          </View>
          <Button
            label={hcStatus === 'needs_update' ? 'Get Health Connect' : 'Connect'}
            variant="secondary"
            fullWidth
            loading={hcBusy}
            onPress={
              hcStatus === 'needs_update'
                ? () => Linking.openURL('https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata')
                : connectHc
            }
            style={styles.mt12}
          />
        </Card>
      ) : hcStatus === 'connected' ? (
        <View style={[styles.rowGap, styles.mt12]}>
          <Ionicons name="checkmark-circle" size={18} color={colors.success} />
          <AppText variant="caption" tone="muted" style={styles.flex}>
            Also using today’s steps from Health Connect
          </AppText>
          <Pressable onPress={disconnectHc} accessibilityRole="button" hitSlop={12}>
            <AppText variant="caption" tone="primary" style={styles.bold}>
              Turn off
            </AppText>
          </Pressable>
        </View>
      ) : null}

      {notice ? (
        <Card style={[styles.mt12, styles.notice]}>
          <View style={styles.rowGap}>
            <Ionicons name="checkmark-circle" size={22} color={colors.success} />
            <AppText style={styles.flex}>{notice}</AppText>
            <Pressable
              onPress={() => setNotice(null)}
              accessibilityRole="button"
              accessibilityLabel="Dismiss"
              hitSlop={12}
            >
              <Ionicons name="close" size={20} color={colors.textMuted} />
            </Pressable>
          </View>
        </Card>
      ) : null}

      {WEB_TEST_CONTROLS ? (
        <Card variant="outline" style={styles.mt12}>
          <AppText variant="overline" tone="muted">
            Dev only · simulate steps
          </AppText>
          <View style={[styles.rowGap, styles.mt8]}>
            {[1000, 4000, 8000].map((n) => (
              <Button
                key={n}
                label={`+${fmt(n)}`}
                size="sm"
                variant="secondary"
                onPress={() => addSteps(n)}
              />
            ))}
          </View>
        </Card>
      ) : null}

      {/* Estimates */}
      <View style={styles.statRow}>
        <Stat label="Distance" icon="navigate" tone="info" value={distanceKm} hint="km" />
        <Stat label="Active" icon="time" tone="success" value={fmt(activeMinutes)} hint="minutes" />
        <Stat label="Energy" icon="flame" tone="points" value={fmt(calories)} hint="kcal" />
      </View>
      <AppText variant="caption" tone="subtle" style={styles.mt8}>
        Distance, time and energy are rough estimates from your step count, not
        medical measurements.
      </AppText>

      {/* Mission */}
      <SectionHeader
        title="Walking mission"
        actionLabel="All missions"
        onAction={() => router.push('/missions')}
      />
      <Card>
        <View style={styles.rowGap}>
          <IconBadge
            name={walkMissionComplete ? 'checkmark' : 'walk'}
            tone={walkMissionComplete ? 'success' : 'primary'}
          />
          <View style={styles.flex}>
            <AppText variant="subheading">Reach {fmt(WALK_MISSION_GOAL)} steps</AppText>
            <AppText variant="caption" tone="muted">
              {walkMissionComplete
                ? 'Completed today'
                : `+${WALK_MISSION_POINTS} Chalega Points when complete`}
            </AppText>
          </View>
          <StatusPill
            label={
              walkMissionComplete
                ? 'Done'
                : missionRemaining === 0
                  ? 'Ready'
                  : `${fmt(missionRemaining)} left`
            }
            tone={walkMissionComplete ? 'success' : missionRemaining === 0 ? 'points' : 'neutral'}
          />
        </View>
        <View style={styles.mt12}>
          <ProgressBar
            value={Math.min(steps / WALK_MISSION_GOAL, 1)}
            color={walkMissionComplete ? colors.success : colors.primary}
            accessibilityLabel="Walking mission progress"
          />
        </View>
        {!walkMissionComplete && missionRemaining === 0 ? (
          <Button
            label="Claim mission reward"
            icon="gift"
            fullWidth
            loading={claiming}
            onPress={completeMission}
            style={styles.mt12}
          />
        ) : null}
      </Card>

      {/* Week */}
      <SectionHeader title="Last 7 days" />
      <Card>
        {historyError ? (
          <ErrorState
            compact
            title="History unavailable"
            message="We couldn’t load your recent days."
            onRetry={loadWalkingData}
          />
        ) : (
          <>
            <View style={styles.rowBetween}>
              <View>
                <AppText variant="metricSm" style={styles.tabular}>
                  {history === null ? '—' : fmt(weekTotal)}
                </AppText>
                <AppText variant="caption" tone="muted">
                  steps this week
                </AppText>
              </View>
              <View style={styles.alignEnd}>
                <StatusPill
                  icon="flame"
                  tone="streak"
                  label={`${displayStreak} day${displayStreak === 1 ? '' : 's'} streak`}
                />
                <AppText variant="caption" tone="muted" style={styles.mt4}>
                  Goal met {daysOnGoal} of 7 days
                </AppText>
              </View>
            </View>

            <View
              style={styles.chart}
              accessible
              accessibilityLabel={`Steps for the last seven days: ${week
                .map((d) => `${fmt(d.steps)}`)
                .join(', ')}`}
            >
              {week.map((d) => {
                const h = d.steps > 0 ? Math.max((d.steps / weekMax) * 100, 6) : 2;
                const met = d.steps >= goal;
                return (
                  <View key={d.key} style={styles.barCol}>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.bar,
                          {
                            height: `${h}%`,
                            backgroundColor: met
                              ? colors.success
                              : d.isToday
                                ? colors.primary
                                : palette.lineStrong,
                          },
                        ]}
                      />
                    </View>
                    <AppText
                      variant="caption"
                      tone={d.isToday ? 'primary' : 'subtle'}
                      style={d.isToday ? styles.bold : undefined}
                    >
                      {d.label}
                    </AppText>
                  </View>
                );
              })}
            </View>

            <View style={[styles.rowGap, styles.mt8]}>
              <View style={[styles.legendDot, { backgroundColor: colors.success }]} />
              <AppText variant="caption" tone="muted">
                Goal met
              </AppText>
              <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
              <AppText variant="caption" tone="muted">
                Today
              </AppText>
            </View>
          </>
        )}

        <View style={[styles.rowBetween, styles.goalRow]}>
          <AppText variant="caption" tone="muted">
            Daily goal · {fmt(goal)} steps
          </AppText>
          <Button
            label={goalPickerOpen ? 'Close' : 'Change goal'}
            variant="ghost"
            size="sm"
            onPress={() => setGoalPickerOpen((o) => !o)}
          />
        </View>

        {goalPickerOpen ? (
          <View style={styles.goalOptions} accessibilityRole="radiogroup">
            {GOAL_OPTIONS.map((g) => {
              const selected = g === goal;
              return (
                <Pressable
                  key={g}
                  disabled={savingGoal}
                  onPress={() => changeGoal(g)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected, disabled: savingGoal }}
                  aria-checked={selected}
                  style={({ pressed }) => [
                    styles.goalOption,
                    selected && styles.goalOptionSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <AppText
                    variant="caption"
                    tone={selected ? 'primary' : 'default'}
                    style={styles.bold}
                  >
                    {fmt(g)}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </Card>

      {/* Level */}
      <SectionHeader title="Your level" />
      <Card
        onPress={() => router.push('/rewards')}
        accessibilityLabel={`Level ${levelInfo.level}, ${levelInfo.name}. Open rewards`}
      >
        <View style={styles.rowGap}>
          <View style={styles.levelBadge}>
            <AppText variant="subheading" tone="onDark">
              {levelInfo.level}
            </AppText>
          </View>
          <View style={styles.flex}>
            <AppText variant="subheading">
              Level {levelInfo.level} · {levelInfo.name}
            </AppText>
            <AppText variant="caption" tone="muted">
              {levelInfo.isMax
                ? 'Top level reached'
                : `${fmt(levelInfo.pointsToNext)} points to level ${levelInfo.level + 1}`}
            </AppText>
          </View>
        </View>
        <View style={styles.mt12}>
          <ProgressBar value={levelInfo.progress} color={colors.points} />
        </View>
      </Card>

      {/* Compete */}
      <Card
        onPress={() => router.push('/competitions?from=walk')}
        accessibilityLabel="Open competitions"
        style={styles.mt12}
      >
        <View style={styles.rowGap}>
          <IconBadge name="trophy" tone="streak" />
          <View style={styles.flex}>
            <AppText variant="subheading">Walk with Kolkata</AppText>
            <AppText variant="caption" tone="muted">
              Join competitions and see how your ward is doing
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  semibold: { fontWeight: '600' },
  tabular: { fontVariant: ['tabular-nums'] },
  alignEnd: { alignItems: 'flex-end' },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pointsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
  },
  hero: { padding: space.xl, borderRadius: radius.xl },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: palette.midnight2,
  },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  stepsRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: space.sm,
    marginTop: space.sm,
    marginBottom: space.md,
  },
  notice: { backgroundColor: colors.successSoft, borderColor: colors.successSoft },
  statRow: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    height: 140,
    marginTop: space.lg,
  },
  legendDot: { width: 10, height: 10, borderRadius: 3 },
  barCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: '70%', maxWidth: 28, borderRadius: radius.sm },
  goalRow: {
    marginTop: space.md,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  goalOptions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  goalOption: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  goalOptionSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  pressed: { opacity: 0.7 },
  levelBadge: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.hero,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
