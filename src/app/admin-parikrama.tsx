/**
 * Admin → Pujo Parikrama: set the dates (and the dry-run dates), add and pin
 * pandals, switch them on or off, and approve or hide team names.
 * Taking a person off the boards has no screen yet: use
 * admin_parikrama_set_on_boards in the SQL editor.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import * as Location from 'expo-location';

import { confirmAction, notify } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, SoftEmpty, adminStyles } from '@/components/admin/AdminParts';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { getStrings, useT } from '@/lib/i18n';
import {
  adminListPandals,
  adminListTeams,
  adminSavePandal,
  adminSetDates,
  adminSetTeamStatus,
  getMyCard,
  type AdminPandal,
  type AdminTeam,
} from '@/services/parikramaService';
import { errorMessage } from '@/services/skillsService';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  Stat,
  StatusPill,
  TextField,
  space,
} from '@/ui';

const ap = () => getStrings().adminParikrama;
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v.trim());

/** "22.5151, 88.3501" → numbers, or null. */
function parseCoords(text: string): { lat: number; lng: number } | null {
  const parts = text.split(',').map((x) => Number(x.trim()));
  if (parts.length !== 2 || parts.some((n) => !Number.isFinite(n))) return null;
  return { lat: parts[0], lng: parts[1] };
}

export default function AdminParikrama() {
  const a = useT().adminParikrama;
  if (!FEATURES.pujoParikrama) return <FeatureUnavailable title={a.unavailableTitle} fallbackHref="/admin" />;
  return <AdminParikramaPanel />;
}

