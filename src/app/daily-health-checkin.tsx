import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { calculateHealthScore as calculateSharedHealthScore } from '@/lib/health/score';
import {
  confirmDeleteHealthCheckin,
  deleteMyHealthCheckin,
  hasHealthCheckinReward,
  showHealthCheckinDeleteError,
} from '@/services/healthCheckinService';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  IconBadge,
  Screen,
  ScreenHeader,
  Stat,
  colors,
  radius,
  space,
} from '@/ui';

const getLocalDateKey = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

type Option<T extends string | number> = {
  value: T;
  label: string;
  emoji?: string;
};

type CheckInData = {
  mood: string;
  water: number;
  activity: string;
  sleep: string;
  completedAt: string;
  healthScore?: number;
  steps?: number;
  goal?: number;
  streak?: number;
};

const moodOptions: Option<string>[] = [
  { value: 'great', label: 'Great', emoji: '😄' },
  { value: 'good', label: 'Good', emoji: '🙂' },
  { value: 'okay', label: 'Okay', emoji: '😐' },
  { value: 'care', label: 'Need a little care', emoji: '💙' },
];

const waterOptions: Option<number>[] = [
  { value: 0, label: '0', emoji: '💧' },
  { value: 2, label: '2', emoji: '💧' },
  { value: 4, label: '4', emoji: '💧' },
  { value: 6, label: '6', emoji: '💧' },
  { value: 8, label: '8', emoji: '💧' },
];

const activityOptions: Option<string>[] = [
  { value: 'walked', label: 'Walked today', emoji: '🚶' },
  { value: 'movement', label: 'Some movement', emoji: '🏃' },
  { value: 'not-yet', label: 'Not yet', emoji: '🌱' },
];

const sleepOptions: Option<string>[] = [
  { value: 'good', label: 'Good', emoji: '😴' },
  { value: 'okay', label: 'Okay', emoji: '🙂' },
  { value: 'not-enough', label: 'Not enough', emoji: '🥱' },
];

