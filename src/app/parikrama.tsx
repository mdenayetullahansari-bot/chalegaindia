/**
 * Pujo Parikrama: the Durga Puja walking challenge. Join, make or join a
 * para team, find listed pandals near you, check in on foot, and see the
 * ward and team boards. Design: "Pujo Parikrama: design for Durga Puja 2027".
 * Off until FEATURES.pujoParikrama is on.
 *
 * Location is read only when the person taps, kept in this screen's state,
 * and sent to the server for its distance, accuracy and walking-speed checks.
 */
import React, { useCallback, useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { kolkataToday } from '@/lib/festivals';
import { getStrings, useLanguage, useT } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import {
  BADGE_LEVELS,
  checkIn,
  createTeam,
  getBoards,
  getMyCard,
  getPandalsNear,
  join,
  joinTeam,
  leaveTeam,
  type BoardRow,
  type Pandal,
  type ParikramaCard,
} from '@/services/parikramaService';
import { errorMessage } from '@/services/skillsService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  ProgressBar,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  TextField,
  space,
} from '@/ui';

type Fix = { lat: number; lng: number; accuracy: number };

/** Asks for location once and returns a fix, or null after telling the person why not. */
async function getFix(): Promise<Fix | null> {
  const p = getStrings().parikrama;
  if (!(await Location.hasServicesEnabledAsync())) {
    Alert.alert(p.locationOffTitle, p.locationOffBody);
    return null;
  }
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== 'granted') {
    Alert.alert(p.permissionTitle, p.permissionBody);
    return null;
  }
  const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return {
    lat: position.coords.latitude,
    lng: position.coords.longitude,
    // No accuracy reported: send a value the server refuses, so it asks the person to wait.
    accuracy: position.coords.accuracy ?? 999,
  };
}