function AdminParikramaPanel() {
  const a = useT().adminParikrama;
  const [pandals, setPandals] = useState<AdminPandal[]>([]);
  const [teams, setTeams] = useState<AdminTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');

  const [joinsFrom, setJoinsFrom] = useState('');
  const [checkinsFrom, setCheckinsFrom] = useState('');
  const [checkinsTo, setCheckinsTo] = useState('');

  const [nameEn, setNameEn] = useState('');
  const [nameBn, setNameBn] = useState('');
  const [coords, setCoords] = useState('');
  const [pinNote, setPinNote] = useState('');

  const load = useCallback(async (refresh = false) => {
    try {
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError('');
      const [nextPandals, nextTeams, card] = await Promise.all([adminListPandals(), adminListTeams(), getMyCard()]);
      setPandals(nextPandals);
      setTeams(nextTeams);
      if (card) {
        setJoinsFrom(card.joins_from);
        setCheckinsFrom(card.checkins_from);
        setCheckinsTo(card.checkins_to);
      }
    } catch (e) {
      setError(errorMessage(e, ap().loadFailed));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (key: string, action: () => Promise<void>, done?: string) => {
    try {
      setWorking(key);
      await action();
      if (done) notify(done);
      await load(true);
    } catch (e) {
      notify(errorMessage(e, ap().updateFailed));
    } finally {
      setWorking('');
    }
  };

  const saveDates = () => {
    if (![joinsFrom, checkinsFrom, checkinsTo].every(isDate)) {
      notify(ap().badDate);
      return;
    }
    void act('dates', () => adminSetDates(joinsFrom.trim(), checkinsFrom.trim(), checkinsTo.trim()), ap().datesSaved);
  };

  const pinHere = async () => {
    try {
      setWorking('pin');
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        notify(ap().locationNeeded);
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
      const lat = pos.coords.latitude.toFixed(5);
      const lng = pos.coords.longitude.toFixed(5);
      setCoords(`${lat}, ${lng}`);
      setPinNote(ap().pinned(lat, lng, Math.round(pos.coords.accuracy ?? 0)));
    } catch (e) {
      notify(errorMessage(e, ap().locationNeeded));
    } finally {
      setWorking('');
    }
  };

  const addPandal = () => {
    const point = parseCoords(coords);
    if (nameEn.trim().length < 2 || nameBn.trim().length < 2) {
      notify(ap().badNames);
      return;
    }
    if (!point) {
      notify(ap().badCoords);
      return;
    }
    void act(
      'add',
      async () => {
        await adminSavePandal(null, nameEn.trim(), nameBn.trim(), point.lat, point.lng, true);
        setNameEn('');
        setNameBn('');
        setCoords('');
        setPinNote('');
      },
      ap().added,
    );
  };

  const toggle = async (d: AdminPandal) => {
    if (d.active && !(await confirmAction(ap().offConfirm(d.name_en)))) return;
    void act(d.id, () => adminSavePandal(d.id, d.name_en, d.name_bn, d.lat, d.lng, !d.active).then(() => undefined));
  };

  const setTeam = async (team: AdminTeam, status: AdminTeam['status']) => {
    if (status === 'hidden' && !(await confirmAction(ap().hideConfirm(team.name)))) return;
    void act(team.id + status, () => adminSetTeamStatus(team.id, status));
  };

  const header = <ScreenHeader title={a.title} subtitle={a.subtitle} fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={a.loading} />
      </Screen>
    );
  }

  const pendingTeams = teams.filter((x) => x.status === 'pending');

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro eyebrow={a.eyebrow} title={a.title} subtitle={a.introSub} />

      {error ? (
        <Card>
          <ErrorState title={a.loadError} message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label={a.pandalsTitle} icon="flower" tone="streak" value={String(pandals.filter((d) => d.active).length)} />
            <Stat label={a.toReview} icon="time" tone="warning" value={String(pendingTeams.length)} />
          </View>

          {/* Dates */}
          <SectionHeader title={a.datesTitle} />
          <Card>
            <AppText variant="caption" tone="muted">
              {a.datesHint}
            </AppText>
            <View style={styles.fields}>
              <TextField label={a.joinsFrom} value={joinsFrom} onChangeText={setJoinsFrom} autoCapitalize="none" />
              <TextField label={a.checkinsFrom} value={checkinsFrom} onChangeText={setCheckinsFrom} autoCapitalize="none" />
              <TextField label={a.checkinsTo} value={checkinsTo} onChangeText={setCheckinsTo} autoCapitalize="none" />
            </View>
            <Button label={a.saveDates} size="sm" loading={working === 'dates'} disabled={!!working} onPress={saveDates} style={styles.mt12} />
          </Card>

          {/* Add a pandal */}
          <SectionHeader title={a.pandalsTitle} />
          <Card>
            <View style={styles.fields}>
              <TextField label={a.nameEn} value={nameEn} onChangeText={setNameEn} maxLength={120} />
              <TextField label={a.nameBn} value={nameBn} onChangeText={setNameBn} maxLength={120} />
            </View>
            <Button
              label={a.useHere}
              icon="locate"
              size="sm"
              variant="secondary"
              loading={working === 'pin'}
              disabled={!!working}
              onPress={() => void pinHere()}
              style={styles.mt12}
            />
            {pinNote ? (
              <AppText variant="caption" tone="success" style={styles.mt4}>
                {pinNote}
              </AppText>
            ) : null}
            <View style={styles.mt12}>
              <TextField
                label={a.coords}
                hint={a.coordsHint}
                value={coords}
                onChangeText={(v) => {
                  setCoords(v);
                  setPinNote('');
                }}
                keyboardType="numbers-and-punctuation"
              />
            </View>
            <Button label={a.addPandal} icon="add" loading={working === 'add'} disabled={!!working} onPress={addPandal} style={styles.mt12} />
          </Card>

          <View style={[adminStyles.list, styles.mt12]}>
            {pandals.length === 0 ? (
              <SoftEmpty text={a.noPandals} />
            ) : (
              pandals.map((d) => (
                <Card key={d.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{d.name_en}</AppText>
                      <AppText variant="caption" tone="muted">
                        {`${d.name_bn} · ${a.ward(d.ward_id)} · ${a.checkins(d.checkins)}`}
                      </AppText>
                    </View>
                    {!d.active ? <StatusPill label={a.off} tone="neutral" /> : null}
                  </View>
                  <View style={adminStyles.actions}>
                    <Button
                      label={a.map}
                      size="sm"
                      variant="secondary"
                      icon="map"
                      onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${d.lat},${d.lng}`)}
                    />
                    <Button
                      label={d.active ? a.switchOff : a.switchOn}
                      size="sm"
                      variant={d.active ? 'danger' : 'primary'}
                      loading={working === d.id}
                      disabled={!!working}
                      onPress={() => void toggle(d)}
                    />
                  </View>
                </Card>
              ))
            )}
          </View>

          {/* Team names */}
          <SectionHeader title={a.teamsTitle} />
          <View style={adminStyles.list}>
            {teams.length === 0 ? (
              <SoftEmpty text={a.noTeams} />
            ) : (
              teams.map((team) => (
                <Card key={team.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">{team.name}</AppText>
                      <AppText variant="caption" tone="muted" selectable>
                        {`${team.code} · ${a.members(team.members)}`}
                      </AppText>
                    </View>
                    <AdminStatus status={team.status} />
                  </View>
                  <View style={adminStyles.actions}>
                    {team.status !== 'approved' ? (
                      <Button
                        label={a.approve}
                        size="sm"
                        icon="checkmark"
                        loading={working === team.id + 'approved'}
                        disabled={!!working}
                        onPress={() => void setTeam(team, 'approved')}
                      />
                    ) : null}
                    {team.status !== 'hidden' ? (
                      <Button
                        label={a.hide}
                        size="sm"
                        variant="secondary"
                        loading={working === team.id + 'hidden'}
                        disabled={!!working}
                        onPress={() => void setTeam(team, 'hidden')}
                      />
                    ) : null}
                  </View>
                </Card>
              ))
            )}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fields: { gap: space.md, marginTop: space.md },
  mt4: { marginTop: space.xs },
  mt12: { marginTop: space.md },
});
