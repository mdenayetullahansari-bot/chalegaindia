/** One heritage trail: its stops in walking order, each with a story and directions (daily-use idea 10). */
import React, { useCallback, useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';

import {
  isTrailDone,
  loadTrailProgress,
  setStopVisited,
  stopMapUrl,
  trailByKey,
  visitedCount,
  type StopKey,
  type TrailProgress,
} from '@/lib/heritageTrails';
import { useT } from '@/lib/i18n';
import { AppText, Button, Card, EmptyState, ProgressBar, Screen, ScreenHeader, StatusPill, space } from '@/ui';

export default function HeritageTrailScreen() {
  const t = useT();
  const params = useLocalSearchParams<{ key?: string }>();
  const trail = trailByKey(typeof params.key === 'string' ? params.key : undefined);
  const [progress, setProgress] = useState<TrailProgress>({});

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadTrailProgress().then((p) => {
        if (active) setProgress(p);
      });
      return () => {
        active = false;
      };
    }, []),
  );

  if (!trail) {
    return (
      <Screen edges={['top', 'bottom']} header={<ScreenHeader title={t.trails.title} fallbackHref="/heritage-trails" />}>
        <EmptyState icon="map-outline" title={t.trails.notFound} />
      </Screen>
    );
  }

  const toggle = async (stop: StopKey) => {
    const wasDone = isTrailDone(trail, progress);
    const next = await setStopVisited(stop, !progress[stop]);
    setProgress(next);
    if (!wasDone && isTrailDone(trail, next)) Alert.alert(t.trails.doneTitle, t.trails.doneBody);
  };

  const done = visitedCount(trail, progress);
  const total = trail.stops.length;

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title={t.trails.names[trail.key]} fallbackHref="/heritage-trails" />}
    >
      <AppText tone="muted">{t.trails.areas[trail.key]}</AppText>
      <View style={styles.mt12}>
        <ProgressBar value={done / total} accessibilityLabel={t.trails.progress(done, total)} />
      </View>
      <AppText variant="caption" tone="muted" style={styles.mt4}>
        {t.trails.progress(done, total)}
      </AppText>

      {trail.stops.map((stop, index) => {
        const visited = progress[stop] === true;
        const name = t.trails.stops[stop];
        return (
          <Card key={stop} style={styles.card}>
            <View style={styles.row}>
              <AppText variant="overline" tone="primary" style={styles.flex}>
                {`${index + 1}. ${name}`}
              </AppText>
              {visited ? <StatusPill label={t.trails.visited} tone="success" icon="checkmark" /> : null}
            </View>
            <AppText style={styles.mt8}>{t.trails.stories[stop]}</AppText>
            <View style={styles.buttons}>
              <Button
                label={t.trails.directions}
                icon="navigate"
                variant="secondary"
                size="sm"
                onPress={() => void Linking.openURL(stopMapUrl(stop))}
              />
              <Button
                label={visited ? t.trails.visited : t.trails.beenHere}
                icon={visited ? 'checkmark-circle' : 'location'}
                variant={visited ? 'ghost' : 'primary'}
                size="sm"
                accessibilityHint={visited ? t.trails.undoLabel(name) : undefined}
                onPress={() => void toggle(stop)}
              />
            </View>
          </Card>
        );
      })}

      <AppText variant="caption" tone="subtle" style={styles.mt12}>
        {t.trails.note}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
});
