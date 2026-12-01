import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { Alert, StyleSheet, View } from 'react-native';

import { Ionicons } from '@expo/vector-icons';

import {
  useFocusEffect,
  useRouter,
} from 'expo-router';

import { supabase } from '../lib/supabase';
import { LOAD_TIMEOUT_MS } from '@/lib/withTimeout';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  IconBadge,
  ListRow,
  LoadingState,
  ProgressBar,
  Screen,
  ScreenHeader,
  StatusPill,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

async function hasServerTransaction(
  transactionType: string,
  transactionKey: string
): Promise<boolean> {
  const { data, error } = await supabase.rpc(
    'get_my_points_transactions'
  );

  if (error) {
    throw error;
  }

  const dateKey = transactionKey.startsWith(`${transactionType}_`)
    ? transactionKey.slice(transactionType.length + 1)
    : transactionKey;

  return (data ?? []).some(
    (transaction: {
      transaction_type: string | null;
      transaction_key: string | null;
    }) => {
      if (transaction.transaction_type !== transactionType) {
        return false;
      }

      const serverKey = transaction.transaction_key;

      return (
        serverKey === transactionKey ||
        (serverKey !== null &&
          serverKey.startsWith(`${transactionType}:`) &&
          serverKey.endsWith(`:${dateKey}`))
      );
    }
  );
}

type Mission = {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  points: number;
  action: string;
  completed: boolean;
};

const DEFAULT_MISSIONS: Mission[] = [
  {
    id: 'walk',
    icon: 'walk-outline',
    title: 'Walk 4,000 steps',
    description:
      'Move your body and complete your daily walking goal.',
    points: 40,
    action: 'OPEN WALK',
    completed: false,
  },
  {
    id: 'water',
    icon: 'water-outline',
    title: 'Drink 6 glasses of water',
    description:
      'Stay hydrated throughout your day.',
    points: 18,
    action: 'MARK DONE',
    completed: false,
  },
  {
    id: 'health',
    icon: 'heart-outline',
    title: 'Complete your health check-in',
    description:
      'Take a moment to check in with your health today.',
    points: 10,
    action: 'OPEN HEALTH',
    completed: false,
  },
  {
    id: 'streak',
    icon: 'flame-outline',
    title: 'Keep your streak alive',
    description:
      "Complete today's walking goal to keep your streak alive.",
    points: 25,
    action: 'CLAIM STREAK',
    completed: false,
  },
];


