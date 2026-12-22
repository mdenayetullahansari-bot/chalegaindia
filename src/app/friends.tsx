/**
 * Friends: share your friend code, add friends by theirs, see each other's
 * steps and streak, and send a one-tap Shabash cheer once a day.
 */
import React, { useCallback, useState } from 'react';
import { Alert, Platform, Share, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { getStrings, useT } from '@/lib/i18n';
import { addFriendByCode, getMyFriendCode, listFriends, removeFriend, sendShabash, type Friend } from '@/services/friendsService';
import { AppText, Button, Card, EmptyState, ErrorState, LoadingState, Screen, ScreenHeader, TextField, colors, radius, space } from '@/ui';

const fw = () => getStrings().friends;

function tell(message: string) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert(fw().title, message);
}

function confirm(message: string, yes: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(message));
  return new Promise((resolve) =>
    Alert.alert(fw().title, message, [
      { text: fw().cancel, style: 'cancel', onPress: () => resolve(false) },
      { text: yes, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

export default function FriendsScreen() {
  const w = useT().friends;
  const [code, setCode] = useState('');
  const [friends, setFriends] = useState<Friend[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [entry, setEntry] = useState('');
  const [adding, setAdding] = useState(false);
  const [working, setWorking] = useState('');

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [c, list] = await Promise.all([getMyFriendCode(), listFriends()]);
      setCode(c);
      setFriends(list);
    } catch (e) {
      console.warn('[FRIENDS] Load failed:', e);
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

  const share = () => {
    Share.share({ message: fw().shareMessage(code) }).catch(() => undefined);
  };

  const add = async () => {
    const value = entry.trim();
    if (!value) return;
    try {
      setAdding(true);
      const name = await addFriendByCode(value);
      setEntry('');
      await load();
      tell(fw().added(name));
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      tell(msg.includes('own code') ? fw().ownCode : msg.includes('No one') ? fw().noSuchCode : fw().addFailed);
    } finally {
      setAdding(false);
    }
  };

  const cheer = async (f: Friend) => {
    try {
      setWorking(f.id);
      await sendShabash(f.id);
      await load();
    } catch {
      tell(fw().cheerFailed);
    } finally {
      setWorking('');
    }
  };

  const remove = async (f: Friend) => {
    if (!(await confirm(fw().removeConfirm(f.name), fw().remove))) return;
    try {
      setWorking(f.id);
      await removeFriend(f.id);
      await load();
    } catch {
      tell(fw().removeFailed);
    } finally {
      setWorking('');
    }
  };

  const header = <ScreenHeader title={w.title} fallbackHref="/walking" />;
  const fmt = (n: number) => n.toLocaleString('en-IN');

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

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card style={styles.gap}>
        <AppText variant="overline" tone="muted">
          {w.yourCode}
        </AppText>
        <View style={styles.codeBox}>
          <AppText variant="metric" selectable style={styles.code}>
            {code}
          </AppText>
        </View>
        <AppText variant="caption" tone="muted">
          {w.codeNote}
        </AppText>
        <Button label={w.share} icon="share-social" onPress={share} />
      </Card>

      <Card style={[styles.gap, styles.mt16]}>
        <TextField
          label={w.enterCode}
          value={entry}
          onChangeText={(v) => setEntry(v.toUpperCase())}
          autoCapitalize="characters"
          maxLength={6}
          placeholder="A1B2C3"
        />
        <Button label={w.add} icon="person-add" variant="secondary" loading={adding} disabled={entry.trim().length < 6} onPress={add} />
      </Card>

      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {w.listTitle}
      </AppText>
      <Card padded={false}>
        {friends.length === 0 ? (
          <EmptyState icon="people-outline" title={w.emptyTitle} message={w.emptyBody} />
        ) : (
          friends.map((f, i) => (
            <View key={f.id} style={[styles.row, i > 0 && styles.divider]}>
              <View style={styles.flex}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {f.name}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {w.stats(fmt(f.stepsToday), fmt(f.stepsWeek), f.streak)}
                </AppText>
                {f.cheeredMeToday ? (
                  <AppText variant="caption" tone="success">
                    {w.cheeredYou}
                  </AppText>
                ) : null}
                <AppText variant="caption" tone="subtle" onPress={() => remove(f)} accessibilityRole="button">
                  {w.remove}
                </AppText>
              </View>
              {f.cheeredToday ? (
                <View style={styles.sent}>
                  <Ionicons name="checkmark" size={14} color={colors.success} />
                  <AppText variant="caption" tone="success">
                    {w.sent}
                  </AppText>
                </View>
              ) : (
                <Button label={w.shabash} size="sm" icon="hand-left" loading={working === f.id} disabled={!!working} onPress={() => cheer(f)} />
              )}
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  gap: { gap: space.sm },
  mt16: { marginTop: space.lg },
  codeBox: {
    alignItems: 'center',
    paddingVertical: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  code: { letterSpacing: 4 },
  section: { marginTop: space.xxl, marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  sent: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
