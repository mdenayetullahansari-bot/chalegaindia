/**
 * My Para: everything you do with your neighbourhood, in one tab.
 * The Maidan Walk Challenge first, then fair leaderboards, friends, causes,
 * walk groups, events and ward competitions.
 */
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';

import { FEATURES } from '@/lib/features';
import { useT } from '@/lib/i18n';
import { listChallengeTeams } from '@/services/maidanService';
import { getMyWardId } from '@/services/skillsService';
import { WardAmbassadorCard } from '@/components/ambassador/WardWalk';
import { AppText, Card, ListRow, Screen, SectionHeader, colors, radius, space, type IconName, type Tone } from '@/ui';
import Ionicons from '@expo/vector-icons/Ionicons';

type Row = { icon: IconName; tone: Tone; title: string; sub: string; path: Href; show?: boolean };

export default function ParaScreen() {
  const router = useRouter();
  const t = useT();
  const w = t.para;
  const [teamLine, setTeamLine] = useState('');
  const [ward, setWard] = useState<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      listChallengeTeams()
        .then((teams) => {
          const mine = teams.find((x) => x.isMyTeam);
          setTeamLine(mine ? w.onTeam(mine.placeName) : teams.length ? w.pickTeam : '');
        })
        .catch(() => setTeamLine(''));
      getMyWardId()
        .then(setWard)
        .catch(() => setWard(null));
    }, [w]),
  );

  const compete: Row[] = [
    { icon: 'podium', tone: 'success', title: t.more.fairScore, sub: t.more.fairScoreSub, path: '/fair-score' },
    { icon: 'map', tone: 'primary', title: t.more.wardVsWard, sub: t.more.wardVsWardSub, path: '/ward-vs-ward' },
    { icon: 'trophy-outline', tone: 'streak', title: t.more.maidanLegends, sub: t.more.maidanLegendsSub, path: '/maidan-legends' },
    { icon: 'trophy', tone: 'streak', title: t.more.competitions, sub: t.more.competitionsSub, path: '/competitions?from=more' },
  ];
  const together: Row[] = [
    { icon: 'sparkles', tone: 'streak', title: t.more.festivalWalks, sub: t.more.festivalWalksSub, path: '/festival-walks' },
    { icon: 'sunny', tone: 'points', title: t.more.communityDay, sub: t.more.communityDaySub, path: '/community-day' },
    { icon: 'business', tone: 'points', title: t.more.groups, sub: t.more.groupsSub, path: '/groups' },
    { icon: 'people', tone: 'primary', title: t.more.friends, sub: t.more.friendsSub, path: '/friends' },
    { icon: 'walk', tone: 'success', title: t.more.walkGroups, sub: t.more.walkGroupsSub, path: '/walk-groups', show: FEATURES.walkGroups },
    { icon: 'calendar', tone: 'info', title: t.more.events, sub: t.more.eventsSub, path: '/events', show: FEATURES.communityEvents },
    { icon: 'heart', tone: 'success', title: t.more.causes, sub: t.more.causesSub, path: '/causes' },
    { icon: 'swap-horizontal', tone: 'points', title: t.more.bodol, sub: t.more.bodolSub, path: '/bodol' },
  ];

  const list = (rows: Row[]) => (
    <Card padded={false}>
      {rows
        .filter((r) => r.show !== false)
        .map((r, i) => (
          <ListRow key={r.title} divider={i > 0} icon={r.icon} tone={r.tone} title={r.title} subtitle={r.sub} onPress={() => router.push(r.path)} />
        ))}
    </Card>
  );

  return (
    <Screen>
      <AppText variant="overline" tone="primary">
        Chalega Kolkata
      </AppText>
      <AppText variant="title" accessibilityRole="header" style={styles.title}>
        {w.title}
      </AppText>
      <AppText tone="muted" style={styles.intro}>
        {w.intro}
      </AppText>

      <WardAmbassadorCard ward={ward} />

      <Card variant="hero" onPress={() => router.push('/maidan-challenge')} accessibilityLabel={t.more.maidanChallenge} style={styles.hero}>
        <View style={styles.heroRow}>
          <View style={styles.flex}>
            <AppText variant="overline" tone="onDarkMuted">
              {w.challengeDates}
            </AppText>
            <AppText variant="subheading" tone="onDark">
              {t.more.maidanChallenge}
            </AppText>
            <AppText tone="onDarkMuted">{teamLine || w.challengeSub}</AppText>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textOnDarkMuted} />
        </View>
      </Card>

      <SectionHeader title={w.compete} />
      {list(compete)}
      <SectionHeader title={w.together} />
      {list(together)}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  title: { marginTop: 4 },
  intro: { marginTop: space.xs, marginBottom: space.lg },
  hero: { padding: space.lg, borderRadius: radius.xl },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
