/**
 * Group challenges: start a group for your club, school, college or company,
 * or join one with its code. Each group has its own challenges and boards.
 */
import React, { useCallback, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { getStrings, useT } from '@/lib/i18n';
import { GROUP_KINDS, createGroup, joinGroup, listMyGroups, type GroupKind, type WalkGroup } from '@/services/groupChallengeService';
import { AppText, Button, Card, EmptyState, ErrorState, ListRow, LoadingState, Screen, ScreenHeader, TextField, colors, radius, space } from '@/ui';

const gw = () => getStrings().groups;

function tell(message: string) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert(gw().title, message);
}

export default function GroupsScreen() {
  const router = useRouter();
  const w = useT().groups;
  const [groups, setGroups] = useState<WalkGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<'list' | 'create' | 'join'>('list');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<GroupKind>('club');
  const [teams, setTeams] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setGroups(await listMyGroups());
    } catch (e) {
      console.warn('[GROUPS] Load failed:', e);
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

  const create = async () => {
    if (name.trim().length < 2) return tell(gw().nameNeeded);
    try {
      setBusy(true);
      const id = await createGroup(
        name.trim(),
        kind,
        teams.split(',').map((x) => x.trim()).filter(Boolean),
      );
      setName('');
      setTeams('');
      setMode('list');
      router.push({ pathname: '/group', params: { id } });
    } catch (e) {
      console.warn('[GROUPS] Create failed:', e);
      tell(gw().createFailed);
    } finally {
      setBusy(false);
    }
  };

  const join = async () => {
    try {
      setBusy(true);
      const id = await joinGroup(code.trim(), null);
      setCode('');
      setMode('list');
      router.push({ pathname: '/group', params: { id } });
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      tell(msg.includes('No group') ? gw().noSuchCode : gw().joinFailed);
    } finally {
      setBusy(false);
    }
  };

  const header = <ScreenHeader title={w.title} fallbackHref="/para" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (mode === 'create') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card style={styles.gap}>
          <AppText variant="subheading">{w.createTitle}</AppText>
          <TextField label={w.nameLabel} value={name} onChangeText={setName} maxLength={60} placeholder={w.namePlaceholder} />
          <AppText variant="caption">{w.kindLabel}</AppText>
          <View style={styles.chips}>
            {GROUP_KINDS.map((k) => (
              <Pressable
                key={k}
                onPress={() => setKind(k)}
                accessibilityRole="radio"
                accessibilityState={{ selected: kind === k }}
                style={[styles.chip, kind === k && styles.chipOn]}
              >
                <AppText variant="caption" tone={kind === k ? 'primary' : 'muted'}>
                  {w.kinds[k]}
                </AppText>
              </Pressable>
            ))}
          </View>
          <TextField label={w.teamsLabel} value={teams} onChangeText={setTeams} maxLength={600} placeholder={w.teamsPlaceholder} hint={w.teamsHint} />
          <Button label={w.create} icon="checkmark" loading={busy} onPress={create} />
          <Button label={w.back} variant="secondary" disabled={busy} onPress={() => setMode('list')} />
        </Card>
      </Screen>
    );
  }

  if (mode === 'join') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card style={styles.gap}>
          <AppText variant="subheading">{w.joinTitle}</AppText>
          <TextField label={w.codeLabel} value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" maxLength={6} placeholder="A1B2C3" />
          <Button label={w.join} icon="enter" loading={busy} disabled={code.trim().length < 6} onPress={join} />
          <Button label={w.back} variant="secondary" disabled={busy} onPress={() => setMode('list')} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <AppText tone="muted" style={styles.intro}>
        {w.intro}
      </AppText>
      <View style={styles.actions}>
        <Button label={w.startGroup} icon="add" onPress={() => setMode('create')} style={styles.flex} />
        <Button label={w.joinGroup} icon="enter" variant="secondary" onPress={() => setMode('join')} style={styles.flex} />
      </View>
      {failed ? (
        <Card>
          <ErrorState title={w.errorTitle} message={w.errorBody} onRetry={load} />
        </Card>
      ) : groups.length === 0 ? (
        <Card padded={false}>
          <EmptyState icon="business-outline" title={w.emptyTitle} message={w.emptyBody} />
        </Card>
      ) : (
        <Card padded={false}>
          {groups.map((g, i) => (
            <ListRow
              key={g.id}
              divider={i > 0}
              icon={g.kind === 'company' ? 'business' : g.kind === 'school' || g.kind === 'college' ? 'school' : 'people'}
              tone="primary"
              title={g.name}
              subtitle={w.groupLine(w.kinds[g.kind], g.members, g.liveChallenges)}
              onPress={() => router.push({ pathname: '/group', params: { id: g.id } })}
            />
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.sm },
  intro: { marginBottom: space.md },
  actions: { flexDirection: 'row', gap: space.md, marginBottom: space.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
});