export default function MissionsScreen() {
  const router = useRouter();

  const [missions, setMissions] =
    useState<Mission[]>(
      DEFAULT_MISSIONS
    );

  const [points, setPoints] =
    useState(0);

  const [loading, setLoading] =
    useState(true);

  const [completingMission, setCompletingMission] =
    useState<string | null>(null);

  const [loadError, setLoadError] =
    useState(false);

  // Glasses logged in today's check-in (null = not known). Used only to
  // choose the water mission's button; the claim itself is still checked.
  const [todayWater, setTodayWater] =
    useState<number | null>(null);

/*
 * ----------------------------------------------------
 * TODAY
 * ----------------------------------------------------
 */

const getTodayKey = useCallback(() => {
  const today = new Date();

  return (
    today.getFullYear() +
    '-' +
    String(today.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(today.getDate()).padStart(2, '0')
  );
}, []);

/*
 * ----------------------------------------------------
 * LOAD MISSIONS FROM SUPABASE
 * ----------------------------------------------------
 */

const loadMissions = useCallback(async () => {
  // If the server never answers, show the error-and-retry state instead of
  // spinning forever. A late success still replaces the error (see below).
  const timeout = setTimeout(() => {
    setLoadError(true);
    setLoading(false);
  }, LOAD_TIMEOUT_MS);

  try {
    setLoading(true);
    setLoadError(false);

    const todayKey = getTodayKey();

    const {
      data: {
        user,
      },
    } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('No authenticated user');
    }

    // Non-fatal: only decides how the water mission's button looks.
    const { data: waterRow, error: waterError } = await supabase
      .from('daily_health_checkins')
      .select('water')
      .eq('user_id', user.id)
      .eq('checkin_date', todayKey)
      .maybeSingle();

    setTodayWater(
      waterError ? null : Math.max(0, Number(waterRow?.water) || 0)
    );

    const { data: missionRows, error: missionError } =
      await supabase
        .from('missions')
        .select(
          'id, title, description, target_steps, reward_points, active'
        )
        .eq('active', true)
        .in('id', [4, 5, 6, 7])
        .order('id', { ascending: true });

    if (missionError) {
      throw missionError;
    }

    const { data: userMissionRows, error: userMissionError } =
      await supabase
        .from('user_missions')
        .select('mission_id, progress, completed, completed_at')
        .eq('user_id', user.id)
        .eq('mission_date', todayKey);

    if (userMissionError) {
      throw userMissionError;
    }

    const userMissionMap = new Map(
      (userMissionRows ?? []).map(row => [
        Number(row.mission_id),
        row,
      ])
    );

    const backendMissions: Mission[] = (missionRows ?? []).map(row => {
      const missionId = Number(row.id);
      const userMission = userMissionMap.get(missionId);

      let icon: keyof typeof Ionicons.glyphMap = 'flag-outline';
      let action = 'MARK DONE';

      if (missionId === 4) {
        icon = 'walk-outline';
        action = 'OPEN WALK';
      } else if (missionId === 5) {
        icon = 'water-outline';
        action = 'MARK DONE';
      } else if (missionId === 6) {
        icon = 'heart-outline';
        action = 'OPEN HEALTH';
      } else if (missionId === 7) {
        icon = 'flame-outline';
        action = 'CLAIM STREAK';
      }

      return {
        id: String(missionId),
        icon,
        title: row.title,
        description: row.description,
        points: Number(row.reward_points) || 0,
        action,
        completed: userMission?.completed === true,
      };
    });

    /*
     * Points history remains the source of truth for rewards while
     * the user_missions table becomes the persistent daily state.
     * This also lets the existing Walk and Health flows synchronize
     * their completion into Supabase when this screen is opened.
     */

    const walkingCompleted = await hasServerTransaction(
      'walking_mission',
      `walking_mission_${todayKey}`
    );

    const waterCompleted = await hasServerTransaction(
      'water_mission',
      `water_mission_${todayKey}`
    );

    const healthCompleted = await hasServerTransaction(
      'health_checkin',
      `health_checkin_${todayKey}`
    );

    const streakCompleted = await hasServerTransaction(
      'streak_mission',
      `streak_mission_${todayKey}`
    );

    const completionByMissionId: Record<string, boolean> = {
      '4': walkingCompleted,
      '5': waterCompleted,
      '6': healthCompleted,
      '7': streakCompleted,
    };

    const loadedMissions = backendMissions.map(mission => ({
      ...mission,
      completed:
        mission.completed ||
        completionByMissionId[mission.id] === true,
    }));

    /*
     * Synchronize completion detected from the existing reward
     * transactions into the new daily backend state.
     */
    const rowsToSync = loadedMissions
      .filter(mission => mission.completed)
      .map(mission => ({
        user_id: user.id,
        mission_id: Number(mission.id),
        mission_date: todayKey,
        progress: 1,
        completed: true,
        completed_at:
          userMissionMap.get(Number(mission.id))?.completed_at ??
          new Date().toISOString(),
      }));

    if (rowsToSync.length > 0) {
      const { error: syncError } = await supabase
        .from('user_missions')
        .upsert(rowsToSync, {
          onConflict: 'user_id,mission_id,mission_date',
        });

      if (syncError) {
        console.warn(
          '[MISSIONS] Could not synchronize mission state:',
          syncError
        );
      }
    }

    setMissions(loadedMissions);

    const { data: walletProfile, error: walletError } = await supabase
        .from('profiles')
        .select('points')
        .single();

      if (walletError) {
        throw walletError;
      }

      const currentPoints = Math.max(
        0,
        Math.round(Number(walletProfile?.points) || 0)
      );

    setPoints(
      Number.isFinite(currentPoints)
        ? Math.max(0, Math.round(currentPoints))
        : 0
    );
    setLoadError(false);
  } catch (error) {
    console.warn(
      '[MISSIONS] Could not load missions:',
      error
    );
    setLoadError(true);
  } finally {
    clearTimeout(timeout);
    setLoading(false);
  }
}, [getTodayKey]);

/*
 * ----------------------------------------------------
 * INITIAL LOAD
 * ----------------------------------------------------
 */

  useEffect(() => {
    loadMissions();
  }, [loadMissions]);

  /*
   * ----------------------------------------------------
   * REFRESH WHEN RETURNING
   * ----------------------------------------------------
   */

  useFocusEffect(
    useCallback(() => {
      loadMissions();
    }, [loadMissions])
  );

/*
 * ----------------------------------------------------
 * SAVE MISSION STATE
 * ----------------------------------------------------
 */

const saveMissionState = useCallback(
  async (missionId: string, completed: boolean) => {
    const {
      data: {
        user,
      },
    } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('No authenticated user');
    }

    const { error } = await supabase
      .from('user_missions')
      .upsert(
        {
          user_id: user.id,
          mission_id: Number(missionId),
          mission_date: getTodayKey(),
          progress: completed ? 1 : 0,
          completed,
          completed_at: completed
            ? new Date().toISOString()
            : null,
        },
        {
          onConflict:
            'user_id,mission_id,mission_date',
        }
      );

    if (error) {
      throw error;
    }
  },
  [getTodayKey]
);

