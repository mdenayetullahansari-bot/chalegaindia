/**
 * Festival walks: Kolkata's seasonal walks (Park Street at Christmas, the
 * Book Fair, Durga Puja pandals). Pick one, walk to its spots, check in by
 * GPS, and finish it for points.
 */
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { useT } from '@/lib/i18n';
import { shortDate } from '@/services/communityDayService';
import { listFestivalWalks, type FestivalWalk } from '@/services/festivalWalkService';
import { AppText, Card, EmptyState, ErrorState, LoadingState, ProgressBar, Screen, ScreenHeader, StatusPill, space } from '@/ui';

export default function FestivalWalksScreen() {
  const w = useT().festivalWalks;
  const router = useRouter();
  const [walks, setWalks] = useState<FestivalWalk[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setWalks(await listFestivalWalks());
    } catch (e) {
      console.warn('[FESTIVAL_WALKS] Load failed:', e);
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

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/para" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      {failed ? (
        <Card>
          <ErrorState title={w.errorTitle} message={w.errorBody} onRetry={load} />
        </Card>
      ) : walks.length === 0 ? (
        <Card>
          <EmptyState icon="sparkles-outline" title={w.emptyTitle} message={w.emptyBody} />
        </Card>
      ) : (
        walks.map((f) => {
          const status = f.finished ? w.finished : f.isOn ? w.onNow : w.startsOn(shortDate(f.startsOn));
          return (
            <Pressable
              key={f.id}
              onPress={() => router.push({ pathname: '/festival-walk', params: { id: f.id } })}
              accessibilityRole="button"
              style={styles.item}
            >
              <Card variant={f.isOn ? 'hero' : undefined} style={styles.gap}>
                <View style={styles.row}>
                  <AppText style={styles.emoji}>{f.emoji}</AppText>
                  <View style={styles.flex}>
                    <AppText variant="subheading" tone={f.isOn ? 'onDark' : 'default'}>
                      {f.title}
                    </AppText>
                    <AppText variant="caption" tone={f.isOn ? 'onDarkMuted' : 'muted'}>
                      {`${shortDate(f.startsOn)} – ${shortDate(f.endsOn)}`}
                    </AppText>
                  </View>
                  <StatusPill label={status} tone={f.finished ? 'success' : f.isOn ? 'points' : 'neutral'} />
                </View>
                <AppText tone={f.isOn ? 'onDarkMuted' : 'muted'}>{f.description}</AppText>
                <ProgressBar value={f.myVisits / f.minVisits} />
                <AppText variant="caption" tone={f.isOn ? 'onDarkMuted' : 'muted'}>
                  {`${f.perDay ? w.daysDone(Math.min(f.myVisits, f.minVisits), f.minVisits) : w.spotsDone(Math.min(f.myVisits, f.minVisits), f.minVisits)} · ${w.points(f.points)} · ${w.walkers(f.walkers)}`}
                </AppText>
              </Card>
            </Pressable>
          );
        })
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { marginBottom: space.md },
  gap: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1, gap: 2 },
  emoji: { fontSize: 32, lineHeight: 40 },
});
