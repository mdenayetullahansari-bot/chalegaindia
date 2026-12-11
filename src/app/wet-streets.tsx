/**
 * Wet streets: see waterlogged streets reported near you, report one, and
 * confirm or clear what neighbours reported. Design: "Monsoon waterlogging
 * reports: design for June 2027". Off until FEATURES.wetStreets is on.
 *
 * Location is read only when the person taps, kept in this screen's state,
 * and sent to the server for the distance and boundary checks.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import * as Location from 'expo-location';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { getStrings, useT } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/services/skillsService';
import {
  WATER_DEPTHS,
  getWetStreetsNear,
  reportWetStreet,
  voteWetStreet,
  type Fix,
  type WaterDepth,
  type WetStreet,
} from '@/services/wetStreetsService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  RadioOption,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  TextField,
  space,
} from '@/ui';

/** Asks for location once and returns a fix, or null after telling the person why not. */
async function getFix(): Promise<Fix | null> {
  const w = getStrings().wetStreets;
  if (!(await Location.hasServicesEnabledAsync())) {
    Alert.alert(w.locationOffTitle, w.locationOffBody);
    return null;
  }
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== 'granted') {
    Alert.alert(w.permissionTitle, w.permissionBody);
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

function timeAgo(iso: string): string {
  const w = getStrings().wetStreets;
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 2) return w.justNow;
  if (minutes < 60) return w.minutesAgo(minutes);
  return w.hoursAgo(Math.round(minutes / 60));
}

export default function WetStreetsScreen() {
  const t = useT();
  const w = t.wetStreets;

  const [isGuest, setIsGuest] = useState(true);
  const [fix, setFix] = useState<Fix | null>(null);
  const [reports, setReports] = useState<WetStreet[] | null>(null);
  const [busy, setBusy] = useState<'find' | 'report' | string | null>(null);
  const [depth, setDepth] = useState<WaterDepth | null>(null);
  const [landmark, setLandmark] = useState('');

  useEffect(() => {
    void supabase.auth.getUser().then(({ data: { user } }) => setIsGuest(!user || Boolean(user.is_anonymous)));
  }, []);

  const find = useCallback(async () => {
    setBusy('find');
    try {
      const next = await getFix();
      if (!next) return;
      setFix(next);
      setReports(await getWetStreetsNear(next.lat, next.lng));
    } catch (e) {
      Alert.alert(w.title, errorMessage(e, w.loadFailed));
    } finally {
      setBusy(null);
    }
  }, [w]);

  const report = async () => {
    if (!depth) return;
    setBusy('report');
    try {
      const next = await getFix();
      if (!next) return;
      setFix(next);
      const { merged } = await reportWetStreet(next, depth, landmark);
      Alert.alert(w.title, merged ? w.merged : w.reported);
      setDepth(null);
      setLandmark('');
      setReports(await getWetStreetsNear(next.lat, next.lng));
    } catch (e) {
      Alert.alert(w.title, errorMessage(e, w.sendFailed));
    } finally {
      setBusy(null);
    }
  };

  const vote = async (item: WetStreet, stillWet: boolean) => {
    setBusy(item.id);
    try {
      // A fresh fix: the server checks the person is within 300 m of the spot.
      const next = await getFix();
      if (!next) return;
      setFix(next);
      const status = await voteWetStreet(item.id, next, stillWet);
      Alert.alert(w.title, status === 'cleared' ? w.nowCleared : w.voteThanks);
      setReports(await getWetStreetsNear(next.lat, next.lng));
    } catch (e) {
      Alert.alert(w.title, errorMessage(e, w.sendFailed));
    } finally {
      setBusy(null);
    }
  };

  if (!FEATURES.wetStreets) return <FeatureUnavailable title={w.title} fallbackHref="/more" />;

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/more" />}
    >
      <AppText variant="caption" tone="muted">
        {w.notice}
      </AppText>

      <Card style={styles.mt12}>
        <AppText variant="bodyStrong">{w.safetyTitle}</AppText>
        {[w.safety1, w.safety2, w.safety3, w.safety4].map((line) => (
          <AppText key={line} tone="muted" style={styles.mt4}>
            {`• ${line}`}
          </AppText>
        ))}
      </Card>

      <Button
        label={busy === 'find' ? w.locating : fix ? w.refresh : w.findNear}
        icon="locate"
        onPress={() => void find()}
        loading={busy === 'find'}
        disabled={busy !== null}
        style={styles.mt12}
      />
      <AppText variant="caption" tone="subtle" style={styles.mt4}>
        {w.locationNote}
      </AppText>

      {reports ? (
        <>
          <SectionHeader title={w.nearTitle} />
          {reports.length === 0 ? <EmptyState icon="water-outline" title={w.none} /> : null}
          {reports.map((item) => (
            <Card key={item.id} style={styles.mb12}>
              <View style={styles.row}>
                <StatusPill
                  label={w.depths[item.depth]}
                  tone={item.depth === 'ankle' ? 'info' : item.depth === 'knee' ? 'warning' : 'danger'}
                  icon="water"
                />
                {item.distance_m != null ? (
                  <AppText variant="caption" tone="muted">
                    {w.away(item.distance_m)}
                  </AppText>
                ) : null}
              </View>
              {item.landmark ? (
                <AppText variant="bodyStrong" style={styles.mt8}>
                  {item.landmark}
                </AppText>
              ) : null}
              <AppText variant="caption" tone="muted" style={styles.mt4}>
                {`${item.confirmed ? w.confirmedBy(item.people) : w.unconfirmed} · ${w.updated(timeAgo(item.last_confirmed_at))}`}
              </AppText>
              {item.my_vote ? (
                <AppText variant="caption" tone="subtle" style={styles.mt4}>
                  {item.my_vote === 'still_wet' ? w.youSaidWet : w.youSaidCleared}
                </AppText>
              ) : null}
              {!isGuest ? (
                <View style={styles.buttons}>
                  <Button
                    label={w.stillWet}
                    size="sm"
                    variant="secondary"
                    icon="water"
                    disabled={busy !== null}
                    loading={busy === item.id}
                    onPress={() => void vote(item, true)}
                  />
                  <Button
                    label={w.cleared}
                    size="sm"
                    variant="secondary"
                    icon="sunny"
                    disabled={busy !== null}
                    onPress={() => void vote(item, false)}
                  />
                </View>
              ) : null}
            </Card>
          ))}
        </>
      ) : null}

      <SectionHeader title={w.reportTitle} />
      {isGuest ? (
        <Card>
          <AppText tone="muted">{w.guest}</AppText>
        </Card>
      ) : (
        <Card>
          <AppText tone="muted">{w.reportHint}</AppText>
          <AppText variant="bodyStrong" style={styles.mt12}>
            {w.depthLabel}
          </AppText>
          <View style={styles.options}>
            {WATER_DEPTHS.map((d) => (
              <RadioOption key={d} title={w.depths[d]} selected={depth === d} onPress={() => setDepth(d)} />
            ))}
          </View>
          <View style={styles.mt12}>
            <TextField
              label={w.landmarkLabel}
              hint={w.landmarkHint}
              value={landmark}
              onChangeText={setLandmark}
              maxLength={80}
            />
          </View>
          <Button
            label={busy === 'report' ? w.sending : w.send}
            icon="megaphone"
            onPress={() => void report()}
            loading={busy === 'report'}
            disabled={!depth || busy !== null}
            style={styles.mt12}
          />
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  options: { gap: space.sm, marginTop: space.sm },
  mb12: { marginBottom: space.md },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
});
