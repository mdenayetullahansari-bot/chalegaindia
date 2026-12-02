import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  IconBadge,
  ListRow,
  LoadingState,
  ProgressBar,
  Screen,
  ScreenHeader,
  SectionHeader,
  Skeleton,
  StatusPill,
  colors,
  palette,
  radius,
  space,
  tones,
} from '@/ui';
import { supabase } from '@/lib/supabase';

type Profile = {
  id: string;
  full_name: string | null;
  age: number | null;
  gender: string | null;
  daily_step_goal: number | null;
  ward_id: string | null;
};

type Category = {
  id: string;
  code: string;
  gender: string;
  age_min: number;
  age_max: number | null;
  label: string;
};

type Competition = {
  id: string;
  name: string;
  competition_type: string;
  scope: string;
  status: string;
  scoring_method: string;
  starts_at: string;
  ends_at: string;
  first_place_points: number;
  second_place_points: number;
  third_place_points: number;
  rules_version: string | null;
  category_id: string | null;
};

type CompetitionResult = {
  id: string;
  competition_id: string;
  user_id: string;
  result_date: string;
  verified_steps: number;
  rank: number | null;
  status: 'pending' | 'qualified' | 'disqualified' | string;
};

type LeaderboardRow = {
  rank: number;
  user_id: string;
  full_name: string | null;
  verified_steps: number;
  result_date: string;
};

type WardLeaderboardRow = {
  rank: number;
  ward_id: number;
  active_participants: number;
  verified_steps: number;
  average_verified_steps: number;
  activity_score: number;
};

type WardPrizeDistribution = {
  points_amount: number;
  status: 'pending' | 'issued' | 'cancelled' | string;
  issued_at: string | null;
};

function getIndiaDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;

  if (!year || !month || !day) {
    return date.toISOString().slice(0, 10);
  }

  return `${year}-${month}-${day}`;
}

