import React, { useCallback, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import {
  AppText,
  Card,
  EmptyState,
  ErrorState,
  ListRow,
  LoadingState,
  ProgressBar,
  Screen,
  ScreenHeader,
  SectionHeader,
  Stat,
  StatusPill,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

type Profile = {
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  area: string | null;
  daily_step_goal: number | null;
  points: number | null;
  ward_id: number | null;
};

const DEFAULT_GOAL = 4000;

const toDateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function ProfileScreen() {
  const router = useRouter();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [isGuest, setIsGuest] = useState(false);
  const [points, setPoints] = useState(0);
  const [steps, setSteps] = useState(0);
  const [streak, setStreak] = useState(0);
  const [wardNumber, setWardNumber] = useState<number | null>(null);

  const loadProfile = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(false);

      const {
        data: { session },
      } = await supabase.auth.getSession();

      const user = session?.user ?? null;

      if (!user) {
        setSignedIn(false);
        setProfile(null);
        return;
      }

      setSignedIn(true);
      setIsGuest(Boolean(user.is_anonymous));

      const today = new Date();
      const start = new Date();
      start.setDate(today.getDate() - 31);

      const [{ data, error }, { data: stepRows, error: stepsError }] = await Promise.all([
        supabase
          .from('profiles')
          .select('full_name, username, avatar_url, area, daily_step_goal, points, ward_id')
          .eq('id', user.id)
          .maybeSingle(),
        // Same source and streak rule as Home and Walk.
        supabase
          .from('daily_steps')
          .select('step_date, steps')
          .eq('user_id', user.id)
          .gte('step_date', toDateKey(start))
          .lte('step_date', toDateKey(today)),
      ]);

      if (error) throw error;
      if (stepsError) throw stepsError;

      if (data) {
        setProfile(data);
        setPoints(Math.max(0, Math.round(Number(data.points) || 0)));

        // profiles.ward_id references kmc_wards.ward_id (the table key);
        // show the official ward_number rather than assuming they match.
        setWardNumber(null);
        if (data.ward_id) {
          const { data: ward, error: wardError } = await supabase
            .from('kmc_wards')
            .select('ward_number')
            .eq('ward_id', data.ward_id)
            .maybeSingle();
          if (wardError) {
            console.warn('[PROFILE] Ward lookup error:', wardError.message);
          } else if (typeof ward?.ward_number === 'number') {
            setWardNumber(ward.ward_number);
          }
        }
      } else {
        setProfile({
          full_name: user.user_metadata?.full_name ?? null,
          username: null,
          avatar_url: user.user_metadata?.avatar_url ?? null,
          area: null,
          daily_step_goal: null,
          points: 0,
          ward_id: null,
        });
        setPoints(0);
      }

      const byDate = new Map<string, number>();
      for (const row of stepRows ?? []) {
        byDate.set(row.step_date, Math.max(0, Number(row.steps) || 0));
      }
      setSteps(byDate.get(toDateKey(today)) ?? 0);

      let run = 0;
      const cursor = new Date();
      while ((byDate.get(toDateKey(cursor)) ?? 0) > 0) {
        run += 1;
        cursor.setDate(cursor.getDate() - 1);
      }
      setStreak(run);
    } catch (error) {
      console.warn('[PROFILE] Profile load error:', error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadProfile();
    }, [loadProfile]),
  );

  const displayName = profile?.full_name?.trim() || profile?.username?.trim() || (isGuest ? 'Guest explorer' : 'Chalega Member');
  const username = profile?.username ? `@${profile.username.replace(/^@/, '')}` : null;
  // Fall back to ward_id if the lookup failed (they are seeded equal today).
  const wardLabel = profile?.ward_id ? `KMC Ward ${wardNumber ?? profile.ward_id}` : null;
  const goal = profile?.daily_step_goal && profile.daily_step_goal > 0 ? profile.daily_step_goal : DEFAULT_GOAL;
  const progress = Math.min(1, steps / Math.max(goal, 1));

  const header = (
    <ScreenHeader
      title="My profile"
      fallbackHref="/more"
      right={
        signedIn ? (
          <Card
            onPress={() => router.push('/profile-settings')}
            accessibilityLabel="Edit profile"
            padded={false}
            style={styles.editBtn}
          >
            <Ionicons name="create-outline" size={20} color={colors.text} />
          </Card>
        ) : null
      }
    />
  );

  if (loading && !profile) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your profile…" />
      </Screen>
    );
  }

  if (!signedIn) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title="Create your Chalega profile"
            message="Join Chalega to save your progress, choose your KMC ward and build your healthy journey."
            actionLabel="Create free account"
            onAction={() => router.replace('/auth')}
          />
        </Card>
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState
            title="We couldn’t load your profile"
            message="Check your connection and try again."
            onRetry={loadProfile}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      {/* Identity */}
      <View style={styles.identity}>
        {profile?.avatar_url ? (
          <Image source={{ uri: profile.avatar_url }} style={styles.avatar} accessibilityLabel={displayName} />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback]}>
            <AppText variant="title" tone="onDark">
              {displayName.charAt(0).toUpperCase()}
            </AppText>
          </View>
        )}
        <AppText variant="title" align="center" style={styles.mt12} accessibilityRole="header">
          {displayName}
        </AppText>
        {username ? (
          <AppText tone="muted" align="center">
            {username}
          </AppText>
        ) : null}
        <View style={styles.pills}>
          <StatusPill
            icon="location-outline"
            tone={wardLabel ? 'success' : 'neutral'}
            label={wardLabel ?? 'Ward not set'}
          />
          {profile?.area ? <StatusPill icon="home-outline" label={profile.area} /> : null}
        </View>
      </View>

      {/* Stats */}
      <View style={styles.statRow}>
        <Stat
          label="Points"
          icon="star"
          tone="points"
          value={points.toLocaleString('en-IN')}
          onPress={() => router.push('/rewards')}
        />
        <Stat label="Streak" icon="flame" tone="streak" value={String(streak)} hint={streak === 1 ? 'day' : 'days'} />
        <Stat
          label="Steps"
          icon="walk"
          tone="primary"
          value={steps.toLocaleString('en-IN')}
          hint="today"
          onPress={() => router.push('/walking')}
        />
      </View>

      {/* Today's goal */}
      <Card style={styles.mt12} onPress={() => router.push('/walking')} accessibilityLabel="Open Walk">
        <View style={styles.rowBetween}>
          <View>
            <AppText variant="overline" tone="muted">
              Today’s walking goal
            </AppText>
            <AppText variant="subheading" style={styles.tabular}>
              {steps.toLocaleString('en-IN')} / {goal.toLocaleString('en-IN')} steps
            </AppText>
          </View>
          <AppText variant="bodyStrong" tone="primary">
            {Math.round(progress * 100)}%
          </AppText>
        </View>
        <View style={styles.mt12}>
          <ProgressBar value={progress} color={progress >= 1 ? colors.success : colors.primary} />
        </View>
      </Card>

      {/* Community */}
      <SectionHeader title="Your community" />
      <Card variant="hero" onPress={() => router.push('/kmc-ward')} accessibilityLabel="Open My KMC Ward">
        <View style={styles.row}>
          <View style={styles.wardIcon}>
            <Ionicons name="business" size={22} color={palette.midnight} />
          </View>
          <View style={styles.flex}>
            <AppText variant="overline" tone="onDarkMuted">
              Kolkata Municipal Corporation
            </AppText>
            <AppText variant="subheading" tone="onDark">
              {wardLabel ?? 'Find your ward'}
            </AppText>
            <AppText variant="caption" tone="onDarkMuted">
              Connect with local activity in your ward.
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={palette.onDark2} />
        </View>
      </Card>

      {/* Journey */}
      <SectionHeader title="My journey" />
      <Card padded={false}>
        <ListRow icon="walk" tone="primary" title="Walking" subtitle={`${steps.toLocaleString('en-IN')} steps today`} onPress={() => router.push('/walking')} />
        <ListRow divider icon="heart" tone="danger" title="Health" subtitle="Your daily wellness" onPress={() => router.push('/explore')} />
        <ListRow divider icon="flag" tone="primary" title="Missions" subtitle="Build better habits" onPress={() => router.push('/missions')} />
        <ListRow divider icon="gift" tone="points" title="Rewards" subtitle="Use your points" onPress={() => router.push('/rewards')} />
        <ListRow divider icon="people" tone="success" title="Refer & grow" subtitle="Invite friends and family to join" onPress={() => router.push('/referral')} />
      </Card>

      <Card padded={false} style={styles.mt12}>
        <ListRow
          icon="settings-outline"
          tone="neutral"
          title="Profile settings"
          subtitle="Name, username, age, area and daily goal"
          onPress={() => router.push('/profile-settings')}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  mt12: { marginTop: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  editBtn: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  identity: { alignItems: 'center', paddingVertical: space.lg },
  avatar: { width: 88, height: 88, borderRadius: 44 },
  avatarFallback: { backgroundColor: colors.hero, alignItems: 'center', justifyContent: 'center' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm, marginTop: space.md },
  statRow: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  wardIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: palette.limeBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
