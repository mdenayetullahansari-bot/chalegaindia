import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FEATURES } from '@/lib/features';
import { useLanguage, useT, type Strings } from '@/lib/i18n';
import { notificationsAvailable } from '@/lib/medicineReminders';
import { supabase } from '@/lib/supabase';
import { getHealthScoreBreakdown } from '@/lib/health/score';
import { localTopics } from '@/lib/health/topicText';
import { buildDailyPlan, type PlanContext } from '@/lib/health/rules';
import { DailyPlanCard } from '@/components/health/DailyPlanCard';
import { loadPlanContext, PlanBase } from '@/services/dailyPlanService';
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


// Health education topics (src/lib/health/education*.ts), in the app language.
// `topic` values are the keys health-topic.tsx expects; keep them unchanged.
const healthTopicCards = (
  language: ReturnType<typeof useLanguage>,
): { icon: IconName; tone: Tone; title: string; description: string; topic: string }[] =>
  localTopics(language).map((t) => ({ icon: t.icon, tone: t.tone, title: t.title, description: t.short, topic: t.key }));

type ToolKey = keyof Strings['health']['tools'];

const WELLNESS_TOOLS: {
  icon: IconName;
  tone: Tone;
  /** Name and description come from t.health.tools[key]. */
  key: ToolKey;
  route: '/health-history' | '/breathing' | '/stretch-break' | '/bmi' | '/health-profile' | '/body-measurements' | '/food-diary' | '/medicines' | '/health-reminders' | '/sleep' | '/mood-journal' | '/medical-records' | '/fitness-programmes';
}[] = [
  {
    icon: 'stats-chart',
    tone: 'primary',
    key: 'week' as const,
    route: '/health-history',
  },
  {
    icon: 'leaf',
    tone: 'success',
    key: 'breathe' as const,
    route: '/breathing',
  },
  {
    icon: 'body',
    tone: 'streak',
    key: 'stretch' as const,
    route: '/stretch-break',
  },
  // On-phone plans; no tables needed.
  ...(FEATURES.fitnessProgrammes
    ? [
        {
          icon: 'barbell' as const,
          tone: 'warning' as const,
          key: 'fitness' as const,
          route: '/fitness-programmes' as const,
        },
      ]
    : []),
  {
    icon: 'scale',
    tone: 'info',
    key: 'bmi' as const,
    route: '/bmi',
  },
  {
    icon: 'person-circle',
    tone: 'primary',
    key: 'profile' as const,
    route: '/health-profile',
  },
  {
    icon: 'pulse',
    tone: 'info',
    key: 'measurements' as const,
    route: '/body-measurements',
  },
  // Shown only while FEATURES.foodDiary is on (needs 20261203130000_food_log_entries.sql).
  ...(FEATURES.foodDiary
    ? [
        {
          icon: 'restaurant' as IconName,
          tone: 'success' as Tone,
          key: 'food' as const,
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
          key: 'sleep' as const,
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
          key: 'mood' as const,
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
          key: 'records' as const,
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
          key: 'medicines' as const,
          route: '/medicines' as const,
        },
      ]
    : []),
  ...(FEATURES.careReminders && notificationsAvailable()
    ? [
        {
          icon: 'calendar' as IconName,
          tone: 'primary' as Tone,
          key: 'appointments' as const,
          route: '/health-reminders' as const,
        },
      ]
    : []),
];

const HEALTHY_HABITS: { icon: IconName; tone: Tone; key: keyof Strings['health']['habits'] }[] = [
  {
    icon: 'walk-outline',
    tone: 'primary',
    key: 'walk',
  },
  {
    icon: 'water-outline',
    tone: 'info',
    key: 'water',
  },
  {
    icon: 'moon-outline',
    tone: 'info',
    key: 'sleep',
  },
];