export default function CompetitionsScreen() {
  const params = useLocalSearchParams();
  const from = typeof params.from === "string" ? params.from : undefined;
  const [steps, setSteps] = useState(0);
  const [goal, setGoal] = useState(4000);
  const [streak, setStreak] = useState(0);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  const [competition, setCompetition] = useState<Competition | null>(null);

  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState(false);
  const [submittingResult, setSubmittingResult] = useState(false);
  const [submittedResult, setSubmittedResult] =
    useState<CompetitionResult | null>(null);

  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [wardLeaderboard, setWardLeaderboard] = useState<WardLeaderboardRow[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [wardPrizeDistribution, setWardPrizeDistribution] =
    useState<WardPrizeDistribution | null>(null);

  useEffect(() => {
    let mounted = true;

    const loadData = async () => {
      try {
        const todayKey = getIndiaDateKey();

        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) {
          throw userError;
        }

        if (!user) {
          if (mounted) {
            setLoading(false);
          }
          return;
        }

        const { data: todaySteps, error: stepsError } = await supabase
          .from('daily_steps')
          .select('steps')
          .eq('user_id', user.id)
          .eq('step_date', todayKey)
          .maybeSingle();

        if (stepsError) {
          throw stepsError;
        }

        if (mounted && todaySteps && typeof todaySteps.steps === 'number') {
          setSteps(Math.max(0, todaySteps.steps));
        }

        if (userError) {
          throw userError;
        }

        if (!user) {
          if (mounted) {
            setLoading(false);
          }
          return;
        }

        const { data: profileData, error: profileError } = await supabase
          .from('profiles')
          .select('id, full_name, age, gender, daily_step_goal, ward_id')
          .eq('id', user.id)
          .maybeSingle();

        if (profileError) {
          throw profileError;
        }

        if (!profileData) {
          if (mounted) {
            setLoading(false);
          }
          return;
        }

        const loadedProfile = profileData as Profile;

        if (mounted) {
          setProfile(loadedProfile);

          if (
            typeof loadedProfile.daily_step_goal === 'number' &&
            loadedProfile.daily_step_goal > 0
          ) {
            setGoal(loadedProfile.daily_step_goal);
          }
        }

        let loadedCategory: Category | null = null;

        if (
          typeof loadedProfile.age === 'number' &&
          !!loadedProfile.gender
        ) {
          const age = loadedProfile.age;
          const gender = loadedProfile.gender.toLowerCase();

          const { data: categoryRows, error: categoryError } = await supabase
            .from('competition_categories')
            .select('id, code, gender, age_min, age_max, label')
            .eq('gender', gender)
            .eq('active', true)
            .order('age_min', { ascending: true });

          if (categoryError) {
            throw categoryError;
          }

          loadedCategory =
            (categoryRows as Category[] | null)?.find(
              (candidate) =>
                age >= candidate.age_min &&
                (candidate.age_max === null || age <= candidate.age_max)
            ) || null;

          if (mounted) {
            setCategory(loadedCategory);
          }
        }

        let competitionQuery = supabase
          .from('competitions')
          .select(
            'id, name, competition_type, scope, status, scoring_method, starts_at, ends_at, first_place_points, second_place_points, third_place_points, rules_version, category_id'
          )
          .eq('status', 'active');

        if (loadedCategory) {
          competitionQuery = competitionQuery.or(
            `category_id.eq.${loadedCategory.id},and(category_id.is.null,scope.eq.global)`
          );
        } else {
          competitionQuery = competitionQuery
            .is('category_id', null)
            .eq('scope', 'global');
        }

        const { data: competitionData, error: competitionError } =
          await competitionQuery
            .order('starts_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (competitionError) {
          throw competitionError;
        }

        if (mounted && competitionData) {
          const loadedCompetition = competitionData as Competition;
          setCompetition(loadedCompetition);

          if (
            loadedCompetition.category_id === null &&
            loadedCompetition.scope === 'global'
          ) {
            const { data: prizeData, error: prizeError } = await supabase
              .from('ward_competition_prize_distributions')
              .select('points_amount, status, issued_at')
              .eq('competition_id', loadedCompetition.id)
              .maybeSingle();

            if (prizeError) {
              console.log(
                '[COMPETITIONS] Ward prize lookup error:',
                prizeError
              );
            } else if (mounted && prizeData) {
              setWardPrizeDistribution(prizeData as WardPrizeDistribution);
            }
          }

          const { data: participationData, error: participationError } =
            await supabase
              .from('competition_participants')
              .select('id')
              .eq('competition_id', loadedCompetition.id)
              .eq('user_id', user.id)
              .maybeSingle();

          if (!participationError && participationData) {
            setJoined(true);

            const todayKey = getIndiaDateKey();

            const {
              data: resultData,
              error: resultError,
            } = await supabase
              .from('competition_results')
              .select(
                'id, competition_id, user_id, result_date, verified_steps, rank, status'
              )
              .eq('competition_id', loadedCompetition.id)
              .eq('user_id', user.id)
              .eq('result_date', todayKey)
              .maybeSingle();

            if (resultError) {
              console.log(
                '[COMPETITIONS] Existing result lookup error:',
                resultError
              );
            } else if (mounted && resultData) {
              setSubmittedResult(resultData as CompetitionResult);
            }
          }
        }
      } catch (error) {
        console.log('[COMPETITIONS] Load error:', error);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    loadData();

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    const loadLeaderboard = async () => {
      if (!competition) {
        if (mounted) {
          setLeaderboard([]);
          setWardLeaderboard([]);
        }
        return;
      }

      try {
        setLeaderboardLoading(true);

        const isWardCompetition =
          competition.category_id === null && competition.scope === 'global';

        if (isWardCompetition) {
          const { data, error } = await supabase.rpc(
            'get_ward_competition_leaderboard',
            {
              p_competition_id: competition.id,
            }
          );

          if (error) {
            throw error;
          }

          if (mounted) {
            setWardLeaderboard(
              Array.isArray(data)
                ? (data as WardLeaderboardRow[])
                : []
            );
            setLeaderboard([]);
          }
        } else {
          const todayKey = getIndiaDateKey();

          const { data, error } = await supabase.rpc(
            'get_competition_leaderboard',
            {
              p_competition_id: competition.id,
              p_result_date: todayKey,
            }
          );

          if (error) {
            throw error;
          }

          if (mounted) {
            setLeaderboard(
              Array.isArray(data)
                ? (data as LeaderboardRow[])
                : []
            );
            setWardLeaderboard([]);
          }
        }
      } catch (error) {
        console.log('[COMPETITIONS] Leaderboard load error:', error);

        if (mounted) {
          setLeaderboard([]);
          setWardLeaderboard([]);
        }
      } finally {
        if (mounted) {
          setLeaderboardLoading(false);
        }
      }
    };

    loadLeaderboard();

    return () => {
      mounted = false;
    };
  }, [competition]);

  const progress = useMemo(() => {
    if (goal <= 0) return 0;
    return Math.min(100, Math.round((steps / goal) * 100));
  }, [steps, goal]);

  const formattedEndTime = useMemo(() => {
    if (!competition?.ends_at) return '';

    return new Date(competition.ends_at).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  }, [competition]);

  const handleJoin = async () => {
    if (!competition) return;

    try {
      setJoining(true);

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;

      if (!user) {
        Alert.alert(
          'Sign in required',
          'Please sign in to join a Chalega competition.'
        );
        return;
      }

      const { error } = await supabase
        .from('competition_participants')
        .insert({
          competition_id: competition.id,
          user_id: user.id,
          status: 'active',
        });

      if (error) {
        if (error.code === '23505') {
          setJoined(true);
          return;
        }
        throw error;
      }

      setJoined(true);

      Alert.alert(
        'You are in! 🏆',
        isWardCompetition
          ? `You have joined ${competition.name}. Keep walking — verified activity will contribute to your ward's ranking.`
          : `You have joined ${competition.name}. Keep walking — verified steps will determine the podium.`
      );
    } catch (error) {
      console.log('[COMPETITIONS] Join error:', error);
      Alert.alert(
        'Could not join',
        'We could not join you to this competition right now. Please try again.'
      );
    } finally {
      setJoining(false);
    }
  };

  const handleSubmitResult = async () => {
    if (!competition || !joined || submittedResult) {
      return;
    }

    try {
      setSubmittingResult(true);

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
          'Please sign in before submitting your walking result.'
        );
        return;
      }

      const { data, error } = await supabase.functions.invoke(
        'submit-competition-result',
        {
          body: {
            competition_id: competition.id,
            steps: Math.max(0, Math.floor(steps)),
          },
        }
      );

      if (error) {
        throw error;
      }

      if (!data?.success) {
        throw new Error(
          data?.error || 'The competition result could not be submitted.'
        );
      }

      if (data.result) {
        setSubmittedResult(data.result as CompetitionResult);
      }

      Alert.alert(
        data.already_submitted ? 'Already submitted' : 'Result submitted',
        data.message ||
          'Your walking result has been submitted for verification.'
      );
    } catch (error) {
      console.log('[COMPETITIONS] Result submit error:', error);
      Alert.alert(
        'Could not submit result',
        'We could not submit your walking result right now. Please try again.'
      );
    } finally {
      setSubmittingResult(false);
    }
  };

  const displayCategory = category?.label || 'Competition category';
  const isWardCompetition =
    competition?.category_id === null && competition?.scope === 'global';


  /* ---------------------------------------------------------------- */
  /* UI — presentation only. Loading, join, result submission and     */
  /* leaderboard logic above is unchanged.                            */
  /* ---------------------------------------------------------------- */

  const goBack = () =>
    router.replace(from === 'more' ? '/more' : from === 'walk' ? '/walking' : '/');

  const fmt = (n: number) => n.toLocaleString('en-IN');
  const placeLabel = (rank: number) =>
    rank === 1 ? '1st place' : rank === 2 ? '2nd place' : '3rd place';
  const statusLabel = competition ? 'Live' : loading ? 'Checking' : 'Not live';

  const prizes = competition
    ? [
        { place: '1st', points: competition.first_place_points },
        { place: '2nd', points: competition.second_place_points },
        { place: '3rd', points: competition.third_place_points },
      ]
    : [];

  return (
    <Screen
      edges={['top', 'bottom']}
      header={
        <ScreenHeader
          title="Competitions"
          subtitle="Walk. Compete. Win."
          onBack={goBack}
        />
      }
    >
      {/* Hero */}
      <Card variant="hero">
        <View style={styles.rowBetween}>
          <AppText variant="overline" tone="onDarkMuted">
            {competition?.competition_type === 'daily'
              ? 'Daily walking competition'
              : 'Walking competition'}
          </AppText>
          <View style={styles.livePill}>
            <View
              style={[
                styles.liveDot,
                !competition && styles.liveDotIdle,
              ]}
            />
            <AppText variant="caption" tone="onDark" style={styles.bold}>
              {statusLabel}
            </AppText>
          </View>
        </View>

        <AppText variant="title" tone="onDark" style={styles.mt8}>
          {competition ? competition.name : 'Walk. Compete. Win.'}
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt8}>
          {competition
            ? isWardCompetition
              ? 'Active across participating wards. Verified walking activity decides each ward’s position.'
              : `Active for the ${displayCategory} category. Your verified walking decides your position.`
            : 'Chalega competitions turn your verified walking into real rankings and rewards.'}
        </AppText>

        {competition ? (
          <View style={styles.prizeRow}>
            {prizes.map((prize) => (
              <View key={prize.place} style={styles.prize}>
                <AppText variant="caption" tone="onDarkMuted">
                  {prize.place}
                </AppText>
                <AppText variant="metricSm" tone="onDark" style={styles.tabular}>
                  {fmt(prize.points)}
                </AppText>
                <AppText variant="caption" tone="onDarkMuted">
                  points
                </AppText>
              </View>
            ))}
          </View>
        ) : (
          <AppText variant="caption" tone="onDarkMuted" style={styles.mt12}>
            Top 3 earn Chalega Points you can redeem for rewards.
          </AppText>
        )}

        {competition ? (
          <AppText variant="caption" tone="onDarkMuted" style={styles.mt12}>
            Ends {formattedEndTime}
          </AppText>
        ) : null}
      </Card>

      {/* Competition state */}
      {loading ? (
        <Card style={styles.mt12}>
          <LoadingState label="Loading your competition…" />
        </Card>
      ) : competition ? (
        <>
          <Card padded={false} style={styles.mt12}>
            <ListRow
              icon={isWardCompetition ? 'location' : 'people'}
              tone="primary"
              title={
                isWardCompetition
                  ? profile?.ward_id
                    ? `Ward ${profile.ward_id}`
                    : 'Ward not assigned'
                  : displayCategory
              }
              subtitle={
                isWardCompetition
                  ? 'Your ward. Rankings use verified activity.'
                  : 'Your category, based on your saved age and gender.'
              }
              trailing={
                <Ionicons name="checkmark-circle" size={22} color={colors.success} />
              }
            />
          </Card>

          <Card style={styles.mt12}>
            <Button
              label={joined ? 'Joined. Keep walking' : 'Join competition'}
              icon={joined ? 'checkmark-circle' : 'trophy'}
              variant={joined ? 'secondary' : 'primary'}
              loading={joining}
              disabled={joined}
              fullWidth
              onPress={handleJoin}
            />

            {joined && !submittedResult ? (
              <Button
                label="Submit today’s walking result"
                icon="cloud-upload-outline"
                variant="secondary"
                loading={submittingResult}
                fullWidth
                onPress={handleSubmitResult}
                style={styles.mt12}
              />
            ) : null}

            {submittedResult ? (
              <View style={[styles.row, styles.mt12]}>
                <IconBadge
                  name={submittedResult.status === 'qualified' ? 'checkmark-circle' : 'time'}
                  tone={
                    submittedResult.status === 'qualified'
                      ? 'success'
                      : submittedResult.status === 'disqualified'
                        ? 'danger'
                        : 'warning'
                  }
                />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">
                    {submittedResult.status === 'qualified'
                      ? 'Verified result'
                      : submittedResult.status === 'disqualified'
                        ? 'Result disqualified'
                        : 'Result submitted'}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {fmt(submittedResult.verified_steps)} steps ·{' '}
                    {submittedResult.status === 'qualified'
                      ? 'eligible for ranking'
                      : 'awaiting verification'}
                  </AppText>
                </View>
              </View>
            ) : (
              <AppText variant="caption" tone="muted" style={styles.mt12}>
                Join, keep walking, then submit your result before the competition ends.
              </AppText>
            )}
          </Card>
        </>
      ) : profile && !category ? (
        <Card style={styles.mt12}>
          <EmptyState
            icon="person-outline"
            title="Add your age and gender"
            message="Competitions are grouped by age and gender. We couldn’t find a category for your saved details."
            actionLabel="Open profile settings"
            onAction={() => router.push('/profile-settings')}
          />
        </Card>
      ) : (
        <Card style={styles.mt12}>
          <EmptyState
            icon="trophy-outline"
            title="No active competition yet"
            message="Your category is ready. The competition will appear here when one starts."
          />
        </Card>
      )}

      {/* Performance */}
      <SectionHeader title="Your performance today" />
      <Card>
        {loading ? (
          <>
            <Skeleton height={36} width="45%" />
            <Skeleton height={8} style={styles.mt12} />
          </>
        ) : (
          <>
            <View style={styles.rowBetween}>
              <View>
                <AppText variant="caption" tone="muted">
                  Your steps
                </AppText>
                <AppText variant="metricSm" style={styles.tabular}>
                  {fmt(steps)}
                </AppText>
                <AppText variant="caption" tone="muted">
                  Daily goal {fmt(goal)}
                </AppText>
              </View>
              <View style={styles.streak}>
                <Ionicons name="flame" size={20} color={colors.streak} />
                <AppText variant="metricSm" style={styles.tabular}>
                  {streak}
                </AppText>
                <AppText variant="caption" tone="muted">
                  day streak
                </AppText>
              </View>
            </View>
            <View style={styles.mt12}>
              <ProgressBar
                value={progress / 100}
                color={progress >= 100 ? colors.success : colors.primary}
                accessibilityLabel="Daily walking goal progress"
              />
            </View>
            <AppText variant="caption" tone="muted" style={styles.mt8}>
              {progress}% of today’s walking goal
            </AppText>
          </>
        )}
      </Card>

      {/* Leaderboard */}
      <SectionHeader title={isWardCompetition ? 'Ward leaderboard' : 'Today’s podium'} />
      <Card padded={false}>
        <View style={styles.cardIntro}>
          <AppText variant="caption" tone="muted">
            {competition
              ? isWardCompetition
                ? 'Most active wards, ranked by verified steps and active participants.'
                : 'Top 3, ranked by today’s verified walking results.'
              : 'Verified results appear here once a competition is running.'}
          </AppText>
        </View>

        {leaderboardLoading ? (
          <View style={styles.cardBody}>
            <Skeleton height={44} />
            <Skeleton height={44} style={styles.mt8} />
          </View>
        ) : isWardCompetition ? (
          wardLeaderboard.length === 0 ? (
            <View style={styles.cardBody}>
              <EmptyState
                icon="podium-outline"
                title="No ward results yet"
                message="Ward results appear as verified activity is counted."
              />
            </View>
          ) : (
            wardLeaderboard.slice(0, 3).map((row, index) => (
              <View
                key={`${row.ward_id}-${row.rank}`}
                style={[
                  styles.rankRow,
                  index > 0 && styles.divider,
                  row.ward_id.toString() === profile?.ward_id && styles.rankRowYou,
                ]}
              >
                <View style={[styles.rankBadge, row.rank === 1 && styles.rankBadgeFirst]}>
                  <AppText variant="bodyStrong" style={styles.tabular}>
                    {row.rank}
                  </AppText>
                </View>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" numberOfLines={1}>
                    Ward {row.ward_id}
                    {row.ward_id.toString() === profile?.ward_id ? ' (yours)' : ''}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {fmt(row.active_participants)} active participants
                  </AppText>
                </View>
                <View style={styles.rankSteps}>
                  <AppText variant="bodyStrong" style={styles.tabular}>
                    {fmt(row.verified_steps)}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    verified steps
                  </AppText>
                </View>
              </View>
            ))
          )
        ) : leaderboard.length === 0 ? (
          <View style={styles.cardBody}>
            <EmptyState
              icon="podium-outline"
              title="No verified results yet"
              message={
                competition
                  ? 'Submit today’s walking result to enter the leaderboard.'
                  : 'The podium fills up once a competition starts.'
              }
            />
          </View>
        ) : (
          <>
            {leaderboard.slice(0, 3).map((row, index) => (
              <View
                key={`${row.user_id}-${row.rank}`}
                style={[
                  styles.rankRow,
                  index > 0 && styles.divider,
                  row.user_id === profile?.id && styles.rankRowYou,
                ]}
              >
                <View style={[styles.rankBadge, row.rank === 1 && styles.rankBadgeFirst]}>
                  <AppText variant="bodyStrong" style={styles.tabular}>
                    {row.rank}
                  </AppText>
                </View>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" numberOfLines={1}>
                    {row.user_id === profile?.id ? 'You' : row.full_name || 'Chalega walker'}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {placeLabel(row.rank)}
                  </AppText>
                </View>
                <View style={styles.rankSteps}>
                  <AppText variant="bodyStrong" style={styles.tabular}>
                    {fmt(row.verified_steps)}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    verified steps
                  </AppText>
                </View>
              </View>
            ))}

            {submittedResult ? (
              <View style={[styles.rankRow, styles.divider, styles.yourRank]}>
                <View style={styles.flex}>
                  <AppText variant="overline" tone="primary">
                    Your rank
                  </AppText>
                  <AppText variant="metricSm">
                    {submittedResult.rank ? `#${submittedResult.rank}` : 'Pending'}
                  </AppText>
                </View>
                <View style={styles.rankSteps}>
                  <AppText variant="bodyStrong" style={styles.tabular}>
                    {fmt(submittedResult.verified_steps)}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    verified steps
                  </AppText>
                </View>
              </View>
            ) : null}
          </>
        )}
      </Card>

      {/* Ward championship guide and prize share */}
      {isWardCompetition ? (
        <>
          <SectionHeader title="How the ward championship works" />
          <Card>
            {[
              { n: '1', title: 'Walk regularly', copy: 'Your walking builds your contribution to your ward.' },
              { n: '2', title: 'Submit verified results', copy: 'Unverified claims never decide the ward ranking.' },
              {
                n: '3',
                title: 'Prizes follow the final result',
                copy: 'If your ward wins a prize, your share appears here once it is calculated.',
              },
            ].map((step, index) => (
              <View key={step.n} style={[styles.row, index > 0 && styles.mt12]}>
                <View style={styles.stepNumber}>
                  <AppText variant="caption" tone="primary" style={styles.bold}>
                    {step.n}
                  </AppText>
                </View>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{step.title}</AppText>
                  <AppText variant="caption" tone="muted">
                    {step.copy}
                  </AppText>
                </View>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {isWardCompetition && wardPrizeDistribution ? (
        <Card style={styles.mt12}>
          <View style={styles.row}>
            <IconBadge name="gift" tone="points" />
            <View style={styles.flex}>
              <AppText variant="overline" tone="points">
                Your ward prize share
              </AppText>
              <AppText variant="subheading">
                {fmt(wardPrizeDistribution.points_amount)} Chalega Points
              </AppText>
              <AppText variant="caption" tone="muted">
                {wardPrizeDistribution.status === 'issued'
                  ? 'Added to your Chalega Points wallet.'
                  : wardPrizeDistribution.status === 'pending'
                    ? 'Your ward qualified for a prize. Your share is being processed.'
                    : 'This ward prize distribution was cancelled.'}
              </AppText>
            </View>
          </View>
        </Card>
      ) : null}

      {/* Rewards and fairness */}
      <Card padded={false} style={styles.mt24}>
        <ListRow
          icon="gift"
          tone="points"
          title="Win Chalega Points"
          subtitle="Winners earn points to redeem for eligible rewards"
          onPress={() => router.push('/rewards')}
        />
        <ListRow
          divider
          icon="shield-checkmark"
          tone="primary"
          title="Verified walking comes first"
          subtitle="Rankings use verified results and published rules, never unverified claims"
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt24: { marginTop: space.xxl },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    backgroundColor: palette.midnight3,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: palette.limeBright,
  },
  liveDotIdle: { backgroundColor: palette.ink3 },
  prizeRow: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.lg,
  },
  prize: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: palette.midnight3,
  },
  streak: { alignItems: 'center' },
  cardIntro: { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm },
  cardBody: { padding: space.lg },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  rankRowYou: { backgroundColor: tones.primary.bg },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rankBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tones.neutral.bg,
  },
  rankBadgeFirst: { backgroundColor: tones.streak.bg },
  rankSteps: { alignItems: 'flex-end' },
  yourRank: { backgroundColor: tones.primary.bg },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tones.primary.bg,
  },
});