/** "5 Oct" from "2027-10-05", in the app language's month names. */
function dayMonth(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${getStrings().dates.monthsShort[m - 1]}`;
}

const directionsUrl = (p: Pandal) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=walking`;

export default function ParikramaScreen() {
  const t = useT();
  const p = t.parikrama;
  const language = useLanguage();

  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [isGuest, setIsGuest] = useState(true);
  const [card, setCard] = useState<ParikramaCard | null>(null);
  const [boards, setBoards] = useState<BoardRow[]>([]);
  const [pandals, setPandals] = useState<Pandal[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [teamName, setTeamName] = useState('');
  const [teamCode, setTeamCode] = useState('');

  const load = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const guest = !user || Boolean(user.is_anonymous);
      setIsGuest(guest);
      const [nextCard, nextBoards] = await Promise.all([getMyCard(), getBoards()]);
      setCard(nextCard);
      setBoards(nextBoards);
      setState('ready');
    } catch (e) {
      console.log('Parikrama: load failed', e);
      setState('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (FEATURES.pujoParikrama) void load();
    }, [load]),
  );

  /** Runs an action, shows its message or error, and reloads the card. */
  const run = async (key: string, action: () => Promise<string | void>) => {
    setBusy(key);
    try {
      const message = await action();
      if (message) Alert.alert(p.title, message);
      await load();
    } catch (e) {
      Alert.alert(p.title, errorMessage(e, p.actionFailed));
    } finally {
      setBusy(null);
    }
  };

  const findNear = () =>
    run('find', async () => {
      const fix = await getFix();
      if (fix) setPandals(await getPandalsNear(fix.lat, fix.lng));
    });

  const doCheckIn = (pandal: Pandal) =>
    run(pandal.id, async () => {
      const fix = await getFix();
      if (!fix) return;
      const result = await checkIn(pandal.id, fix);
      setPandals(await getPandalsNear(fix.lat, fix.lng));
      return p.checkedInMsg(result.points, result.visited_total);
    });

  if (!FEATURES.pujoParikrama) return <FeatureUnavailable title={p.title} fallbackHref="/more" />;

  const header = <ScreenHeader title={p.title} subtitle={p.subtitle} fallbackHref="/more" />;

  if (state === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState />
      </Screen>
    );
  }
  if (state === 'error' || !card) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <ErrorState title={p.loadFailed} onRetry={() => void load()} />
      </Screen>
    );
  }

  const today = kolkataToday();
  const joinOpen = today >= card.joins_from;
  const nextBadge = BADGE_LEVELS.find((n) => card.visited < n);
  const earned = BADGE_LEVELS.filter((n) => card.visited >= n).length;
  const wardRows = boards.filter((b) => b.board === 'ward').slice(0, 10);
  const teamRows = boards.filter((b) => b.board === 'team').slice(0, 10);

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <AppText tone="muted">{p.intro}</AppText>
      <AppText variant="caption" tone="muted" style={styles.mt4}>
        {p.dates(dayMonth(card.checkins_from), dayMonth(card.checkins_to))}
      </AppText>

      {/* Joining, or my card */}
      {!card.joined ? (
        <Card style={styles.mt12}>
          {isGuest ? (
            <AppText tone="muted">{p.guest}</AppText>
          ) : joinOpen ? (
            <Button
              label={busy === 'join' ? p.joining : p.join}
              icon="flag"
              loading={busy === 'join'}
              disabled={busy !== null}
              onPress={() => void run('join', join)}
            />
          ) : (
            <AppText tone="muted">{p.joinOpens(dayMonth(card.joins_from))}</AppText>
          )}
        </Card>
      ) : (
        <>
          <SectionHeader title={p.myCard} />
          <Card>
            <View style={styles.row}>
              <AppText variant="title">{p.visited(card.visited)}</AppText>
              {earned > 0 ? (
                <StatusPill label={p.badgeNames[earned - 1]} tone="streak" icon="ribbon" />
              ) : null}
            </View>
            <AppText variant="caption" tone="muted" style={styles.mt4}>
              {p.today(card.visited_today, card.points_today)}
            </AppText>
            {nextBadge ? (
              <View style={styles.mt12}>
                <ProgressBar value={card.visited / nextBadge} accessibilityLabel={p.nextBadge(nextBadge)} />
                <AppText variant="caption" tone="muted" style={styles.mt4}>
                  {p.nextBadge(nextBadge)}
                </AppText>
              </View>
            ) : (
              <AppText variant="caption" tone="success" style={styles.mt8}>
                {p.allBadges}
              </AppText>
            )}
          </Card>

          <SectionHeader title={p.teamTitle} />
          <Card>
            {card.team_name ? (
              <>
                <AppText variant="bodyStrong">{card.team_name}</AppText>
                {card.team_code ? (
                  <AppText selectable tone="muted" style={styles.mt4}>
                    {p.shareCode(card.team_code)}
                  </AppText>
                ) : null}
                {card.team_status === 'pending' ? (
                  <AppText variant="caption" tone="subtle" style={styles.mt4}>
                    {p.pendingName}
                  </AppText>
                ) : null}
                <Button
                  label={p.leaveTeam}
                  variant="ghost"
                  size="sm"
                  disabled={busy !== null}
                  onPress={() => void run('leave', leaveTeam)}
                  style={styles.mt8}
                />
              </>
            ) : (
              <>
                <AppText tone="muted">{p.noTeam}</AppText>
                <View style={styles.mt12}>
                  <TextField label={p.teamName} value={teamName} onChangeText={setTeamName} maxLength={40} />
                </View>
                <Button
                  label={p.makeTeam}
                  size="sm"
                  variant="secondary"
                  disabled={busy !== null || teamName.trim().length < 3}
                  loading={busy === 'make'}
                  onPress={() =>
                    void run('make', async () => {
                      const code = await createTeam(teamName);
                      setTeamName('');
                      return p.madeTeam(code);
                    })
                  }
                  style={styles.mt8}
                />
                <View style={styles.mt12}>
                  <TextField
                    label={p.teamCode}
                    value={teamCode}
                    onChangeText={(v) => setTeamCode(v.toUpperCase())}
                    autoCapitalize="characters"
                    maxLength={6}
                  />
                </View>
                <Button
                  label={p.joinTeam}
                  size="sm"
                  variant="secondary"
                  disabled={busy !== null || teamCode.trim().length !== 6}
                  loading={busy === 'jointeam'}
                  onPress={() =>
                    void run('jointeam', async () => {
                      const name = await joinTeam(teamCode);
                      setTeamCode('');
                      return p.joinedTeam(name);
                    })
                  }
                  style={styles.mt8}
                />
              </>
            )}
          </Card>

          {/* Pandals near me */}
          <SectionHeader title={p.nearTitle} />
          <Button
            label={busy === 'find' ? p.locating : p.findNear}
            icon="locate"
            loading={busy === 'find'}
            disabled={busy !== null}
            onPress={() => void findNear()}
          />
          <AppText variant="caption" tone="subtle" style={styles.mt4}>
            {p.locationNote}
          </AppText>
          {pandals && pandals.length === 0 ? <EmptyState icon="flower-outline" title={p.none} /> : null}
          {(pandals ?? []).map((pandal) => (
            <Card key={pandal.id} style={styles.mt12}>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{language === 'bn' ? pandal.name_bn : pandal.name_en}</AppText>
                  <AppText variant="caption" tone="muted">
                    {`${p.ward(pandal.ward_id)} · ${p.away(pandal.distance_m)}`}
                  </AppText>
                </View>
                {pandal.visited ? <StatusPill label={p.checkedIn} tone="success" icon="checkmark" /> : null}
              </View>
              <View style={styles.buttons}>
                <Button
                  label={p.directions}
                  icon="navigate"
                  size="sm"
                  variant="secondary"
                  onPress={() => void Linking.openURL(directionsUrl(pandal))}
                />
                {!pandal.visited ? (
                  <Button
                    label={p.checkIn}
                    icon="location"
                    size="sm"
                    loading={busy === pandal.id}
                    disabled={busy !== null}
                    onPress={() => void doCheckIn(pandal)}
                  />
                ) : null}
              </View>
            </Card>
          ))}
        </>
      )}

      {/* Boards */}
      <SectionHeader title={p.boardsTitle} />
      {wardRows.length === 0 && teamRows.length === 0 ? (
        <Card>
          <AppText tone="muted">{p.noBoard}</AppText>
        </Card>
      ) : null}
      {[
        { title: p.wardBoard, rows: wardRows },
        { title: p.teamBoard, rows: teamRows },
      ].map((section) =>
        section.rows.length > 0 ? (
          <Card key={section.title} style={styles.mb12}>
            <AppText variant="bodyStrong">{section.title}</AppText>
            {section.rows.map((row) => (
              <View key={`${row.board}-${row.ward_id ?? row.team_name}`} style={[styles.row, styles.mt8]}>
                <AppText style={styles.flex}>
                  {`${row.rank}. ${row.board === 'ward' && row.ward_id != null ? p.ward(row.ward_id) : row.team_name}`}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {p.perPerson(row.per_person)}
                </AppText>
              </View>
            ))}
          </Card>
        ) : null,
      )}

      <Card style={styles.mt12}>
        <AppText variant="bodyStrong">{p.safetyTitle}</AppText>
        {[p.safety1, p.safety2, p.safety3].map((line) => (
          <AppText key={line} tone="muted" style={styles.mt4}>
            {`• ${line}`}
          </AppText>
        ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  flex: { flex: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  mb12: { marginBottom: space.md },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
});
