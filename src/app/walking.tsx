import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pedometer } from 'expo-sensors';
import { Alert, AppState, Linking, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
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
import { keepWalkNudgesFresh } from '@/lib/walkNudges';
import { stepStreak } from '@/lib/stepStreak';
import { myInviteLink, weekBars } from '@/lib/weekShare';
import { StoryShareBar } from '@/components/share/StoryShareBar';
import type { StoryCardProps } from '@/components/share/StoryCard';
import { BIG_DAY_STEPS, markMilestoneSeen, nextMilestone, walkMilestones, type Milestone } from '@/lib/milestones';
import { useT } from '@/lib/i18n';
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
/** How often the points balance refreshes while this screen is focused (was 15 s; once a minute saves data). */
const POINTS_REFRESH_MS = 60000;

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
const buildWeek = (stepsByDate: Map<string, number>, labels: string[]): DayData[] => {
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


/* ------------------------------------------------------------------ */
/* Screen                                                             */
/* ------------------------------------------------------------------ */

export default function WalkingScreen() {
  const router = useRouter();
  const t = useT();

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
  const levelName = t.walk.levelNames[levelInfo.level - 1] ?? levelInfo.name;

  const week = useMemo(() => {
    const map = new Map(history ?? []);
    // Show live steps for today even before the next server sync lands.
    map.set(getTodayKey(), Math.max(map.get(getTodayKey()) ?? 0, steps));
    return buildWeek(map, t.dates.weekdayInitials);
  }, [history, steps, t]);

  /* Days in a row with steps, with one rest day a week — same rule as Home (lib/stepStreak). */
  const streakInfo = useMemo(() => {
    const map = new Map(history ?? []);
    map.set(getTodayKey(), Math.max(map.get(getTodayKey()) ?? 0, steps));
    return stepStreak(map, getTodayKey());
  }, [history, steps]);
  const displayStreak = streakInfo.days;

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
        // 120 days so the streak (and the 100-day milestone) isn't cut off at 30.
        const start = new Date();
        start.setDate(start.getDate() - 120);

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
        Alert.alert(t.walk.hcNotConnectedTitle, t.walk.hcNotConnectedBody);
      }
    } catch (e) {
      console.log('Health Connect connect failed:', e);
      Alert.alert(t.walk.hcErrorTitle, t.walk.hcErrorBody);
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
      const interval = setInterval(() => {
        if (AppState.currentState === 'active') refreshPoints();
      }, POINTS_REFRESH_MS);
      return () => clearInterval(interval);
    }, []),
  );

  /* Share my week: text with a small bar chart and the person's invite link. */
  const shareWeek = async () => {
    try {
      await Share.share({ message: weekText(await myInviteLink()) });
    } catch (e) {
      console.log('Week sharing failed:', e);
    }
  };

  /* Story card for the week: step counts and streak only. */
  const weekCard: StoryCardProps = {
    kicker: t.storyShare.weekKicker,
    big: fmt(weekTotal),
    label: t.storyShare.steps,
    bars: week.map((d) => d.steps),
    lines: [t.storyShare.goalDays(daysOnGoal), t.storyShare.streak(displayStreak)],
    footer: t.storyShare.footer,
  };
  const weekText = (link: string) =>
    t.share.week({
      bars: weekBars(week.map((d) => d.steps)),
      total: fmt(weekTotal),
      goalDays: daysOnGoal,
      streak: displayStreak,
      link,
    });

  /* A new milestone (7/30/100-day streak, first 10,000-step day), offered once. */
  const [milestone, setMilestone] = useState<Milestone | null>(null);
  const bestDay = useMemo(() => Math.max(0, steps, ...(history?.values() ?? [])), [history, steps]);
  useEffect(() => {
    if (history === null) return;
    let alive = true;
    const map = new Map(history);
    map.set(getTodayKey(), Math.max(map.get(getTodayKey()) ?? 0, steps));
    void nextMilestone(walkMilestones(displayStreak, map)).then((m) => {
      if (alive) setMilestone(m);
    });
    return () => {
      alive = false;
    };
    // Re-check when the streak or the best day crosses a line, not on every step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history === null, displayStreak, bestDay >= BIG_DAY_STEPS]);

  const closeMilestone = () => {
    if (milestone) void markMilestoneSeen(milestone);
    setMilestone(null);
  };

  const milestoneWhat = (m: Milestone) =>
    m.kind === 'streak' ? t.storyShare.milestoneStreak(m.days) : t.storyShare.milestoneBigDay;

  const milestoneCard = (m: Milestone): StoryCardProps =>
    m.kind === 'streak'
      ? {
          kicker: t.storyShare.milestoneKicker,
          icon: 'flame',
          big: String(m.days),
          label: t.storyShare.streakLabel,
          footer: t.storyShare.footer,
        }
      : {
          kicker: t.storyShare.milestoneKicker,
          icon: 'trophy',
          big: fmt(m.steps),
          label: t.storyShare.bigDayLabel,
          footer: t.storyShare.footer,
        };

  /* Walk nudges: moved forward once a day, quiet for the rest of today once the
     goal is reached, and today's evening summary kept up to date (every 200 steps). */
  const stepBucket = Math.floor(steps / 200);
  useEffect(() => {
    if (history === null) return;
    void keepWalkNudgesFresh({ steps: stepsRef.current, goal, streak: displayStreak });
  }, [stepBucket, todayComplete, goal, displayStreak, history]);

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
        setNotice(t.walk.missionNotice(WALK_MISSION_POINTS));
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
        Alert.alert(t.walk.unavailableTitle, t.walk.unavailableBody);
        return;
      }

      const permission = await Pedometer.requestPermissionsAsync();

      if (!permission.granted) {
        setPedometerPermission(false);
        Alert.alert(t.walk.permissionTitle, t.walk.permissionBody);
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
      Alert.alert(t.walk.errorTitle, t.walk.errorBody);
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
      Alert.alert(t.walk.goalNotSaved, t.walk.goalNotSavedBody);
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
      Alert.alert(t.walk.notClaimedTitle, t.walk.notClaimedBody);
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
      ? t.walk.sensorUnavailable
      : tracking && pedometerPermission
        ? t.walk.countingLive
        : t.walk.tapStart;

  return (
    <Screen>
      <PageTitle
        eyebrow="Chalega Kolkata"
        title={t.walk.title}
        right={
          <Card
            onPress={() => router.push('/points-activity')}
            accessibilityLabel={t.walk.pointsLabel(points === null ? t.walk.loading : fmt(points))}
            padded={false}
            style={styles.pointsChip}
          >
            <Ionicons name="star" size={16} color={colors.points} />
            <AppText variant="bodyStrong" style={styles.tabular}>
              {points === null ? '—' : fmt(points)}
            </AppText>
            <AppText variant="caption" tone="muted">
              {t.walk.pts}
            </AppText>
          </Card>
        }
      />

      {/* Today hero */}
      <Card variant="hero" style={styles.hero}>
        <View style={styles.rowBetween}>
          <AppText variant="overline" tone="onDarkMuted">
            {t.walk.today}
          </AppText>
          <View style={styles.livePill}>
            <View
              style={[
                styles.liveDot,
                { backgroundColor: tracking ? palette.limeBright : palette.onDark2 },
              ]}
            />
            <AppText variant="caption" tone="onDark" style={styles.bold}>
              {tracking ? t.walk.tracking : t.walk.paused}
            </AppText>
          </View>
        </View>

        <View style={styles.stepsRow}>
          <AppText variant="metric" tone="onDark" style={styles.tabular}>
            {fmt(steps)}
          </AppText>
          <AppText tone="onDarkMuted" style={styles.semibold}>
            {t.walk.ofGoal(fmt(goal))}
          </AppText>
        </View>

        <ProgressBar
          value={progress}
          color={todayComplete ? palette.limeBright : palette.tealBright}
          track={palette.midnight3}
          height={10}
          accessibilityLabel={t.walk.goalProgress}
        />

        <View style={[styles.rowBetween, styles.mt12]}>
          <AppText tone="onDarkMuted">
            {todayComplete ? t.walk.goalReached : t.walk.stepsToGo(fmt(remainingSteps))}
          </AppText>
          <AppText variant="caption" tone="onDarkAccent" style={styles.bold}>
            {Math.round(progress * 100)}%
          </AppText>
        </View>

        <Button
          label={tracking ? t.walk.pauseTracking : t.walk.startWalking}
          icon={tracking ? 'pause' : 'play'}
          variant="onDark"
          fullWidth
          onPress={startTracking}
          style={styles.mt16}
          accessibilityHint={t.walk.sensorHint}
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
              <AppText variant="bodyStrong">{t.walk.hcTitle}</AppText>
              <AppText variant="caption" tone="muted">
                {hcStatus === 'needs_update' ? t.walk.hcNeedsUpdate : t.walk.hcBody}
              </AppText>
            </View>
          </View>
          <Button
            label={hcStatus === 'needs_update' ? t.walk.hcGet : t.walk.hcConnect}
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
            {t.walk.hcConnected}
          </AppText>
          <Pressable onPress={disconnectHc} accessibilityRole="button" hitSlop={12}>
            <AppText variant="caption" tone="primary" style={styles.bold}>
              {t.walk.hcTurnOff}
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
              accessibilityLabel={t.walk.dismiss}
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
        <Stat label={t.walk.distance} icon="navigate" tone="info" value={distanceKm} hint={t.walk.km} />
        <Stat label={t.walk.active} icon="time" tone="success" value={fmt(activeMinutes)} hint={t.walk.minutes} />
        <Stat label={t.walk.energy} icon="flame" tone="points" value={fmt(calories)} hint={t.walk.kcal} />
      </View>
      <AppText variant="caption" tone="subtle" style={styles.mt8}>
        {t.walk.estimatesNote}
      </AppText>

      {/* Mission */}
      <SectionHeader
        title={t.walk.missionSection}
        actionLabel={t.walk.allMissions}
        onAction={() => router.push('/missions')}
      />
      <Card>
        <View style={styles.rowGap}>
          <IconBadge
            name={walkMissionComplete ? 'checkmark' : 'walk'}
            tone={walkMissionComplete ? 'success' : 'primary'}
          />
          <View style={styles.flex}>
            <AppText variant="subheading">{t.walk.reachSteps(fmt(WALK_MISSION_GOAL))}</AppText>
            <AppText variant="caption" tone="muted">
              {walkMissionComplete
                ? t.walk.completedToday
                : t.walk.pointsWhenComplete(WALK_MISSION_POINTS)}
            </AppText>
          </View>
          <StatusPill
            label={
              walkMissionComplete
                ? t.walk.done
                : missionRemaining === 0
                  ? t.walk.ready
                  : t.walk.left(fmt(missionRemaining))
            }
            tone={walkMissionComplete ? 'success' : missionRemaining === 0 ? 'points' : 'neutral'}
          />
        </View>
        <View style={styles.mt12}>
          <ProgressBar
            value={Math.min(steps / WALK_MISSION_GOAL, 1)}
            color={walkMissionComplete ? colors.success : colors.primary}
            accessibilityLabel={t.walk.missionProgress}
          />
        </View>
        {!walkMissionComplete && missionRemaining === 0 ? (
          <Button
            label={t.walk.claim}
            icon="gift"
            fullWidth
            loading={claiming}
            onPress={completeMission}
            style={styles.mt12}
          />
        ) : null}
      </Card>

      {/* New milestone: offered once, shared only when the person taps. */}
      {milestone ? (
        <Card style={styles.mt12}>
          <View style={styles.rowBetween}>
            <AppText variant="heading" style={styles.flex1}>
              {t.storyShare.milestoneTitle}
            </AppText>
            <Ionicons name={milestone.kind === 'streak' ? 'flame' : 'trophy'} size={24} color={colors.streak} />
          </View>
          <AppText variant="body" style={styles.mt4}>
            {milestoneWhat(milestone)}
          </AppText>
          <AppText variant="caption" tone="muted" style={styles.mt4}>
            {t.storyShare.milestoneBody}
          </AppText>
          <StoryShareBar
            card={milestoneCard(milestone)}
            fallbackText={(link) => t.storyShare.milestoneText(milestoneWhat(milestone), link)}
            onShared={() => void markMilestoneSeen(milestone)}
          />
          <Button
            label={t.storyShare.notNow}
            variant="ghost"
            size="sm"
            onPress={closeMilestone}
            style={styles.mt8}
          />
        </Card>
      ) : null}

      {/* Week */}
      <SectionHeader title={t.walk.last7} />
      <Card>
        {historyError ? (
          <ErrorState
            compact
            title={t.walk.historyUnavailable}
            message={t.walk.historyBody}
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
                  {t.walk.stepsThisWeek}
                </AppText>
              </View>
              <View style={styles.alignEnd}>
                <StatusPill
                  icon="flame"
                  tone="streak"
                  label={t.walk.streakDays(displayStreak)}
                />
                <AppText variant="caption" tone="muted" style={styles.mt4}>
                  {t.walk.goalMetDays(daysOnGoal)}
                </AppText>
              </View>
            </View>
            {history !== null && displayStreak > 0 ? (
              <AppText variant="caption" tone="muted" style={styles.mt8}>
                {streakInfo.restUsedRecently ? t.streak.restUsed : t.streak.restFree}
              </AppText>
            ) : null}
            {history !== null ? (
              <Button
                label={t.share.button}
                icon="share-social-outline"
                variant="secondary"
                size="sm"
                onPress={shareWeek}
                style={styles.mt12}
              />
            ) : null}
            {history !== null ? <StoryShareBar card={weekCard} fallbackText={weekText} /> : null}

            <View
              style={styles.chart}
              accessible
              accessibilityLabel={t.walk.chartLabel(week.map((d) => fmt(d.steps)).join(', '))}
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
                {t.walk.goalMet}
              </AppText>
              <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
              <AppText variant="caption" tone="muted">
                {t.walk.todayLegend}
              </AppText>
            </View>
          </>
        )}

        <View style={[styles.rowBetween, styles.goalRow]}>
          <AppText variant="caption" tone="muted">
            {t.walk.dailyGoal(fmt(goal))}
          </AppText>
          <Button
            label={goalPickerOpen ? t.walk.close : t.walk.changeGoal}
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

      {/* Recorded walks, Maidan Legends and Fair Score */}
      <Card
        onPress={() => router.push('/daily-goal')}
        accessibilityLabel={t.more.dailyGoal}
        style={styles.mt12}
      >
        <View style={styles.rowGap}>
          <IconBadge name="flag" tone="primary" />
          <View style={styles.flex}>
            <AppText variant="subheading">{t.more.dailyGoal}</AppText>
            <AppText variant="caption" tone="muted">
              {t.more.dailyGoalSub}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </View>
      </Card>
      <Card
        onPress={() => router.push('/friends')}
        accessibilityLabel={t.more.friends}
        style={styles.mt12}
      >
        <View style={styles.rowGap}>
          <IconBadge name="people" tone="primary" />
          <View style={styles.flex}>
            <AppText variant="subheading">{t.more.friends}</AppText>
            <AppText variant="caption" tone="muted">
              {t.more.friendsSub}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </View>
      </Card>
      <Card
        onPress={() => router.push('/causes')}
        accessibilityLabel={t.more.causes}
        style={styles.mt12}
      >
        <View style={styles.rowGap}>
          <IconBadge name="heart" tone="success" />
          <View style={styles.flex}>
            <AppText variant="subheading">{t.more.causes}</AppText>
            <AppText variant="caption" tone="muted">
              {t.more.causesSub}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </View>
      </Card>
      <Card
        onPress={() => router.push('/maidan-challenge')}
        accessibilityLabel={t.more.maidanChallenge}
        style={styles.mt12}
      >
        <View style={styles.rowGap}>
          <IconBadge name="flag" tone="points" />
          <View style={styles.flex}>
            <AppText variant="subheading">{t.more.maidanChallenge}</AppText>
            <AppText variant="caption" tone="muted">
              {t.more.maidanChallengeSub}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </View>
      </Card>
      <Card
        onPress={() => router.push('/record-walk')}
        accessibilityLabel={t.more.recordWalk}
        style={styles.mt12}
      >
        <View style={styles.rowGap}>
          <IconBadge name="navigate" tone="primary" />
          <View style={styles.flex}>
            <AppText variant="subheading">{t.more.recordWalk}</AppText>
            <AppText variant="caption" tone="muted">
              {t.more.recordWalkSub}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </View>
      </Card>
      <Card
        onPress={() => router.push('/maidan-legends')}
        accessibilityLabel={t.more.maidanLegends}
        style={styles.mt12}
      >
        <View style={styles.rowGap}>
          <IconBadge name="trophy-outline" tone="streak" />
          <View style={styles.flex}>
            <AppText variant="subheading">{t.more.maidanLegends}</AppText>
            <AppText variant="caption" tone="muted">
              {t.more.maidanLegendsSub}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </View>
      </Card>
      <Card
        onPress={() => router.push('/fair-score')}
        accessibilityLabel={t.more.fairScore}
        style={styles.mt12}
      >
        <View style={styles.rowGap}>
          <IconBadge name="podium" tone="success" />
          <View style={styles.flex}>
            <AppText variant="subheading">{t.more.fairScore}</AppText>
            <AppText variant="caption" tone="muted">
              {t.more.fairScoreSub}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </View>
      </Card>

      {/* Level */}
      <SectionHeader title={t.walk.levelSection} />
      <Card
        onPress={() => router.push('/rewards')}
        accessibilityLabel={t.walk.levelLabel(levelInfo.level, levelName)}
      >
        <View style={styles.rowGap}>
          <View style={styles.levelBadge}>
            <AppText variant="subheading" tone="onDark">
              {levelInfo.level}
            </AppText>
          </View>
          <View style={styles.flex}>
            <AppText variant="subheading">
              {t.walk.levelTitle(levelInfo.level, levelName)}
            </AppText>
            <AppText variant="caption" tone="muted">
              {levelInfo.isMax
                ? t.walk.topLevel
                : t.walk.toNextLevel(fmt(levelInfo.pointsToNext), levelInfo.level + 1)}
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
        accessibilityLabel={t.walk.openCompetitions}
        style={styles.mt12}
      >
        <View style={styles.rowGap}>
          <IconBadge name="trophy" tone="streak" />
          <View style={styles.flex}>
            <AppText variant="subheading">{t.walk.competeTitle}</AppText>
            <AppText variant="caption" tone="muted">
              {t.walk.competeBody}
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
  flex1: { flex: 1 },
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
