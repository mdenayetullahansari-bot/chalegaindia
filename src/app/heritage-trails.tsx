/** More → Heritage walks: the trails, with progress and badges (daily-use idea 10). */
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { TRAILS, isTrailDone, loadTrailProgress, visitedCount, type TrailProgress } from '@/lib/heritageTrails';
import { useT } from '@/lib/i18n';
import { AppText, Card, ProgressBar, Screen, ScreenHeader, StatusPill, colors, space } from '@/ui';

export default function HeritageTrailsScreen() {
  const t = useT();
  const router = useRouter();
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

  return (
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title={t.trails.title} fallbackHref="/more" />}>
      <AppText tone="muted">{t.trails.intro}</AppText>

      {TRAILS.map((trail) => {
        const done = visitedCount(trail, progress);
        const total = trail.stops.length;
        const complete = isTrailDone(trail, progress);
        const name = t.trails.names[trail.key];
        return (
          <Card
            key={trail.key}
            style={styles.card}
            onPress={() => router.push({ pathname: '/heritage-trail', params: { key: trail.key } })}
            accessibilityLabel={`${name}. ${t.trails.progress(done, total)}`}
          >
            <View style={styles.row}>
              <Ionicons name={trail.icon} size={24} color={complete ? colors.streak : colors.primary} />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{name}</AppText>
                <AppText variant="caption" tone="muted">
                  {t.trails.areas[trail.key]} · {t.trails.stopsCount(total)}
                </AppText>
              </View>
              {complete ? <StatusPill label={t.trails.badge} tone="streak" icon="ribbon" /> : null}
            </View>
            <View style={styles.mt12}>
              <ProgressBar value={done / total} accessibilityLabel={t.trails.progress(done, total)} />
            </View>
            <AppText variant="caption" tone="muted" style={styles.mt4}>
              {t.trails.progress(done, total)}
            </AppText>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  mt4: { marginTop: space.xs },
  mt12: { marginTop: space.md },
});
