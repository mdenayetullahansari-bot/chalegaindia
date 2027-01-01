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
  colors,
  palette,
  radius,
  space,
  tones,
} from '@/ui';
import { stepStreakFromRows } from '@/lib/stepStreak';
import { supabase } from '@/lib/supabase';
import { getStrings, useT } from '@/lib/i18n';

/** Text for alerts shown from handlers, read when they show. */
const cp = () => getStrings().competitions;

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
  auto_enrol?: boolean | null;
  min_total_steps?: number | null;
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
  const t = useT();
  const w = t.competitions;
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

        // The last 30 days, like Home, so the streak uses the same rule
        // (src/lib/stepStreak.ts).
        const { data: stepRows, error: stepsError } = await supabase
          .from('daily_steps')
          .select('step_date, steps')
          .eq('user_id', user.id)
          .gte('step_date', getIndiaDateKey(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)))
          .lte('step_date', todayKey);

        if (stepsError) {
          throw stepsError;
        }

        const todaySteps = (stepRows ?? []).find((row) => row.step_date === todayKey);

        if (mounted && todaySteps && typeof todaySteps.steps === 'number') {
          setSteps(Math.max(0, todaySteps.steps));
        }

        if (mounted) {
          setStreak(stepStreakFromRows(stepRows ?? [], todayKey).days);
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
            'id, name, competition_type, scope, status, scoring_method, starts_at, ends_at, first_place_points, second_place_points, third_place_points, rules_version, category_id, auto_enrol, min_total_steps'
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

    const d = new Date(competition.ends_at);
    if (Number.isNaN(d.getTime())) return '';
    return t.dates.shortDayTime(
      d.getDate(),
      t.dates.monthsShort[d.getMonth()],
      t.dates.time(d.getHours(), d.getMinutes())
    );
  }, [competition, t]);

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
        Alert.alert(cp().signInTitle, cp().signInJoin);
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
        cp().joinedTitle,
        isWardCompetition
          ? cp().joinedWard(competition.name)
          : cp().joinedPodium(competition.name)
      );
    } catch (error) {
      console.log('[COMPETITIONS] Join error:', error);
      Alert.alert(cp().joinFailedTitle, cp().joinFailedBody);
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
        Alert.alert(cp().signInTitle, cp().signInSubmit);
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
        data.already_submitted ? cp().alreadySubmitted : cp().resultSubmitted,
        data.message ||
          cp().submittedBody
      );
    } catch (error) {
      console.log('[COMPETITIONS] Result submit error:', error);
      Alert.alert(cp().submitFailedTitle, cp().submitFailedBody);
    } finally {
      setSubmittingResult(false);
    }
  };

  const displayCategory = category?.label || w.categoryFallback;
  const isWardCompetition =
    competition?.category_id === null && competition?.scope === 'global';


  /* ---------------------------------------------------------------- */
  /* UI — presentation only. Loading, join, result submission and     */
  /* leaderboard logic above is unchanged.                            */
  /* ---------------------------------------------------------------- */

  const goBack = () =>
    router.replace(from === 'more' ? '/more' : from === 'walk' ? '/walking' : '/');

  const fmt = (n: number) => n.toLocaleString('en-IN');
  const placeLabel = w.place;
  const statusLabel = competition ? w.live : loading ? w.checking : w.notLive;

  const prizes = competition
    ? [
        { place: w.places[0], points: competition.first_place_points },
        { place: w.places[1], points: competition.second_place_points },
        { place: w.places[2], points: competition.third_place_points },
      ]
    : [];

  return (
    <Screen
      edges={['top', 'bottom']}
      header={
        <ScreenHeader
          title={w.title}
          subtitle={w.tagline}
          onBack={goBack}
        />
      }
    >
      {/* Hero */}
      <Card variant="hero">
        <View style={styles.rowBetween}>
          <AppText variant="overline" tone="onDarkMuted">
            {competition?.competition_type === 'daily'
              ? w.daily
              : w.walking}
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
          {competition ? competition.name : w.tagline}
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt8}>
          {competition
            ? isWardCompetition
              ? w.wardBody
              : w.categoryBody(displayCategory)
            : w.introBody}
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
                  {w.points}
                </AppText>
              </View>
            ))}
          </View>
        ) : (
          <AppText variant="caption" tone="onDarkMuted" style={styles.mt12}>
            {w.top3}
          </AppText>
        )}

        {competition ? (
          <AppText variant="caption" tone="onDarkMuted" style={styles.mt12}>
            {w.ends(formattedEndTime)}
          </AppText>
        ) : null}
      </Card>

      {/* Competition state */}
      {loading ? (
        <Card style={styles.mt12}>
          <LoadingState label={w.loading} />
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
                    ? w.ward(profile.ward_id)
                    : w.noWard
                  : displayCategory
              }
              subtitle={
                isWardCompetition
                  ? w.yourWard
                  : w.yourCategory
              }
              trailing={
                <Ionicons name="checkmark-circle" size={22} color={colors.success} />
              }
            />
          </Card>

          {competition.auto_enrol ? (
            <Card style={styles.mt12}>
              <View style={styles.row}>
                <IconBadge name="checkmark-circle" tone="success" />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{w.autoIn}</AppText>
                  <AppText variant="caption" tone="muted">
                    {w.autoInBody}
                  </AppText>
                  {competition.min_total_steps ? (
                    <AppText variant="caption" style={styles.mt12}>
                      {w.minToWin(fmt(competition.min_total_steps))}
                    </AppText>
                  ) : null}
                </View>
              </View>
            </Card>
          ) : (
          <Card style={styles.mt12}>
            <Button
              label={joined ? w.joined : w.join}
              icon={joined ? 'checkmark-circle' : 'trophy'}
              variant={joined ? 'secondary' : 'primary'}
              loading={joining}
              disabled={joined}
              fullWidth
              onPress={handleJoin}
            />

            {joined && !submittedResult ? (
              <Button
                label={w.submit}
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
                      ? w.verifiedResult
                      : submittedResult.status === 'disqualified'
                        ? w.disqualified
                        : w.submitted}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {w.resultSteps(
                      fmt(submittedResult.verified_steps),
                      submittedResult.status === 'qualified'
                    )}
                  </AppText>
                </View>
              </View>
            ) : (
              <AppText variant="caption" tone="muted" style={styles.mt12}>
                {w.joinHint}
              </AppText>
            )}
          </Card>
          )}
        </>
      ) : profile && !category ? (
        <Card style={styles.mt12}>
          <EmptyState
            icon="person-outline"
            title={w.noCategoryTitle}
            message={w.noCategoryBody}
            actionLabel={w.openSettings}
            onAction={() => router.push('/profile-settings')}
          />
        </Card>
      ) : (
        <Card style={styles.mt12}>
          <EmptyState
            icon="trophy-outline"
            title={w.noneTitle}
            message={w.noneBody}
          />
        </Card>
      )}

      {/* Performance */}
      <SectionHeader title={w.performance} />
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
                  {w.yourSteps}
                </AppText>
                <AppText variant="metricSm" style={styles.tabular}>
                  {fmt(steps)}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {w.dailyGoal(fmt(goal))}
                </AppText>
              </View>
              <View style={styles.streak}>
                <Ionicons name="flame" size={20} color={colors.streak} />
                <AppText variant="metricSm" style={styles.tabular}>
                  {streak}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {w.dayStreak}
                </AppText>
              </View>
            </View>
            <View style={styles.mt12}>
              <ProgressBar
                value={progress / 100}
                color={progress >= 100 ? colors.success : colors.primary}
                accessibilityLabel={w.goalProgress}
              />
            </View>
            <AppText variant="caption" tone="muted" style={styles.mt8}>
              {w.percentOfGoal(progress)}
            </AppText>
          </>
        )}
      </Card>

      {/* Leaderboard */}
      <SectionHeader title={isWardCompetition ? w.wardBoard : w.podium} />
      <Card padded={false}>
        <View style={styles.cardIntro}>
          <AppText variant="caption" tone="muted">
            {competition
              ? isWardCompetition
                ? w.wardBoardIntro
                : w.podiumIntro
              : w.boardIdle}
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
                title={w.noWardResultsTitle}
                message={w.noWardResultsBody}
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
                    {w.ward(row.ward_id)}
                    {row.ward_id.toString() === profile?.ward_id ? w.yours : ''}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {w.activeParticipants(fmt(row.active_participants))}
                  </AppText>
                </View>
                <View style={styles.rankSteps}>
                  <AppText variant="bodyStrong" style={styles.tabular}>
                    {fmt(row.verified_steps)}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {w.verifiedSteps}
                  </AppText>
                </View>
              </View>
            ))
          )
        ) : leaderboard.length === 0 ? (
          <View style={styles.cardBody}>
            <EmptyState
              icon="podium-outline"
              title={w.noResultsTitle}
              message={
                competition
                  ? w.noResultsSubmit
                  : w.noResultsIdle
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
                    {row.user_id === profile?.id ? w.you : row.full_name || w.walker}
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
                    {w.verifiedSteps}
                  </AppText>
                </View>
              </View>
            ))}

            {submittedResult ? (
              <View style={[styles.rankRow, styles.divider, styles.yourRank]}>
                <View style={styles.flex}>
                  <AppText variant="overline" tone="primary">
                    {w.yourRank}
                  </AppText>
                  <AppText variant="metricSm">
                    {submittedResult.rank ? `#${submittedResult.rank}` : w.pending}
                  </AppText>
                </View>
                <View style={styles.rankSteps}>
                  <AppText variant="bodyStrong" style={styles.tabular}>
                    {fmt(submittedResult.verified_steps)}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {w.verifiedSteps}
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
          <SectionHeader title={w.howTitle} />
          <Card>
            {w.how.map((item, i) => ({ n: String(i + 1), ...item })).map((step, index) => (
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
                {w.prizeShare}
              </AppText>
              <AppText variant="subheading">
                {w.prizePoints(fmt(wardPrizeDistribution.points_amount))}
              </AppText>
              <AppText variant="caption" tone="muted">
                {wardPrizeDistribution.status === 'issued'
                  ? w.prizeIssued
                  : wardPrizeDistribution.status === 'pending'
                    ? w.prizePending
                    : w.prizeCancelled}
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
          title={w.winTitle}
          subtitle={w.winSub}
          onPress={() => router.push('/rewards')}
        />
        <ListRow
          divider
          icon="shield-checkmark"
          tone="primary"
          title={w.fairTitle}
          subtitle={w.fairSub}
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