export default function ExploreScreen() {
  const router = useRouter();
  const t = useT();
  const language = useLanguage();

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
  // Today's plan (null while loading). Built after the score data loads; the
  // text is rebuilt from the same data when the language changes.
  const [planCtx, setPlanCtx] = useState<PlanContext | 'empty' | null>(null);
  const plan = useMemo(
    () => (planCtx === null ? null : planCtx === 'empty' ? [] : buildDailyPlan(planCtx, t.planAdvice)),
    [planCtx, t],
  );

  const refreshPlan = useCallback(async (base: PlanBase) => {
    if (!FEATURES.dailyPlan) return;
    try {
      setPlanCtx(await loadPlanContext(base));
    } catch (error) {
      console.log('Could not build the daily plan:', error);
      setPlanCtx('empty');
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
        setPlanCtx('empty');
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
      ? t.health.score90
      : healthScore >= 80
      ? t.health.score80
      : healthScore >= 65
      ? t.health.score65
      : healthScore >= 45
      ? t.health.score45
      : t.health.scoreLow;

  const scoreBreakdown = [
    {
      label: t.health.parts.walking,
      value: walkingScore,
      max: 30,
    },
    {
      label: t.health.parts.hydration,
      value: hydrationScore,
      max: 20,
    },
    {
      label: t.health.parts.mood,
      value: moodScore,
      max: 15,
    },
    {
      label: t.health.parts.activity,
      value: activityScore,
      max: 15,
    },
    {
      label: t.health.parts.sleep,
      value: sleepScore,
      max: 10,
    },
    {
      label: t.health.parts.streak,
      value: streakScore,
      max: 5,
    },
    {
      label: t.health.parts.checkIn,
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
        title={t.health.title}
        subtitle={t.health.subtitle}
      />

      {loadState === 'error' ? (
        <Card>
          <ErrorState
            title={t.health.errorTitle}
            message={t.health.errorBody}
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
              {t.health.scoreTitle}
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
                  accessibilityLabel={t.health.scoreLabel}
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
              {t.health.disclaimer}
            </AppText>
          </Card>

          {/* Today */}
          <View style={styles.statRow}>
            <Stat
              label={t.health.steps}
              icon="walk"
              tone="primary"
              value={ready ? fmt(steps) : '—'}
              hint={t.health.ofGoal(fmt(goal))}
              onPress={openWalking}
            />
            <Stat
              label={t.health.water}
              icon="water"
              tone="info"
              value={ready ? `${water}/8` : '—'}
              hint={t.health.glasses}
              onPress={openHealthCheckIn}
            />
            <Stat
              label={t.health.parts.streak}
              icon="flame"
              tone="streak"
              value={ready ? String(streak) : '—'}
              hint={t.health.dayWord(streak)}
            />
          </View>

          {/* Today's plan */}
          {FEATURES.dailyPlan ? (
            <>
              <SectionHeader title={t.health.todaysPlan} />
              <DailyPlanCard items={plan} />
            </>
          ) : null}

          {/* Check-in */}
          <SectionHeader title={t.health.checkInSection} />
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
                    ? t.health.checkInDone
                    : t.health.checkInAsk}
                </AppText>
                <AppText variant="caption" tone="muted" style={styles.mt4}>
                  {checkInCompletedToday
                    ? t.health.checkInDoneBody
                    : t.health.checkInAskBody}
                </AppText>
              </View>
            </View>
            <Button
              label={checkInCompletedToday ? t.health.viewCheckIn : t.health.startCheckIn}
              variant={checkInCompletedToday ? 'secondary' : 'primary'}
              icon={checkInCompletedToday ? 'eye-outline' : 'arrow-forward'}
              iconPosition={checkInCompletedToday ? 'left' : 'right'}
              fullWidth
              onPress={openHealthCheckIn}
              style={styles.mt16}
            />
          </Card>

          {/* Wellness tools */}
          <SectionHeader title={t.health.toolsSection} />
          <View style={styles.grid}>
            {WELLNESS_TOOLS.map((tool) => (
              <Pressable
                key={tool.key}
                onPress={() => router.push(tool.route)}
                accessibilityRole="button"
                accessibilityLabel={`${t.health.tools[tool.key].title}. ${t.health.tools[tool.key].description}`}
                style={({ pressed }) => [styles.topic, pressed && styles.pressed]}
              >
                <IconBadge name={tool.icon} tone={tool.tone} />
                <AppText variant="bodyStrong" style={styles.mt8}>
                  {t.health.tools[tool.key].title}
                </AppText>
                <AppText variant="caption" tone="muted" numberOfLines={2}>
                  {t.health.tools[tool.key].description}
                </AppText>
              </Pressable>
            ))}
          </View>

          {/* Breakdown */}
          <SectionHeader title={t.health.breakdownSection} />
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
                  accessibilityLabel={t.health.partLabel(item.label, item.value, item.max)}
                />
              </View>
            ))}
            {!checkInCompletedToday && ready ? (
              <View style={[styles.row, styles.tip]}>
                <Ionicons name="bulb-outline" size={18} color={colors.streak} />
                <AppText variant="caption" tone="muted" style={styles.flex}>
                  {t.health.breakdownTip}
                </AppText>
              </View>
            ) : null}
          </Card>

          {/* Topics */}
          <SectionHeader title={t.health.topicsSection} />
          <View style={styles.grid}>
            {healthTopicCards(language).map((topic) => (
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
              <SectionHeader title={t.health.habitsSection} />
              <Card padded={false}>
                {HEALTHY_HABITS.map((habit, index) => (
                  <ListRow
                    key={habit.key}
                    divider={index > 0}
                    icon={habit.icon}
                    tone={habit.tone}
                    title={t.health.habits[habit.key].title}
                    subtitle={t.health.habits[habit.key].description}
                  />
                ))}
              </Card>
            </>
          ) : null}

          {/* Walk */}
          <Card onPress={openWalking} accessibilityLabel={t.health.openWalk} style={styles.mt12}>
            <View style={styles.row}>
              <IconBadge name="walk" tone="primary" />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{t.health.keepMoving}</AppText>
                <AppText variant="caption" tone="muted">
                  {steps >= goal
                    ? t.health.walkDone
                    : t.health.moreSteps(fmt(Math.max(goal - steps, 0)))}
                </AppText>
              </View>
              {steps >= goal ? <StatusPill label={t.health.done} tone="success" /> : null}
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
