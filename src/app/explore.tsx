import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FEATURES } from '@/lib/features';
import { notificationsAvailable } from '@/lib/medicineReminders';
import { supabase } from '@/lib/supabase';
import { getHealthScoreBreakdown } from '@/lib/health/score';
import type { PlanItem } from '@/lib/health/rules';
import { DailyPlanCard } from '@/components/health/DailyPlanCard';
import { loadDailyPlan, PlanBase } from '@/services/dailyPlanService';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  IconBadge,
  ListRow,
  PageTitle,
  ProgressBar,
  Screen,
  SectionHeader,
  Skeleton,
  Stat,
  StatusPill,
  colors,
  palette,
  radius,
  space,
} from '@/ui';
import type { IconName, Tone } from '@/ui';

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


// `topic` values are the keys health-topic.tsx expects; keep them unchanged.
const HEALTH_TOPICS: {
  icon: IconName;
  tone: Tone;
  title: string;
  description: string;
  topic: string;
}[] = [
  {
    icon: 'heart',
    tone: 'danger',
    title: 'Heart Health',
    description: 'Simple habits for a stronger heart.',
    topic: 'Heart',
  },
  {
    icon: 'water',
    tone: 'info',
    title: 'Hydration',
    description: 'Keep your body refreshed and active.',
    topic: 'Water',
  },
  {
    icon: 'nutrition',
    tone: 'success',
    title: 'Healthy Diet',
    description: 'Better food choices, one meal at a time.',
    topic: 'Diet',
  },
  {
    icon: 'walk',
    tone: 'primary',
    title: 'Daily Walking',
    description: 'Move more and build your walking habit.',
    topic: 'Walking',
  },
  {
    icon: 'moon',
    tone: 'info',
    title: 'Better Sleep',
    description: 'Good rest helps your body recover.',
    topic: 'Sleep',
  },
  {
    icon: 'happy',
    tone: 'streak',
    title: 'Mind & Mood',
    description: 'Take care of your mental wellbeing.',
    topic: 'Mind',
  },
];

const WELLNESS_TOOLS: {
  icon: IconName;
  tone: Tone;
  title: string;
  description: string;
  route: '/health-history' | '/breathing' | '/stretch-break' | '/bmi' | '/health-profile' | '/body-measurements' | '/food-diary' | '/medicines' | '/health-reminders' | '/sleep' | '/mood-journal' | '/medical-records';
}[] = [
  {
    icon: 'stats-chart',
    tone: 'primary',
    title: 'Your week',
    description: 'Steps, mood, sleep and water over 7 days.',
    route: '/health-history',
  },
  {
    icon: 'leaf',
    tone: 'success',
    title: 'Breathe',
    description: 'A guided 1–5 minute breathing exercise.',
    route: '/breathing',
  },
  {
    icon: 'body',
    tone: 'streak',
    title: 'Stretch break',
    description: 'Six gentle moves for long sitting days.',
    route: '/stretch-break',
  },
  {
    icon: 'scale',
    tone: 'info',
    title: 'BMI check',
    description: 'Healthy weight for your height.',
    route: '/bmi',
  },
  {
    icon: 'person-circle',
    tone: 'primary',
    title: 'Health profile',
    description: 'Height, goals and privacy choices.',
    route: '/health-profile',
  },
  {
    icon: 'pulse',
    tone: 'info',
    title: 'Body measurements',
    description: 'Weight, BP, heart rate and sugar.',
    route: '/body-measurements',
  },
  // Shown only while FEATURES.foodDiary is on (needs 20261203130000_food_log_entries.sql).
  ...(FEATURES.foodDiary
    ? [
        {
          icon: 'restaurant' as IconName,
          tone: 'success' as Tone,
          title: 'Food diary',
          description: 'Log meals; see calories and macros.',
          route: '/food-diary' as const,
        },
      ]
    : []),
  // Sleep log, kept on this phone.
  ...(FEATURES.sleepLog
    ? [
        {
          icon: 'moon' as IconName,
          tone: 'info' as Tone,
          title: 'Sleep log',
          description: 'Bedtimes, wake-ups and your sleep history.',
          route: '/sleep' as const,
        },
      ]
    : []),
  // Mood trend and journal; the journal is kept on this phone.
  ...(FEATURES.moodJournal
    ? [
        {
          icon: 'happy' as IconName,
          tone: 'streak' as Tone,
          title: 'Mood & journal',
          description: 'Your mood over 30 days and a private journal.',
          route: '/mood-journal' as const,
        },
      ]
    : []),
  // Medical history, allergies, vaccinations and prescriptions, kept on this phone.
  ...(FEATURES.medicalRecords
    ? [
        {
          icon: 'document-text' as IconName,
          tone: 'primary' as Tone,
          title: 'Medical records',
          description: 'Allergies, history, vaccines and prescriptions.',
          route: '/medical-records' as const,
        },
      ]
    : []),
  // Needs an app build with expo-notifications; older builds hide it.
  ...(FEATURES.medicineReminders && notificationsAvailable()
    ? [
        {
          icon: 'medkit' as IconName,
          tone: 'info' as Tone,
          title: 'Medicine reminders',
          description: 'Daily reminders for your medicines.',
          route: '/medicines' as const,
        },
      ]
    : []),
  ...(FEATURES.careReminders && notificationsAvailable()
    ? [
        {
          icon: 'calendar' as IconName,
          tone: 'primary' as Tone,
          title: 'Appointments & check-ups',
          description: 'Reminders for visits and regular tests.',
          route: '/health-reminders' as const,
        },
      ]
    : []),
];

