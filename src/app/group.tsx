/**
 * One group: share its join code, pick your team, and see the leaderboards of
 * its challenges (people and teams). Organisers create challenges here.
 */
import React, { useCallback, useState } from 'react';
import { Alert, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';

import { getStrings, useT } from '@/lib/i18n';
import {
  createGroupChallenge,
  getGroupBoard,
  joinGroup,
  leaveGroup,
  listGroupChallenges,
  listMyGroups,
  type BoardRow,
  type GroupChallenge,
  type WalkGroup,
} from '@/services/groupChallengeService';
import { AppText, Button, Card, EmptyState, ErrorState, LoadingState, Screen, ScreenHeader, TextField, colors, radius, space } from '@/ui';

const gw = () => getStrings().groups;

function tell(message: string) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert(gw().title, message);
}

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export default function GroupScreen() {
  const router = useRouter();
  const t = useT();
  const w = t.groups;
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [group, setGroup] = useState<WalkGroup | null>(null);
  const [challenges, setChallenges] = useState<GroupChallenge[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [board, setBoard] = useState<BoardRow[]>([]);
  const [view, setView] = useState<'person' | 'team'>('person');
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [busy, setBusy] = useState(false);

  const loadBoard = useCallback(async (challengeId: string) => {
    setSelected(challengeId);
    try {
      setBoard(await getGroupBoard(challengeId));
    } catch {
      setBoard([]);
    }
  }, []);

  const load = useCallback(async () => {
    if (!id) return;
    setFailed(false);
    try {
      const mine = (await listMyGroups()).find((g) => g.id === id) ?? null;
      setGroup(mine);
      if (mine) {
        const list = await listGroupChallenges(mine.id);
        setChallenges(list);
        if (list[0]) await loadBoard(list[0].id);
      }
    } catch (e) {
      console.warn('[GROUP] Load failed:', e);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [id, loadBoard]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const share = () => {
    if (!group) return;
    Share.share({ message: gw().shareMessage(group.name, group.joinCode) }).catch(() => undefined);
  };

  const pickTeam = async (team: string) => {
    if (!group) return;
    try {
      setBusy(true);
      await joinGroup(group.joinCode, team);
      await load();
    } catch {
      tell(gw().joinFailed);
    } finally {
      setBusy(false);
    }
  };

  const createChallenge = async () => {
    if (!group) return;
    if (title.trim().length < 2) return tell(gw().titleNeeded);
    if (!isDate(startsOn.trim()) || !isDate(endsOn.trim()) || endsOn.trim() < startsOn.trim()) return tell(gw().dateError);
    try {
      setBusy(true);
      const newId = await createGroupChallenge(group.id, title.trim(), startsOn.trim(), endsOn.trim());
      setCreating(false);
      setTitle('');
      setStartsOn('');
      setEndsOn('');
      await load();
      await loadBoard(newId);
    } catch (e) {
      console.warn('[GROUP] Create challenge failed:', e);
      tell(gw().challengeFailed);
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (!group) return;
    try {
      await leaveGroup(group.id);
      router.replace('/groups');
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      tell(msg.includes('organiser') ? gw().ownerCannotLeave : gw().leaveFailed);
    }
  };

  const header = <ScreenHeader title={group?.name ?? w.title} fallbackHref="/groups" />;
  const fmt = (n: number) => n.toLocaleString('en-IN');

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (failed || !group) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={w.errorTitle} message={w.errorBody} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const rows = board.filter((r) => r.kind === view);
  const current = challenges.find((c) => c.id === selected);

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card style={styles.gap}>
        <AppText variant="overline" tone="muted">
          {w.joinCodeLabel}
        </AppText>
        <AppText variant="metric" selectable style={styles.code}>
          {group.joinCode}
        </AppText>
        <AppText variant="caption" tone="muted">
          {w.membersLine(group.members)}
        </AppText>
        <Button label={w.share} icon="share-social" onPress={share} />
      </Card>

      {group.teams.length > 0 ? (
        <Card style={[styles.gap, styles.mt16]}>
          <AppText variant="bodyStrong">{group.myTeam ? w.yourTeam(group.myTeam) : w.pickTeam}</AppText>
          <View style={styles.chips}>
            {group.teams.map((tm) => (
              <Pressable
                key={tm}
                onPress={() => pickTeam(tm)}
                disabled={busy}
                accessibilityRole="radio"
                accessibilityState={{ selected: group.myTeam === tm }}
                style={[styles.chip, group.myTeam === tm && styles.chipOn]}
              >
                <AppText variant="caption" tone={group.myTeam === tm ? 'primary' : 'muted'}>
                  {tm}
                </AppText>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : null}

      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {w.challenges}
      </AppText>

      {group.isOrganiser ? (
        creating ? (
          <Card style={styles.gap}>
            <TextField label={w.challengeTitle} value={title} onChangeText={setTitle} maxLength={80} placeholder={w.challengePlaceholder} />
            <View style={styles.pair}>
              <View style={styles.flex}>
                <TextField label={w.startsLabel} value={startsOn} onChangeText={setStartsOn} maxLength={10} placeholder="2027-01-24" />
              </View>
              <View style={styles.flex}>
                <TextField label={w.endsLabel} value={endsOn} onChangeText={setEndsOn} maxLength={10} placeholder="2027-02-21" />
              </View>
            </View>
            <Button label={w.createChallenge} icon="checkmark" loading={busy} onPress={createChallenge} />
            <Button label={w.back} variant="secondary" disabled={busy} onPress={() => setCreating(false)} />
          </Card>
        ) : (
          <Button label={w.newChallenge} icon="add" variant="secondary" fullWidth onPress={() => setCreating(true)} />
        )
      ) : null}

      {challenges.length === 0 ? (
        <Card padded={false} style={styles.mt16}>
          <EmptyState icon="trophy-outline" title={w.noChallenges} message={group.isOrganiser ? w.noChallengesOrganiser : w.noChallengesMember} />
        </Card>
      ) : (
        <>
          <View style={[styles.chips, styles.mt16]}>
            {challenges.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => loadBoard(c.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: selected === c.id }}
                style={[styles.chip, selected === c.id && styles.chipOn]}
              >
                <AppText variant="caption" tone={selected === c.id ? 'primary' : 'muted'}>
                  {c.title}
                </AppText>
              </Pressable>
            ))}
          </View>
          {current ? (
            <AppText variant="caption" tone="muted" style={styles.mt8}>
              {w.dates(current.startsOn, current.endsOn)}
            </AppText>
          ) : null}
          {group.teams.length > 0 ? (
            <View style={[styles.chips, styles.mt8]}>
              {(['person', 'team'] as const).map((v) => (
                <Pressable key={v} onPress={() => setView(v)} style={[styles.chip, view === v && styles.chipOn]} accessibilityRole="tab">
                  <AppText variant="caption" tone={view === v ? 'primary' : 'muted'}>
                    {v === 'person' ? w.people : w.teams}
                  </AppText>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Card padded={false} style={styles.mt8}>
            {rows.length === 0 ? (
              <EmptyState icon="walk-outline" title={w.noSteps} message={w.noStepsBody} />
            ) : (
              rows.map((r, i) => (
                <View key={`${r.kind}-${r.rank}-${r.label}`} style={[styles.row, i > 0 && styles.divider, r.isMe && styles.me]}>
                  <AppText variant="bodyStrong" style={styles.rank}>
                    {r.rank}
                  </AppText>
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {r.label}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {r.kind === 'team' ? w.teamLine(r.members, fmt(r.averageDaily)) : r.team ? `${r.team} · ${w.perDay(fmt(r.averageDaily))}` : w.perDay(fmt(r.averageDaily))}
                    </AppText>
                  </View>
                  <AppText variant="bodyStrong">{fmt(r.steps)}</AppText>
                </View>
              ))
            )}
          </Card>
        </>
      )}

      {!group.isOrganiser ? <Button label={w.leave} variant="ghost" onPress={leave} style={styles.mt16} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.sm },
  mt8: { marginTop: space.sm },
  mt16: { marginTop: space.lg },
  code: { letterSpacing: 4 },
  section: { marginTop: space.xxl, marginBottom: space.md },
  pair: { flexDirection: 'row', gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  me: { backgroundColor: colors.primarySoft },
  rank: { width: 28, textAlign: 'center' },
});
