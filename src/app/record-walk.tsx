/**
 * Record a walk: GPS distance, time, pace and maidan laps.
 *
 * Before the first recording, the screen explains how location is used
 * (Google Play needs this before asking for background location). Laps count
 * when the walk starts inside one of the pilot maidans.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { getStrings, useT } from '@/lib/i18n';
import { distanceLabel, durationLabel, listMaidanLegends } from '@/services/maidanService';
import {
  acceptWalkDisclosure,
  currentPosition,
  discardRecording,
  hasAcceptedWalkDisclosure,
  placeAt,
  readRecording,
  resumeScreenWatcher,
  startRecording,
  stopAndSaveRecording,
  type RecordingState,
  type SavedWalk,
  type WalkPlace,
} from '@/services/walkRecorder';
import { AppText, Button, Card, Screen, ScreenHeader, Stat, StatusPill, colors, palette, radius, space } from '@/ui';

const rwk = () => getStrings().recordWalk;

function tell(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

function ask(title: string, message: string, yes: string, no: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: no, style: 'cancel', onPress: () => resolve(false) },
      { text: yes, onPress: () => resolve(true) },
    ]),
  );
}

export default function RecordWalkScreen() {
  const router = useRouter();
  const t = useT();
  const w = t.recordWalk;
  const [state, setState] = useState<RecordingState | null>(null);
  const [now, setNow] = useState(Date.now());
  const [disclosureOk, setDisclosureOk] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<SavedWalk | null>(null);
  const [nearby, setNearby] = useState<WalkPlace | null>(null);
  const places = useRef<WalkPlace[]>([]);

  const refresh = useCallback(async () => {
    setState(await readRecording());
    setNow(Date.now());
  }, []);

  useFocusEffect(
    useCallback(() => {
      void hasAcceptedWalkDisclosure().then(setDisclosureOk);
      void refresh();
      void resumeScreenWatcher();
      listMaidanLegends()
        .then((list) => {
          places.current = list;
        })
        .catch(() => undefined);
      const timer = setInterval(() => void refresh(), 2000);
      return () => clearInterval(timer);
    }, [refresh]),
  );

  // Which maidan the walker is standing in, before they start.
  useEffect(() => {
    if (state || !disclosureOk) return;
    let cancelled = false;
    (async () => {
      const pos = await currentPosition();
      if (cancelled || !pos) return;
      if (!places.current.length) {
        try {
          places.current = await listMaidanLegends();
        } catch {
          return;
        }
      }
      setNearby(placeAt(places.current, pos.lat, pos.lng));
    })();
    return () => {
      cancelled = true;
    };
  }, [state, disclosureOk]);

  const start = async () => {
    try {
      setBusy(true);
      setSaved(null);
      const pos = await currentPosition();
      const place = pos ? placeAt(places.current, pos.lat, pos.lng) : null;
      const mode = await startRecording(place);
      await refresh();
      if (mode === 'screen') tell(w.screenModeTitle, w.screenModeBody);
    } catch (e) {
      console.warn('[RECORD WALK] Start failed:', e);
      tell(w.title, e instanceof Error && e.message === 'no_permission' ? w.noPermission : w.startFailed);
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    try {
      setBusy(true);
      const result = await stopAndSaveRecording();
      await refresh();
      if (result) setSaved(result);
      else tell(w.title, w.tooShort);
    } catch (e) {
      console.warn('[RECORD WALK] Save failed:', e);
      tell(w.title, w.saveFailed);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    if (!(await ask(w.discardTitle, w.discardBody, w.discard, w.keep))) return;
    await discardRecording();
    await refresh();
  };

  const header = <ScreenHeader title={w.title} fallbackHref="/walking" />;

  if (disclosureOk === false) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card style={styles.gap}>
          <Ionicons name="location-outline" size={28} color={colors.primary} />
          <AppText variant="subheading">{w.disclosureTitle}</AppText>
          {w.disclosurePoints.map((line) => (
            <AppText key={line} tone="muted">
              • {line}
            </AppText>
          ))}
          <Button
            label={w.disclosureAccept}
            icon="checkmark"
            fullWidth
            onPress={async () => {
              await acceptWalkDisclosure();
              setDisclosureOk(true);
            }}
          />
          <Button label={w.disclosureDecline} variant="secondary" fullWidth onPress={() => router.back()} />
        </Card>
      </Screen>
    );
  }

  const elapsed = state ? Math.max(0, Math.round(((state.endedAt ? new Date(state.endedAt).getTime() : now) - new Date(state.startedAt).getTime()) / 1000)) : 0;
  const km = state ? state.distanceM / 1000 : 0;
  const pace = km >= 0.05 ? durationLabel(elapsed / km) : '—';
  const laps = state?.place ? Math.floor(state.insideM / state.place.lapM) : 0;
  const lapProgress = state?.place ? (state.insideM % state.place.lapM) / state.place.lapM : 0;

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card variant="hero" style={styles.hero}>
        <View style={styles.rowBetween}>
          <AppText variant="overline" tone="onDarkMuted">
            {state ? (state.endedAt ? w.notSavedYet : w.recording) : w.ready}
          </AppText>
          {state?.place ? (
            <View style={styles.placePill}>
              <Ionicons name="leaf" size={12} color={palette.tealBright} />
              <AppText variant="caption" tone="onDark">
                {state.place.name}
              </AppText>
            </View>
          ) : null}
        </View>
        <AppText variant="metric" tone="onDark" style={styles.big}>
          {durationLabel(elapsed)}
        </AppText>
        <AppText tone="onDarkMuted">
          {state ? distanceLabel(state.distanceM) : nearby ? w.atPlace(nearby.name) : w.notAtPlace}
        </AppText>
      </Card>

      {state ? (
        <>
          <View style={styles.stats}>
            <Stat label={w.distance} icon="navigate" tone="primary" value={distanceLabel(state.distanceM)} />
            <Stat label={w.pace} icon="speedometer" tone="points" value={pace === '—' ? pace : w.perKm(pace)} />
          </View>
          {state.place ? (
            <Card style={styles.lapCard}>
              <View style={styles.rowBetween}>
                <AppText variant="bodyStrong">{w.laps(laps)}</AppText>
                <AppText variant="caption" tone="muted">
                  {w.lapLength(distanceLabel(state.place.lapM))}
                </AppText>
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${Math.round(lapProgress * 100)}%` }]} />
              </View>
            </Card>
          ) : null}
          {state.mode === 'screen' ? (
            <AppText variant="caption" tone="muted" style={styles.note}>
              {w.screenModeBody}
            </AppText>
          ) : null}
          <Button label={state.endedAt ? w.retrySave : w.stop} icon="stop" fullWidth loading={busy} onPress={stop} style={styles.mt16} />
          <Button label={w.discard} variant="ghost" fullWidth disabled={busy} onPress={discard} />
        </>
      ) : (
        <>
          {saved ? (
            <Card style={styles.gap}>
              <StatusPill label={w.saved} tone="success" icon="checkmark" />
              <AppText variant="subheading">
                {w.savedLine(distanceLabel(saved.distanceM), durationLabel(saved.durationS))}
              </AppText>
              {saved.placeName ? (
                <AppText tone="muted">
                  {saved.countsForLegend ? w.countedForLegend(saved.placeName, saved.laps) : w.notCounted(saved.placeName)}
                </AppText>
              ) : null}
              <Button label={w.seeLegends} variant="secondary" icon="trophy-outline" onPress={() => router.push('/maidan-legends')} />
            </Card>
          ) : null}
          <Button label={w.start} icon="play" fullWidth loading={busy} onPress={start} style={styles.mt16} />
          <Button label={w.seeLegends} variant="ghost" fullWidth onPress={() => router.push('/maidan-legends')} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  hero: { padding: space.xl, borderRadius: radius.xl, gap: space.xs },
  big: { fontVariant: ['tabular-nums'] },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  placePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  stats: { flexDirection: 'row', gap: space.md, marginTop: space.md },
  lapCard: { marginTop: space.md, gap: space.sm },
  track: { height: 10, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.primary },
  note: { marginTop: space.md },
  mt16: { marginTop: space.lg },
});