const HEALTHY_HABITS: { icon: IconName; tone: Tone; title: string; description: string }[] = [
  {
    icon: 'walk-outline',
    tone: 'primary',
    title: 'Walk every day',
    description: 'Aim for your daily step goal.',
  },
  {
    icon: 'water-outline',
    tone: 'info',
    title: 'Drink more water',
    description: 'Keep hydration part of your routine.',
  },
  {
    icon: 'moon-outline',
    tone: 'info',
    title: 'Protect your sleep',
    description: 'Give your body time to recover.',
  },
];

export default function ExploreScreen() {
  const router = useRouter();

  const [water, setWater] = useState(0);
  const [mood, setMood] = useState('');
  const [activity, setActivity] = useState('');
  const [sleep, setSleep] = useState('');
  const [lastCheckInDate, setLastCheckInDate] = useState('');

  const [steps, setSteps] = useState(0);
  const [goal, setGoal] = useState(4000);
  const [streak, setStreak] = useState(0);

  const [refreshing, setRefreshing] = useState(false);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  // Today's plan (null while loading). Built after the score data loads.
  const [plan, setPlan] = useState<PlanItem[] | null>(null);

  const refreshPlan = useCallback(async (base: PlanBase) => {
    if (!FEATURES.dailyPlan) return;
    try {
      setPlan(await loadDailyPlan(base));
    } catch (error) {
      console.log('Could not build the daily plan:', error);
      setPlan([]);
    }
  }, []);

  const todayKey = getLocalDateKey();
  const checkInCompletedToday = lastCheckInDate === todayKey;

  const loadHealthData = useCallback(async () => {
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw userError;
      }

      if (!user) {
        setWater(0);
        setMood('');
        setActivity('');
        setSleep('');
        setLastCheckInDate('');
        setSteps(0);
        setGoal(4000);
        setStreak(0);
        setPlan([]);
        setLoadState('ready');
        return;
      }

      const [{ data: checkIn, error: checkInError }, { data: stepRows, error: stepsError }, { data: profile, error: profileError }] =
        await Promise.all([
          supabase
            .from('daily_health_checkins')
            .select('checkin_date, mood, water, activity, sleep')
            .eq('user_id', user.id)
            .eq('checkin_date', todayKey)
            .maybeSingle(),
          supabase
            .from('daily_steps')
            .select('step_date, steps')
            .eq('user_id', user.id)
            .gte(
              'step_date',
              (() => {
                const date = new Date(`${todayKey}T00:00:00`);
                date.setDate(date.getDate() - 30);
                const year = date.getFullYear();
                const month = String(date.getMonth() + 1).padStart(2, '0');
                const day = String(date.getDate()).padStart(2, '0');
                return `${year}-${month}-${day}`;
              })(),
            )
            .lte('step_date', todayKey)
            .order('step_date', { ascending: false }),
          supabase
            .from('profiles')
            .select('daily_step_goal')
            .eq('id', user.id)
            .maybeSingle(),
        ]);

      if (checkInError) {
        throw checkInError;
      }

      if (stepsError) {
        throw stepsError;
      }

      if (profileError) {
        throw profileError;
      }

      const todaySteps =
        (stepRows ?? []).find(row => row.step_date === todayKey)?.steps ?? 0;

      const dailyGoal =
        typeof profile?.daily_step_goal === 'number' &&
        profile.daily_step_goal > 0
          ? profile.daily_step_goal
          : 4000;

      const calculatedStreak = getStreakFromSteps(
        (stepRows ?? []).map(row => ({
          step_date: row.step_date,
          steps: row.steps,
        })),
        todayKey,
      );

      setSteps(Math.max(0, Number(todaySteps) || 0));
      setGoal(dailyGoal);
      setStreak(calculatedStreak);

      if (checkIn) {
        setWater(Math.max(0, Number(checkIn.water) || 0));
        setMood(typeof checkIn.mood === 'string' ? checkIn.mood : '');
        setActivity(
          typeof checkIn.activity === 'string' ? checkIn.activity : '',
        );
        setSleep(typeof checkIn.sleep === 'string' ? checkIn.sleep : '');
        setLastCheckInDate(checkIn.checkin_date);
      } else {
        setWater(0);
        setMood('');
        setActivity('');
        setSleep('');
        setLastCheckInDate('');
      }
      setLoadState('ready');
      void refreshPlan({
        steps: Math.max(0, Number(todaySteps) || 0),
        stepGoal: dailyGoal,
        checkIn: checkIn
          ? {
              mood: typeof checkIn.mood === 'string' ? checkIn.mood : null,
              water: Math.max(0, Number(checkIn.water) || 0),
              activity: typeof checkIn.activity === 'string' ? checkIn.activity : null,
              sleep: typeof checkIn.sleep === 'string' ? checkIn.sleep : null,
            }
          : null,
      });
    } catch (error) {
      console.log('Could not load health dashboard data:', error);
      setLoadState((s) => (s === 'ready' ? s : 'error'));
    }
  }, [todayKey, refreshPlan]);

  useFocusEffect(
    useCallback(() => {
      loadHealthData();
    }, [loadHealthData]),
  );

  useEffect(() => {
    loadHealthData();
  }, [loadHealthData]);

  const onRefresh = async () => {
    setRefreshing(true);

    await loadHealthData();

    setRefreshing(false);
  };

  const openHealthCheckIn = () => {
    router.push('/daily-health-checkin');
  };

  const openHealthTopic = (topic: string) => {
    router.push({
      pathname: '/health-topic',
      params: {
        topic,
      },
    });
  };

  const openWalking = () => {
    router.push('/walking');
  };

  /*
   * ----------------------------------------------------
   * DYNAMIC HEALTH SCORE
   * ----------------------------------------------------
   *
   * Walking       30 points
   * Hydration     20 points
   * Mood          15 points
   * Activity      15 points
   * Sleep         10 points
   * Streak         5 points
   * Check-in       5 points
   *
   * Total = 100
   */

  // Shared formula: src/lib/health/score.ts. The 5 check-in points count
  // only once today's check-in is done.
  const {
    walking: walkingScore,
    hydration: hydrationScore,
    mood: moodScore,
    activity: activityScore,
    sleep: sleepScore,
    streak: streakScore,
    checkIn: checkInScore,
    total: healthScore,
  } = getHealthScoreBreakdown({
    steps,
    goal,
    streak,
    mood,
    water,
    activity,
    sleep,
    checkInCompleted: checkInCompletedToday,
  });

  const scoreMessage =
    healthScore >= 90
      ? 'Outstanding! You are building a great healthy routine.'
      : healthScore >= 80
      ? 'Excellent work. Keep your healthy routine going!'
      : healthScore >= 65
      ? 'Good progress. A few small habits can make it even better.'
      : healthScore >= 45
      ? 'You are moving in the right direction. Keep building your habits.'
      : 'Every healthy choice counts. Start with one small step today.';

  const scoreBreakdown = [
    {
      label: 'Walking',
      value: walkingScore,
      max: 30,
    },
    {
      label: 'Hydration',
      value: hydrationScore,
      max: 20,
    },
    {
      label: 'Mood',
      value: moodScore,
      max: 15,
    },
    {
      label: 'Activity',
      value: activityScore,
      max: 15,
    },
    {
      label: 'Sleep',
      value: sleepScore,
      max: 10,
    },
    {
      label: 'Streak',
      value: streakScore,
      max: 5,
    },
    {
      label: 'Check-in',
      value: checkInScore,
      max: 5,
    },
  ];

  /* ---------------------------------------------------------------- */
  /* UI — presentation only. Score model above is unchanged.          */
  /* ---------------------------------------------------------------- */

  const fmt = (n: number) => n.toLocaleString('en-IN');
  const ready = loadState === 'ready';

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      <PageTitle
        eyebrow="Chalega Kolkata"
        title="Health"
        subtitle="Small daily choices. A healthier you."
      />

      {loadState === 'error' ? (
        <Card>
          <ErrorState
            title="We couldn’t load today’s health data"
            message="Check your connection, then pull down or tap retry."
            onRetry={() => {
              setLoadState('loading');
              loadHealthData();
            }}
          />
        </Card>
      ) : (
        <>
          {/* Score */}
          <Card variant="hero" style={styles.hero}>
            <AppText variant="overline" tone="onDarkMuted">
              Today’s health score
            </AppText>

            {ready ? (
              <>
                <View style={styles.scoreRow}>
                  <AppText variant="metric" tone="onDark" style={styles.tabular}>
                    {healthScore}
                  </AppText>
                  <AppText tone="onDarkMuted" style={styles.semibold}>
                    / 100
                  </AppText>
                </View>
                <ProgressBar
                  value={healthScore / 100}
                  color={healthScore >= 80 ? palette.limeBright : palette.tealBright}
                  track={palette.midnight3}
                  height={10}
                  accessibilityLabel="Health score"
                />
                <AppText tone="onDarkMuted" style={styles.mt12}>
                  {scoreMessage}
                </AppText>
              </>
            ) : (
              <View style={styles.heroSkeleton}>
                <Skeleton height={44} width="40%" style={styles.darkSkeleton} />
                <Skeleton height={10} style={styles.darkSkeleton} />
                <Skeleton height={16} width="80%" style={styles.darkSkeleton} />
              </View>
            )}

            <AppText variant="caption" tone="onDarkMuted" style={styles.disclaimer}>
              A simple habit score from your steps and check-in. It isn’t a medical assessment.
            </AppText>
          </Card>

          {/* Today */}
          <View style={styles.statRow}>
            <Stat
              label="Steps"
              icon="walk"
              tone="primary"
              value={ready ? fmt(steps) : '—'}
              hint={`of ${fmt(goal)}`}
              onPress={openWalking}
            />
            <Stat
              label="Water"
              icon="water"
              tone="info"
              value={ready ? `${water}/8` : '—'}
              hint="glasses"
              onPress={openHealthCheckIn}
            />
            <Stat
              label="Streak"
              icon="flame"
              tone="streak"
              value={ready ? String(streak) : '—'}
              hint={streak === 1 ? 'day' : 'days'}
            />
          </View>

          {/* Today's plan */}
          {FEATURES.dailyPlan ? (
            <>
              <SectionHeader title="Today’s plan" />
              <DailyPlanCard items={plan} />
            </>
          ) : null}

          {/* Check-in */}
          <SectionHeader title="Daily check-in" />
          <Card>
            <View style={styles.row}>
              <IconBadge
                name={checkInCompletedToday ? 'checkmark' : 'heart'}
                tone={checkInCompletedToday ? 'success' : 'danger'}
                size="lg"
              />
              <View style={styles.flex}>
                <AppText variant="subheading">
                  {checkInCompletedToday
                    ? 'Today’s check-in is done'
                    : 'How are you feeling today?'}
                </AppText>
                <AppText variant="caption" tone="muted" style={styles.mt4}>
                  {checkInCompletedToday
                    ? 'Your mood, water, activity and sleep answers are saved for today.'
                    : 'Take 30 seconds to note your mood, water, activity and sleep.'}
                </AppText>
              </View>
            </View>
            <Button
              label={checkInCompletedToday ? 'View today’s check-in' : 'Start check-in'}
              variant={checkInCompletedToday ? 'secondary' : 'primary'}
              icon={checkInCompletedToday ? 'eye-outline' : 'arrow-forward'}
              iconPosition={checkInCompletedToday ? 'left' : 'right'}
              fullWidth
              onPress={openHealthCheckIn}
              style={styles.mt16}
            />
          </Card>

          {/* Wellness tools */}
          <SectionHeader title="Wellness tools" />
          <View style={styles.grid}>
            {WELLNESS_TOOLS.map((tool) => (
              <Pressable
                key={tool.title}
                onPress={() => router.push(tool.route)}
                accessibilityRole="button"
                accessibilityLabel={`${tool.title}. ${tool.description}`}
                style={({ pressed }) => [styles.topic, pressed && styles.pressed]}
              >
                <IconBadge name={tool.icon} tone={tool.tone} />
                <AppText variant="bodyStrong" style={styles.mt8}>
                  {tool.title}
                </AppText>
                <AppText variant="caption" tone="muted" numberOfLines={2}>
                  {tool.description}
                </AppText>
              </Pressable>
            ))}
          </View>

          {/* Breakdown */}
          <SectionHeader title="What’s driving your score" />
          <Card>
            {scoreBreakdown.map((item, index) => (
              <View key={item.label} style={[styles.breakRow, index > 0 && styles.breakGap]}>
                <View style={styles.breakTop}>
                  <AppText variant="caption" style={styles.bold}>
                    {item.label}
                  </AppText>
                  <AppText variant="caption" tone="muted" style={styles.tabular}>
                    {ready ? `${item.value} / ${item.max}` : `— / ${item.max}`}
                  </AppText>
                </View>
                <ProgressBar
                  value={ready ? item.value / item.max : 0}
                  height={6}
                  color={item.value >= item.max ? colors.success : colors.primary}
                  accessibilityLabel={`${item.label}: ${item.value} of ${item.max}`}
                />
              </View>
            ))}
            {!checkInCompletedToday && ready ? (
              <View style={[styles.row, styles.tip]}>
                <Ionicons name="bulb-outline" size={18} color={colors.streak} />
                <AppText variant="caption" tone="muted" style={styles.flex}>
                  Mood, activity, sleep and water come from your daily check-in.
                </AppText>
              </View>
            ) : null}
          </Card>

          {/* Topics */}
          <SectionHeader title="Health topics" />
          <View style={styles.grid}>
            {HEALTH_TOPICS.map((topic) => (
              <Pressable
                key={topic.topic}
                onPress={() => openHealthTopic(topic.topic)}
                accessibilityRole="button"
                accessibilityLabel={`${topic.title}. ${topic.description}`}
                style={({ pressed }) => [styles.topic, pressed && styles.pressed]}
              >
                <IconBadge name={topic.icon} tone={topic.tone} />
                <AppText variant="bodyStrong" style={styles.mt8}>
                  {topic.title}
                </AppText>
                <AppText variant="caption" tone="muted" numberOfLines={2}>
                  {topic.description}
                </AppText>
              </Pressable>
            ))}
          </View>

          {/* Habits (replaced by Today's plan when that is on) */}
          {!FEATURES.dailyPlan ? (
            <>
              <SectionHeader title="Build a healthier day" />
              <Card padded={false}>
                {HEALTHY_HABITS.map((habit, index) => (
                  <ListRow
                    key={habit.title}
                    divider={index > 0}
                    icon={habit.icon}
                    tone={habit.tone}
                    title={habit.title}
                    subtitle={habit.description}
                  />
                ))}
              </Card>
            </>
          ) : null}

          {/* Walk */}
          <Card onPress={openWalking} accessibilityLabel="Open Walk" style={styles.mt12}>
            <View style={styles.row}>
              <IconBadge name="walk" tone="primary" />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">Keep moving</AppText>
                <AppText variant="caption" tone="muted">
                  {steps >= goal
                    ? 'Daily walking goal complete. Well done!'
                    : `${fmt(Math.max(goal - steps, 0))} more steps to reach today’s goal.`}
                </AppText>
              </View>
              {steps >= goal ? <StatusPill label="Done" tone="success" /> : null}
              <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
            </View>
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  semibold: { fontWeight: '600' },
  tabular: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.8 },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  hero: { padding: space.xl, borderRadius: radius.xl },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space.sm,
    marginTop: space.sm,
    marginBottom: space.md,
  },
  heroSkeleton: { gap: space.md, marginTop: space.md },
  darkSkeleton: { backgroundColor: palette.midnight3 },
  disclaimer: {
    marginTop: space.lg,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.midnight3,
  },
  statRow: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  breakRow: { gap: space.xs },
  breakGap: { marginTop: space.md },
  breakTop: { flexDirection: 'row', justifyContent: 'space-between' },
  tip: {
    marginTop: space.lg,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.streakSoft,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  topic: {
    width: '47%',
    flexGrow: 1,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
