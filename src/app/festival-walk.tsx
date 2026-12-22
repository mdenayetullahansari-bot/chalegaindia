/**
 * One festival walk: its spots with directions, and a check-in button that
 * works only when the phone's GPS is at the spot.
 */
import React, { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';

import { notify } from '@/components/admin/adminDialogs';
import { getStrings, useT } from '@/lib/i18n';
import { shortDate } from '@/services/communityDayService';
import {
  checkInFestivalSpot,
  getFestivalSpots,
  listFestivalWalks,
  mapsUrl,
  type FestivalSpot,
  type FestivalWalk,
} from '@/services/festivalWalkService';
import { AppText, Button, Card, ErrorState, LoadingState, ProgressBar, Screen, ScreenHeader, StatusPill, colors, space } from '@/ui';

const fw = () => getStrings().festivalWalks;

function messageOf(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'object' && e && 'message' in e) return String((e as { message: unknown }).message);
  return '';
}

export default function FestivalWalkScreen() {
  const w = useT().festivalWalks;
  const { id } = useLocalSearchParams<{ id?: string }>();
  const walkId = typeof id === 'string' ? id : '';
  const [walk, setWalk] = useState<FestivalWalk | null>(null);
  const [spots, setSpots] = useState<FestivalSpot[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [working, setWorking] = useState('');

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [all, list] = await Promise.all([listFestivalWalks(), getFestivalSpots(walkId)]);
      const found = all.find((x) => x.id === walkId) ?? null;
      if (!found) throw new Error('not found');
      setWalk(found);
      setSpots(list);
    } catch (e) {
      console.warn('[FESTIVAL_WALK] Load failed:', e);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [walkId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const checkIn = async (spot: FestivalSpot) => {
    try {
      setWorking(spot.id);
      const result = await checkInFestivalSpot(spot.id);
      if (result.kind === 'no_location') notify(fw().noLocation, fw().title);
      else if (result.kind === 'far') notify(fw().tooFar(result.distanceM.toLocaleString('en-IN')), fw().title);
      else if (result.points > 0) notify(fw().finishedNotice(result.points), fw().title);
      else notify(result.already ? fw().alreadyHere : fw().checkedIn, fw().title);
      await load();
    } catch (e) {
      const msg = messageOf(e);
      notify(msg.includes('minute') ? fw().waitMinute : msg.includes('not on') ? fw().notOn : fw().checkInFailed, fw().title);
    } finally {
      setWorking('');
    }
  };

  const header = <ScreenHeader title={walk?.title ?? w.title} subtitle={w.subtitle} fallbackHref="/festival-walks" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (failed || !walk) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={w.errorTitle} message={w.errorBody} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const done = Math.min(walk.myVisits, walk.minVisits);

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card variant="hero" style={styles.gap}>
        <AppText style={styles.emoji}>{walk.emoji}</AppText>
        <AppText variant="title" tone="onDark">
          {walk.title}
        </AppText>
        <AppText tone="onDarkMuted">{`${shortDate(walk.startsOn)} – ${shortDate(walk.endsOn)}`}</AppText>
        <AppText tone="onDarkMuted">{walk.description}</AppText>
        <ProgressBar value={done / walk.minVisits} />
        <AppText tone="onDark">
          {walk.finished
            ? w.finishedLine(walk.points)
            : walk.perDay
              ? w.daysToGo(walk.minVisits - done, walk.points)
              : w.spotsToGo(walk.minVisits - done, walk.points)}
        </AppText>
      </Card>

      {!walk.isOn && !walk.finished ? (
        <Card variant="muted" style={styles.mt}>
          <AppText variant="caption" tone="muted">
            {w.notOnYet(shortDate(walk.startsOn))}
          </AppText>
        </Card>
      ) : null}

      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {w.spotsTitle}
      </AppText>
      {spots.map((s) => {
        const visitedLabel = walk.perDay ? (s.visitedToday ? w.todayDone : null) : s.visited ? w.visited : null;
        return (
          <Card key={s.id} style={[styles.gap, styles.spot]}>
            <View style={styles.row}>
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{s.name}</AppText>
                {s.note ? (
                  <AppText variant="caption" tone="muted">
                    {s.note}
                  </AppText>
                ) : null}
              </View>
              {visitedLabel ? <StatusPill label={visitedLabel} tone="success" icon="checkmark-circle" /> : null}
            </View>
            <View style={styles.actions}>
              {!visitedLabel && walk.isOn ? (
                <Button label={w.checkIn} icon="location" size="sm" loading={working === s.id} disabled={!!working} onPress={() => checkIn(s)} />
              ) : null}
              <Button
                label={w.directions}
                icon="navigate"
                size="sm"
                variant="secondary"
                onPress={() => Linking.openURL(mapsUrl(s)).catch(() => undefined)}
              />
            </View>
          </Card>
        );
      })}

      <AppText variant="caption" tone="muted" style={styles.mt}>
        {w.howItWorks}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  mt: { marginTop: space.lg },
  section: { marginTop: space.xxl, marginBottom: space.md },
  spot: { marginBottom: space.md, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  emoji: { fontSize: 40, lineHeight: 48 },
});
