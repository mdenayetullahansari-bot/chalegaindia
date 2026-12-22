/**
 * Maidan Walk Challenge: residents join the team of the maidan nearest home.
 * Every step counts, all week. Teams are ranked by average daily steps per
 * member, so a small team can beat a big one; a team needs 5 members.
 */
import React, { useCallback, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { getStrings, useT } from '@/lib/i18n';
import { joinMaidanTeam, listChallengeTeams, type ChallengeTeam } from '@/services/maidanService';
import { AppText, Button, Card, EmptyState, ErrorState, LoadingState, Screen, ScreenHeader, StatusPill, colors, radius, space } from '@/ui';

const mc = () => getStrings().maidanChallenge;

function tell(message: string) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert(mc().title, message);
}

/** Days from today (local) to a YYYY-MM-DD date; negative once it has passed. */
function daysUntil(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const target = new Date(y, m - 1, d).getTime();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today.getTime()) / 86400000);
}

export default function MaidanChallengeScreen() {
  const router = useRouter();
  const t = useT();
  const w = t.maidanChallenge;
  const [teams, setTeams] = useState<ChallengeTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [joining, setJoining] = useState('');

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setTeams(await listChallengeTeams());
    } catch (e) {
      console.warn('[MAIDAN CHALLENGE] Load failed:', e);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const join = async (team: ChallengeTeam) => {
    try {
      setJoining(team.placeId);
      await joinMaidanTeam(team.challengeId, team.placeId);
      await load();
    } catch (e) {
      console.warn('[MAIDAN CHALLENGE] Join failed:', e);
      const msg = e instanceof Error ? e.message : '';
      tell(msg.includes('only before') ? w.cannotMove : w.joinFailed);
    } finally {
      setJoining('');
    }
  };

  const header = <ScreenHeader title={w.title} fallbackHref="/walking" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (failed) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={w.errorTitle} message={w.errorBody} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const first = teams[0];
  if (!first) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card padded={false}>
          <EmptyState icon="leaf-outline" title={w.emptyTitle} message={w.emptyBody} />
        </Card>
      </Screen>
    );
  }

  const fmt = (n: number) => n.toLocaleString('en-IN');
  const toStart = daysUntil(first.startsOn);
  const toEnd = daysUntil(first.endsOn);
  const status = toStart > 0 ? w.startsIn(toStart) : toEnd >= 0 ? w.daysLeft(toEnd + 1) : w.ended;
  const mine = teams.find((x) => x.isMyTeam);
  const started = toStart <= 0;

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card variant="hero" style={styles.hero}>
        <AppText variant="overline" tone="onDarkMuted">
          {status}
        </AppText>
        <AppText variant="title" tone="onDark">
          {first.title}
        </AppText>
        <AppText tone="onDarkMuted">
          {mine
            ? started
              ? w.myTeamLine(mine.placeName, fmt(mine.mySteps ?? 0))
              : w.myTeamBefore(mine.placeName)
            : w.pickTeam}
        </AppText>
      </Card>

      <Card variant="muted" style={styles.rules}>
        <AppText variant="bodyStrong">{w.rulesTitle}</AppText>
        {w.rules.map((line) => (
          <AppText key={line} variant="caption" tone="muted">
            • {line}
          </AppText>
        ))}
      </Card>

      <View style={styles.list}>
        {teams.map((team) => (
          <Card key={team.placeId} style={team.isMyTeam ? [styles.card, styles.mine] : styles.card}>
            <View style={styles.head}>
              <View style={styles.rankBox}>
                {team.rank === 1 && started ? (
                  <Ionicons name="trophy" size={20} color={colors.streak} />
                ) : (
                  <AppText variant="bodyStrong">{team.rank ?? '–'}</AppText>
                )}
              </View>
              <View style={styles.flex}>
                <AppText variant="subheading">{team.placeName}</AppText>
                <AppText variant="caption" tone="muted">
                  {w.members(team.members)}
                  {team.members < 5 ? ` · ${w.needMembers(5 - team.members)}` : ''}
                </AppText>
              </View>
              {team.isMyTeam ? <StatusPill label={w.yourTeam} tone="primary" icon="checkmark" /> : null}
            </View>
            {started ? (
              <AppText variant="bodyStrong">
                {w.average(fmt(team.averageDailySteps))}
              </AppText>
            ) : null}
            {!team.isMyTeam && toEnd >= 0 && (!mine || !started) ? (
              <Button
                label={mine ? w.moveHere : w.join}
                size="sm"
                variant={mine ? 'secondary' : 'primary'}
                loading={joining === team.placeId}
                disabled={!!joining}
                onPress={() => join(team)}
              />
            ) : null}
          </Card>
        ))}
      </View>

      <Button label={w.recordWalk} icon="navigate" variant="secondary" fullWidth onPress={() => router.push('/record-walk')} style={styles.mt16} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { padding: space.xl, borderRadius: radius.xl, gap: space.xs },
  rules: { marginTop: space.md, gap: space.xs },
  list: { gap: space.md, marginTop: space.lg },
  card: { gap: space.sm },
  mine: { borderColor: colors.primary, borderWidth: 2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rankBox: { width: 28, alignItems: 'center' },
  mt16: { marginTop: space.lg },
});