export default function DailyHealthCheckIn() {
  const router = useRouter();

  const [mood, setMood] = useState<string | null>(null);
  const [water, setWater] = useState<number | null>(null);
  const [activity, setActivity] = useState<string | null>(null);
  const [sleep, setSleep] = useState<string | null>(null);

  const [steps, setSteps] = useState(0);
  const [goal, setGoal] = useState(4000);
  const [streak, setStreak] = useState(0);

  const [completed, setCompleted] = useState(false);
  const [savedScore, setSavedScore] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // null = not known yet (the button keeps the "+10 points" label).
  const [rewardAlreadyEarned, setRewardAlreadyEarned] = useState<boolean | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const todayKey = useMemo(
    () => getLocalDateKey(),
    []
  );

  useEffect(() => {
    loadTodayCheckIn();
  }, [todayKey]);

  const calculateHealthScore = (
    currentSteps: number,
    currentGoal: number,
    currentStreak: number,
    currentMood: string,
    currentWater: number,
    currentActivity: string,
    currentSleep: string
  ) =>
    // Shared formula: src/lib/health/score.ts. This screen scores the
    // check-in it is saving, so the 5 check-in points always count.
    calculateSharedHealthScore({
      steps: currentSteps,
      goal: currentGoal,
      streak: currentStreak,
      mood: currentMood,
      water: currentWater,
      activity: currentActivity,
      sleep: currentSleep,
      checkInCompleted: true,
    });

  // Only changes the button label; failure leaves the label as it was.
  const refreshRewardStatus = async () => {
    try {
      setRewardAlreadyEarned(await hasHealthCheckinReward(todayKey));
    } catch (error) {
      console.log('Failed to check the check-in reward for today:', error);
      setRewardAlreadyEarned(null);
    }
  };

  const loadTodayCheckIn = async () => {
    setLoadFailed(false);
    refreshRewardStatus();
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw userError;
      }

      if (!user) {
        Alert.alert(
          'Sign in required',
          'Please sign in to save your daily health check-in.'
        );
        return;
      }

      const [checkInResult, stepsResult, profileResult] =
        await Promise.all([
          supabase
            .from('daily_health_checkins')
            .select(
              'mood, water, activity, sleep, health_score, steps, goal, streak, completed_at'
            )
            .eq('user_id', user.id)
            .eq('checkin_date', todayKey)
            .maybeSingle(),

          supabase
            .from('daily_steps')
            .select('step_date, steps')
            .eq('user_id', user.id)
            .lte('step_date', todayKey)
            .gte(
              'step_date',
              (() => {
                const date = new Date(`${todayKey}T00:00:00`);
                date.setDate(date.getDate() - 30);
                return `${date.getFullYear()}-${String(
                  date.getMonth() + 1
                ).padStart(2, '0')}-${String(date.getDate()).padStart(
                  2,
                  '0'
                )}`;
              })()
            )
            .order('step_date', { ascending: false }),

          supabase
            .from('profiles')
            .select('daily_step_goal')
            .eq('id', user.id)
            .maybeSingle(),
        ]);

      if (checkInResult.error) {
        throw checkInResult.error;
      }

      if (stepsResult.error) {
        throw stepsResult.error;
      }

      if (profileResult.error) {
        throw profileResult.error;
      }

      const stepRows = stepsResult.data ?? [];

      const todayStepsRow = stepRows.find(
        row => row.step_date === todayKey
      );

      const currentSteps =
        typeof todayStepsRow?.steps === 'number'
          ? Math.max(0, todayStepsRow.steps)
          : 0;

      const profileGoal =
        typeof profileResult.data?.daily_step_goal === 'number' &&
        profileResult.data.daily_step_goal > 0
          ? profileResult.data.daily_step_goal
          : 4000;

      let currentStreak = 0;
      let expectedDate = todayKey;

      for (const row of stepRows) {
        if (row.step_date !== expectedDate) {
          break;
        }

        if (
          typeof row.steps !== 'number' ||
          row.steps <= 0
        ) {
          break;
        }

        currentStreak += 1;

        const date = new Date(`${expectedDate}T00:00:00`);
        date.setDate(date.getDate() - 1);
        expectedDate = `${date.getFullYear()}-${String(
          date.getMonth() + 1
        ).padStart(2, '0')}-${String(date.getDate()).padStart(
          2,
          '0'
        )}`;
      }

      setSteps(currentSteps);
      setGoal(profileGoal);
      setStreak(currentStreak);

      const saved = checkInResult.data;

      if (!saved) {
        return;
      }

      setMood(saved.mood);
      setWater(saved.water);
      setActivity(saved.activity);
      setSleep(saved.sleep);

      const savedSteps =
        typeof saved.steps === 'number'
          ? Math.max(0, saved.steps)
          : currentSteps;

      const savedGoal =
        typeof saved.goal === 'number' && saved.goal > 0
          ? saved.goal
          : profileGoal;

      const savedStreak =
        typeof saved.streak === 'number'
          ? Math.max(0, saved.streak)
          : currentStreak;

      setSteps(savedSteps);
      setGoal(savedGoal);
      setStreak(savedStreak);
      setCompleted(true);

      if (typeof saved.health_score === 'number') {
        setSavedScore(saved.health_score);
      } else {
        setSavedScore(
          calculateHealthScore(
            savedSteps,
            savedGoal,
            savedStreak,
            saved.mood,
            typeof saved.water === 'number'
              ? Math.max(0, saved.water)
              : 0,
            saved.activity,
            saved.sleep
          )
        );
      }
    } catch (error) {
      console.log(
        'Failed to load health check-in:',
        error
      );
      setLoadFailed(true);
    }
  };

  const completeCheckIn = async () => {
    if (
      !mood ||
      water === null ||
      !activity ||
      !sleep
    ) {
      Alert.alert(
        'Complete your check-in',
        'Please answer all four questions before submitting.'
      );
      return;
    }

    if (completed) {
      return;
    }

    setSaving(true);

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw userError;
      }

      if (!user) {
        Alert.alert(
          'Sign in required',
          'Please sign in to save your daily health check-in.'
        );
        return;
      }

      const { data: stepsRows, error: stepsError } =
        await supabase
          .from('daily_steps')
          .select('step_date, steps')
          .eq('user_id', user.id)
          .lte('step_date', todayKey)
          .order('step_date', { ascending: false })
          .limit(31);

      if (stepsError) {
        throw stepsError;
      }

      const { data: profile, error: profileError } =
        await supabase
          .from('profiles')
          .select('daily_step_goal')
          .eq('id', user.id)
          .maybeSingle();

      if (profileError) {
        throw profileError;
      }

      const currentStepsRow = (stepsRows ?? []).find(
        row => row.step_date === todayKey
      );

      const currentSteps =
        typeof currentStepsRow?.steps === 'number'
          ? Math.max(0, currentStepsRow.steps)
          : steps;

      const currentGoal =
        typeof profile?.daily_step_goal === 'number' &&
        profile.daily_step_goal > 0
          ? profile.daily_step_goal
          : goal;

      let currentStreak = 0;
      let expectedDate = todayKey;

      for (const row of stepsRows ?? []) {
        if (row.step_date !== expectedDate) {
          break;
        }

        if (
          typeof row.steps !== 'number' ||
          row.steps <= 0
        ) {
          break;
        }

        currentStreak += 1;

        const date = new Date(`${expectedDate}T00:00:00`);
        date.setDate(date.getDate() - 1);
        expectedDate = `${date.getFullYear()}-${String(
          date.getMonth() + 1
        ).padStart(2, '0')}-${String(date.getDate()).padStart(
          2,
          '0'
        )}`;
      }

      const healthScore =
        calculateHealthScore(
          currentSteps,
          currentGoal,
          currentStreak,
          mood,
          water,
          activity,
          sleep
        );

      const { error: saveError } = await supabase
        .from('daily_health_checkins')
        .upsert(
          {
            user_id: user.id,
            checkin_date: todayKey,
            mood,
            water,
            activity,
            sleep,
            health_score: healthScore,
            steps: currentSteps,
            goal: currentGoal,
            streak: currentStreak,
            completed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          {
            onConflict: 'user_id,checkin_date',
          }
        );

      if (saveError) {
        throw saveError;
      }

      const { data: rewardResult, error: rewardError } = await supabase.rpc(
        'award_health_checkin_reward',
        {
          p_checkin_date: todayKey,
        }
      );

      if (rewardError) {
        throw rewardError;
      }

      const result = {
        awarded: rewardResult?.already_awarded !== true,
        balance: Number(rewardResult?.balance ?? 0),
      };

      setRewardAlreadyEarned(true);

      setSteps(currentSteps);
      setGoal(currentGoal);
      setStreak(currentStreak);
      setSavedScore(healthScore);
      setCompleted(true);

      if (result.awarded) {
        Alert.alert(
          '❤️ Health Check-in Complete!',
          `+10 Chalega Points\n\nToday's wellness score is ${healthScore}/100.\n\nYour check-in has been saved for your Health History.`
        );
      } else {
        Alert.alert(
          '❤️ Check-in Complete',
          `Today's wellness score is ${healthScore}/100.\n\nYour check-in has been saved. You have already received today's points.`
        );
      }
    } catch (error) {
      console.log(
        'Failed to save health check-in:',
        error
      );

      Alert.alert(
        'Something went wrong',
        'Your check-in could not be saved. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  /* ---------------------------------------------------------------- */
  /* UI — presentation only. Load, score and save logic is unchanged. */
  /* ---------------------------------------------------------------- */

  const answered = [mood, water, activity, sleep].filter((v) => v !== null && v !== '').length;
  const allAnswered = answered === 4;

  const renderChoices = <T extends string | number>(
    options: Option<T>[],
    selected: T | null,
    onSelect: (value: T) => void,
    opts: { showEmoji?: boolean; equal?: boolean } = {},
  ) => (
    <View style={[styles.choices, opts.equal && styles.choicesEqual]} accessibilityRole="radiogroup">
      {options.map((option) => {
        const isSelected = selected === option.value;
        return (
          <Pressable
            key={String(option.value)}
            disabled={completed}
            onPress={() => onSelect(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected, disabled: completed }}
            aria-checked={isSelected}
            accessibilityLabel={option.label}
            style={({ pressed }) => [
              styles.choice,
              opts.equal && styles.choiceEqual,
              isSelected && styles.choiceSelected,
              completed && !isSelected && styles.choiceMuted,
              pressed && styles.pressed,
            ]}
          >
            {opts.showEmoji && option.emoji ? (
              <AppText style={styles.choiceEmoji}>{option.emoji}</AppText>
            ) : null}
            <AppText
              variant="caption"
              style={[styles.bold, { color: isSelected ? colors.primary : colors.text }]}
            >
              {option.label}
            </AppText>
            {isSelected && !opts.equal ? (
              <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );

  const deleteTodayCheckIn = () => {
    if (!completed || deleting || saving) return;
    confirmDeleteHealthCheckin({
      isToday: true,
      dayLabel: 'Today',
      onConfirm: async () => {
        setDeleting(true);
        try {
          await deleteMyHealthCheckin(todayKey);
          // Back to an empty check-in for today. Steps, goal and streak stay.
          setCompleted(false);
          setSavedScore(null);
          setMood(null);
          setWater(null);
          setActivity(null);
          setSleep(null);
          refreshRewardStatus();
        } catch (error) {
          console.log('Health check-in delete error:', error);
          showHealthCheckinDeleteError(error);
        } finally {
          setDeleting(false);
        }
      },
    });
  };

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title="Daily check-in" subtitle="About 30 seconds" fallbackHref="/explore" />}
      footer={
        <View style={styles.footerBar}>
          {completed ? (
            <Button
              label="Back to Health"
              icon="arrow-back"
              variant="secondary"
              fullWidth
              onPress={() => router.replace('/explore')}
            />
          ) : (
            <>
              <AppText variant="caption" tone="muted" style={styles.answered}>
                {answered}/4 answered
              </AppText>
              <Button
                label={
                  saving
                    ? 'Saving…'
                    : rewardAlreadyEarned
                    ? 'Complete check-in'
                    : 'Complete · +10 points'
                }
                accessibilityHint={
                  rewardAlreadyEarned
                    ? 'You already received today’s check-in points.'
                    : undefined
                }
                icon="checkmark"
                loading={saving}
                disabled={saving || !allAnswered}
                onPress={completeCheckIn}
                style={styles.flex}
                fullWidth
              />
            </>
          )}
        </View>
      }
    >
      {loadFailed ? (
        <View style={styles.mb16}>
          <ErrorState
            compact
            title="Couldn’t load today’s check-in"
            message="Your answers may already be saved. Check your connection."
            onRetry={() => loadTodayCheckIn()}
          />
        </View>
      ) : null}

      {completed ? (
        <Card style={styles.doneCard}>
          <View style={styles.row}>
            <IconBadge name="checkmark-circle" tone="success" size="lg" />
            <View style={styles.flex}>
              <AppText variant="subheading">Today’s check-in is done</AppText>
              <AppText variant="caption" tone="muted">
                Your answers and today’s snapshot are saved.
              </AppText>
            </View>
            {savedScore !== null ? (
              <View style={styles.scoreBubble}>
                <AppText variant="metricSm" tone="success" style={styles.tabular}>
                  {savedScore}
                </AppText>
                <AppText variant="caption" tone="muted">
                  /100
                </AppText>
              </View>
            ) : null}
          </View>
          <Button
            label={deleting ? 'Deleting…' : 'Delete today’s check-in'}
            icon="trash-outline"
            variant="danger"
            size="sm"
            loading={deleting}
            disabled={deleting}
            onPress={deleteTodayCheckIn}
            accessibilityHint="Removes today’s answers and score. Points already earned stay."
            style={styles.deleteBtn}
          />
        </Card>
      ) : (
        <AppText tone="muted" style={styles.mb16}>
          There are no right or wrong answers. This is a quick daily reflection.
        </AppText>
      )}

      <View style={styles.statRow}>
        <Stat label="Steps" icon="walk" tone="primary" value={steps.toLocaleString('en-IN')} />
        <Stat label="Goal" icon="flag" tone="neutral" value={goal.toLocaleString('en-IN')} />
        <Stat label="Streak" icon="flame" tone="streak" value={String(streak)} />
      </View>

      <Question n={1} title="How are you feeling today?" done={mood !== null}>
        {renderChoices(moodOptions, mood, setMood, { showEmoji: true })}
      </Question>

      <Question
        n={2}
        title="How much water have you had?"
        hint="Glasses so far today"
        done={water !== null}
      >
        {renderChoices(waterOptions, water, setWater, { equal: true })}
      </Question>

      <Question n={3} title="How active have you been?" done={activity !== null}>
        {renderChoices(activityOptions, activity, setActivity)}
      </Question>

      <Question n={4} title="How was your sleep?" done={sleep !== null}>
        {renderChoices(sleepOptions, sleep, setSleep)}
      </Question>

      <AppText variant="caption" tone="subtle" align="center" style={styles.disclaimer}>
        This check-in is for everyday wellness tracking and is not a medical diagnosis.
      </AppText>
    </Screen>
  );
}

function Question({
  n,
  title,
  hint,
  done,
  children,
}: {
  n: number;
  title: string;
  hint?: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card style={styles.question}>
      <View style={styles.qHead}>
        <View style={[styles.qNum, done && styles.qNumDone]}>
          {done ? (
            <Ionicons name="checkmark" size={14} color={colors.surface} />
          ) : (
            <AppText variant="caption" style={styles.bold}>
              {n}
            </AppText>
          )}
        </View>
        <View style={styles.flex}>
          <AppText variant="subheading" accessibilityRole="header">
            {title}
          </AppText>
          {hint ? (
            <AppText variant="caption" tone="muted">
              {hint}
            </AppText>
          ) : null}
        </View>
      </View>
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.75 },
  mb16: { marginBottom: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  doneCard: {
    backgroundColor: colors.successSoft,
    borderColor: colors.successSoft,
    marginBottom: space.lg,
  },
  scoreBubble: { alignItems: 'center' },
  deleteBtn: { alignSelf: 'flex-start', marginTop: space.md },
  statRow: { flexDirection: 'row', gap: space.sm, marginBottom: space.lg },
  question: { marginBottom: space.md },
  qHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, marginBottom: space.md },
  qNum: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  qNumDone: { backgroundColor: colors.success },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choicesEqual: { flexWrap: 'nowrap' },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  choiceEqual: { flex: 1, justifyContent: 'center', paddingHorizontal: 0 },
  choiceSelected: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primarySoft },
  choiceMuted: { opacity: 0.45 },
  choiceEmoji: { fontSize: 18, lineHeight: 24 },
  disclaimer: { marginTop: space.lg },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.gutter,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  answered: { minWidth: 70 },
});