/*
 * ----------------------------------------------------
 * COMPLETE DIRECT MISSION
   * ----------------------------------------------------
   *
   * Only Water and Streak are completed here.
   *
   * Walking is completed by walking.tsx.
   * Health is completed by the Health flow.
   */

  const completeDirectMission =
    useCallback(
      async (
        missionId: string
      ) => {
        if (
          completingMission !==
          null
        ) {
          return;
        }

        const mission =
          missions.find(
            item =>
              item.id ===
              missionId
          );

        if (!mission) {
          return;
        }

        if (
          mission.completed
        ) {
          return;
        }

        if (
          missionId !== '5' &&
          missionId !== '7'
        ) {
          return;
        }

        const todayKey =
          getTodayKey();

        /*
         * Streak can only be claimed
         * after the walking mission
         * has actually been completed.
         */

        if (
          missionId === '7'
        ) {
          const walkingCompleted =
            await hasServerTransaction(
              'walking_mission',
              `walking_mission_${todayKey}`
            );

          if (
            !walkingCompleted
          ) {
            // On web, route directly to the walking screen instead of
            // relying on a native Alert, which may not render there.
            router.push('/walking');
            return;
          }
        }

        if (missionId === '5') {
          const { data: healthCheckIn, error: healthCheckInError } =
            await supabase
              .from('daily_health_checkins')
              .select('water')
              .eq('checkin_date', todayKey)
              .eq('user_id', (await supabase.auth.getUser()).data.user?.id ?? '')
              .maybeSingle();

          if (healthCheckInError) {
            console.warn(
              "[MISSIONS] Could not read today's Health Check-in:",
              healthCheckInError
            );
            Alert.alert(
              'Health Check-in Required',
              "Please complete today's Health Check-in before claiming the water mission."
            );
            return;
          }

          const waterGlasses = Number(healthCheckIn?.water ?? 0);

          if (waterGlasses < 6) {
            // On web, route directly to the Health Check-in instead of
            // relying on a native Alert to explain the requirement.
            router.push('/daily-health-checkin');
            return;
          }
        }

        setCompletingMission(
          missionId
        );

        try {
          /*
           * First persist today's completion using the same
           * device-local date used throughout the missions screen.
           *
           * The server reward RPC requires this completed row
           * to exist before it will award points.
           */
          await saveMissionState(
            missionId,
            true
          );

          /*
           * Secure daily mission reward.
           *
           * Points are awarded by the Supabase SECURITY DEFINER
           * function, not by the client-side points system.
           *
           * The transaction key inside the RPC makes the reward
           * idempotent, so a retry cannot award the same mission
           * twice.
           */
          const {
            data: rewardResult,
            error: rewardError,
          } = await supabase.rpc(
            'award_daily_mission_reward',
            {
              p_mission_id:
                Number(missionId),
              p_mission_date:
                todayKey,
            }
          );

          if (rewardError) {
            throw rewardError;
          }

          const result = {
            awarded:
              rewardResult?.already_awarded !==
              true,
            balance:
              Number(
                rewardResult?.balance ?? 0
              ),
          };
          setPoints(
            result.balance
          );

          const updatedMissions =
            missions.map(
              item =>
                item.id ===
                missionId
                  ? {
                      ...item,
                      completed:
                        true,
                    }
                  : item
            );

          setMissions(
            updatedMissions
          );

          if (
            !result.awarded
          ) {
            Alert.alert(
              'Already Completed',
              `You've already earned today's +${mission.points} Chalega Points for this mission.`
            );

            return;
          }

          Alert.alert(
            'Mission Complete!',
            `+${mission.points} Chalega Points\n\nYour total is now ${result.balance.toLocaleString(
              'en-IN'
            )} Chalega Points.`,
            [
              {
                text: 'CONTINUE',
              },
            ]
          );
        } catch (error) {
          console.warn(
            '[MISSIONS] Could not complete mission:',
            error
          );

          Alert.alert(
            'Something went wrong',
            'We could not record this mission. Please try again.'
          );
        } finally {
          setCompletingMission(
            null
          );
        }
      },
      [
        completingMission,
        getTodayKey,
        missions,
        router,
        saveMissionState,
      ]
    );

  /*
   * ----------------------------------------------------
   * MISSION ACTION
   * ----------------------------------------------------
   */

  const handleMission =
    useCallback(
      (mission: Mission) => {
        if (
          completingMission !==
          null
        ) {
          return;
        }

        if (
          mission.completed
        ) {
          return;
        }

        if (
          mission.id === '4'
        ) {
          router.push(
            '/walking'
          );

          return;
        }

        if (
          mission.id ===
          '6'
        ) {
          router.push(
            '/health-topic?mission=health'
          );

          return;
        }

        completeDirectMission(
          mission.id
        );
      },
      [
        completingMission,
        completeDirectMission,
        router,
      ]
    );

  /*
   * ----------------------------------------------------
   * DERIVED VALUES
   * ----------------------------------------------------
   */

  const completedCount =
    useMemo(
      () =>
        missions.filter(
          mission =>
            mission.completed
        ).length,
      [missions]
    );

  const totalPossible =
    useMemo(
      () =>
        missions.reduce(
          (
            total,
            mission
          ) =>
            total +
            mission.points,
          0
        ),
      [missions]
    );

  const earnedToday =
    useMemo(
      () =>
        missions
          .filter(
            mission =>
              mission.completed
          )
          .reduce(
            (
              total,
              mission
            ) =>
              total +
              mission.points,
            0
          ),
      [missions]
    );

  const remainingPoints =
    Math.max(
      0,
      totalPossible -
        earnedToday
    );

  const progress =
    totalPossible > 0
      ? earnedToday /
        totalPossible
      : 0;

  const progressPercent =
    Math.round(
      progress * 100
    );

  const allComplete =
    missions.length > 0 &&
    completedCount ===
      missions.length;

  /* ---------------------------------------------------------------- */
  /* UI — presentation only. Mission load, sync and reward logic      */
  /* above is unchanged.                                              */
  /* ---------------------------------------------------------------- */

  const header = <ScreenHeader title="Daily missions" fallbackHref="/" />;

  const waterReady = todayWater !== null && todayWater >= 6;
  // The streak mission can only be claimed once today's walking mission is done.
  const streakReady = missions.some((m) => m.id === '4' && m.completed);

  const actionLabel = (mission: Mission) => {
    switch (mission.id) {
      case '4':
        return 'Open Walk';
      case '5':
        return waterReady ? 'Claim points' : 'Log water in check-in';
      case '6':
        return 'Open check-in';
      case '7':
        return streakReady ? 'Claim streak' : 'Walk first';
      default:
        return mission.action
          .toLowerCase()
          .replace(/^\w/, (c) => c.toUpperCase());
    }
  };

  const requirement = (mission: Mission) => {
    switch (mission.id) {
      case '5':
        return waterReady
          ? `${todayWater} glasses logged today. Nice work.`
          : `${todayWater ?? 0} of 6 glasses logged in today’s check-in`;
      case '7':
        return streakReady ? null : 'Unlocks after the walking mission';
      default:
        return null;
    }
  };

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Getting today’s missions ready…" />
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState
            title="We couldn’t load today’s missions"
            message="Your progress is saved on our server. Check your connection and try again."
            onRetry={loadMissions}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      {/* Today */}
      <Card variant="hero" style={styles.hero}>
        <View style={styles.rowBetween}>
          <AppText variant="overline" tone="onDarkMuted">
            {allComplete ? 'Day complete' : 'Today'}
          </AppText>
          <View style={styles.balance}>
            <Ionicons name="star" size={13} color={palette.orangeBright} />
            <AppText variant="caption" tone="onDark" style={styles.bold}>
              {points.toLocaleString('en-IN')} pts
            </AppText>
          </View>
        </View>

        <View style={styles.countRow}>
          <AppText variant="metric" tone="onDark" style={styles.tabular}>
            {completedCount}
          </AppText>
          <AppText tone="onDarkMuted" style={styles.semibold}>
            / {missions.length} missions done
          </AppText>
        </View>

        <ProgressBar
          value={progress}
          color={allComplete ? palette.limeBright : palette.tealBright}
          track={palette.midnight3}
          height={10}
          accessibilityLabel="Daily mission points progress"
        />

        <View style={[styles.rowBetween, styles.mt12]}>
          <AppText tone="onDarkMuted">
            +{earnedToday} earned today
          </AppText>
          <AppText variant="caption" tone="onDarkAccent" style={styles.bold}>
            {allComplete ? 'All rewards unlocked' : `${remainingPoints} pts left`}
          </AppText>
        </View>
      </Card>

      {/* Missions */}
      <View style={styles.sectionRow}>
        <AppText variant="heading" accessibilityRole="header">
          Your missions
        </AppText>
        <StatusPill tone="points" icon="star" label={`Up to +${totalPossible}`} />
      </View>

      <View style={styles.list}>
        {missions.map((mission) => {
          const isCompleting = completingMission === mission.id;
          const req = requirement(mission);

          return (
            <Card key={mission.id} style={mission.completed ? styles.doneCard : undefined}>
              <View style={styles.row}>
                <IconBadge
                  name={mission.completed ? 'checkmark' : mission.icon}
                  tone={mission.completed ? 'success' : 'primary'}
                />
                <View style={styles.flex}>
                  <AppText variant="subheading">{mission.title}</AppText>
                  <AppText variant="caption" tone="muted">
                    {mission.description}
                  </AppText>
                </View>
                <StatusPill
                  tone={mission.completed ? 'success' : 'points'}
                  label={`+${mission.points}`}
                />
              </View>

              {mission.completed ? (
                <View style={[styles.row, styles.mt12]}>
                  <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                  <AppText variant="caption" tone="success" style={styles.bold}>
                    Completed today
                  </AppText>
                </View>
              ) : (
                <>
                  {req ? (
                    <AppText variant="caption" tone="subtle" style={styles.mt12}>
                      {req}
                    </AppText>
                  ) : null}
                  <Button
                    label={isCompleting ? 'Saving…' : actionLabel(mission)}
                    icon="arrow-forward"
                    iconPosition="right"
                    variant={
                      mission.id === '4' ||
                      mission.id === '6' ||
                      (mission.id === '5' && !waterReady) ||
                      (mission.id === '7' && !streakReady)
                        ? 'secondary'
                        : 'primary'
                    }
                    loading={isCompleting}
                    disabled={completingMission !== null}
                    fullWidth
                    onPress={() => handleMission(mission)}
                    style={styles.mt12}
                  />
                </>
              )}
            </Card>
          );
        })}
      </View>

      {allComplete ? (
        <Card style={styles.allDone}>
          <View style={styles.row}>
            <IconBadge name="trophy" tone="streak" size="lg" />
            <View style={styles.flex}>
              <AppText variant="subheading">Every mission done today</AppText>
              <AppText variant="caption" tone="muted">
                You earned all {totalPossible} available points.
              </AppText>
            </View>
          </View>
          <Button
            label="View my rewards"
            variant="secondary"
            icon="gift"
            fullWidth
            onPress={() => router.push('/rewards')}
            style={styles.mt12}
          />
        </Card>
      ) : null}

      <Card padded={false} style={styles.partner}>
        <ListRow
          icon="megaphone"
          tone="info"
          title="Sponsor a healthy mission"
          subtitle="Local businesses can power community challenges"
          onPress={() => router.push('/partner')}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  semibold: { fontWeight: '600' },
  tabular: { fontVariant: ['tabular-nums'] },
  mt12: { marginTop: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  hero: { padding: space.xl, borderRadius: radius.xl },
  balance: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: palette.midnight2,
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space.sm,
    marginTop: space.sm,
    marginBottom: space.md,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.xxl,
    marginBottom: space.md,
  },
  list: { gap: space.md },
  doneCard: { backgroundColor: colors.successSoft, borderColor: colors.successSoft },
  allDone: { marginTop: space.lg },
  partner: { marginTop: space.lg },
});
