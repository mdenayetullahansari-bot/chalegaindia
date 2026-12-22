/**
 * Sunday story: "Your week in Kolkata". On Sunday it shows this week, on
 * other days last week. Opened from the Sunday evening push, the Today card
 * and Me. Share sends a short text the person can post on WhatsApp.
 */
import React, { useCallback, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT, type Strings } from '@/lib/i18n';
import { getMyWeek, type MyWeek } from '@/services/progressService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, ErrorState, LoadingState, Screen, colors, palette, radius, space } from '@/ui';

const fmt = (n: number) => Math.round(n).toLocaleString('en-IN');

function dayLabel(day: string, opts: Intl.DateTimeFormatOptions): string {
  const d = new Date(`${day}T00:00:00`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString('en-IN', opts);
}

/** A Kolkata picture of the distance, rough on purpose ("about"). */
export function distanceLine(km: number, w: Strings['weekStory']): string | null {
  if (km < 0.7) return null;
  if (km < 5) return w.bridge(Math.max(1, Math.round(km / 0.705)));
  const times = km / 32;
  return times < 1 ? w.metroPart(Math.round(times * 100)) : w.metroTimes(times.toFixed(1).replace(/\.0$/, ''));
}

export default function WeekStory() {
  const t = useT();
  const w = t.weekStory;
  const router = useRouter();
  const [data, setData] = useState<MyWeek | null>(null);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setError('');
      getMyWeek()
        .then((d) => active && setData(d))
        .catch((e) => active && setError(errorMessage(e, w.loadFailed)));
      return () => {
        active = false;
      };
    }, [w.loadFailed]),
  );

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const share = async (d: MyWeek) => {
    try {
      await Share.share({ message: w.shareText(d.km.toFixed(1), d.daysWalked, fmt(d.steps)) });
    } catch {
      // The person closed the share sheet.
    }
  };

  const range = data
    ? `${dayLabel(data.weekStart, { day: 'numeric', month: 'short' })} – ${dayLabel(data.weekEnd, { day: 'numeric', month: 'short' })}`
    : '';

  return (
    <Screen background={colors.hero} edges={['top', 'bottom']} scroll={!!data}>
      <View style={styles.top}>
        <AppText variant="caption" tone="onDarkMuted">
          {data ? (data.complete ? w.weekOf(range) : w.soFar(range)) : w.title}
        </AppText>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={w.close} hitSlop={8} style={styles.close}>
          <Ionicons name="close" size={22} color={colors.textOnDarkMuted} />
        </Pressable>
      </View>

      {error ? (
        <ErrorState title={w.loadFailed} message={error} />
      ) : !data ? (
        <LoadingState label={w.loading} />
      ) : data.steps === 0 ? (
        <View style={styles.empty}>
          <AppText variant="title" tone="onDark">
            {w.emptyTitle}
          </AppText>
          <AppText tone="onDarkMuted">{w.emptyBody}</AppText>
          <Button label={w.startWalking} icon="walk" variant="onDark" onPress={() => router.replace('/walking')} />
        </View>
      ) : (
        <View style={styles.body}>
          <View style={styles.hero}>
            <AppText variant="overline" tone="onDarkAccent">
              {w.youWalked}
            </AppText>
            <AppText style={styles.km} tone="onDark">
              {w.km(data.km.toFixed(1))}
            </AppText>
            {distanceLine(data.km, w) ? (
              <AppText variant="subheading" tone="onDarkMuted">
                {distanceLine(data.km, w)}
              </AppText>
            ) : null}
            <AppText variant="caption" tone="onDarkMuted">
              {w.steps(fmt(data.steps))}
            </AppText>
          </View>

          <View style={styles.tiles}>
            <View style={styles.tile}>
              <AppText style={[styles.tileValue, { color: palette.yellowBright }]}>{`${data.daysWalked} / 7`}</AppText>
              <AppText variant="caption" tone="onDarkMuted">
                {w.daysWalked}
              </AppText>
            </View>
            <View style={styles.tile}>
              <AppText style={[styles.tileValue, { color: palette.tealBright }]}>
                {data.rank == null
                  ? '—'
                  : data.prevRank != null && data.prevRank > data.rank
                    ? `↑ ${data.prevRank - data.rank}`
                    : `#${data.rank}`}
              </AppText>
              <AppText variant="caption" tone="onDarkMuted">
                {data.rank == null
                  ? w.noWard
                  : data.prevRank != null && data.prevRank > data.rank
                    ? w.placesUp(data.ward ?? 0)
                    : w.placeInWard(data.ward ?? 0, data.wardWalkers)}
              </AppText>
            </View>
            <View style={styles.tile}>
              <AppText style={[styles.tileValue, { color: palette.orangeBright }]}>{String(data.shabash)}</AppText>
              <AppText variant="caption" tone="onDarkMuted">
                {w.shabash}
              </AppText>
            </View>
            <View style={styles.tile}>
              {data.wardRank != null ? (
                <>
                  <AppText style={[styles.tileValue, { color: palette.limeBright }]}>{`#${data.wardRank}`}</AppText>
                  <AppText variant="caption" tone="onDarkMuted">
                    {w.wardPlace(data.ward ?? 0, data.wards ?? 0)}
                  </AppText>
                </>
              ) : (
                <>
                  <AppText style={[styles.tileValue, { color: palette.limeBright }]}>{String(data.goalDays)}</AppText>
                  <AppText variant="caption" tone="onDarkMuted">
                    {w.goalDays}
                  </AppText>
                </>
              )}
            </View>
          </View>

          {data.best ? (
            <View style={styles.best}>
              <Ionicons name="star" size={24} color={palette.yellow} />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{w.bestDay(dayLabel(data.best.day, { weekday: 'long' }))}</AppText>
                <AppText variant="caption" tone="muted">
                  {w.bestSteps(fmt(data.best.steps))}
                  {data.laps > 0 ? ` · ${w.laps(data.laps)}` : ''}
                </AppText>
              </View>
            </View>
          ) : null}

          <AppText tone="onDarkMuted" style={styles.versus}>
            {data.prevSteps === 0
              ? w.firstWeek
              : data.steps >= data.prevSteps
                ? w.moreThanLast(Math.round(((data.steps - data.prevSteps) / data.prevSteps) * 100))
                : w.lessThanLast}
          </AppText>

          <View style={styles.actions}>
            <Button label={w.share} icon="share-social" variant="onDark" onPress={() => share(data)} style={styles.flex} />
          </View>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.sm },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  empty: { gap: space.lg, marginTop: space.xxl },
  body: { gap: space.lg, paddingBottom: space.xl },
  hero: { gap: space.sm, marginTop: space.lg },
  km: { fontSize: 56, lineHeight: 62, fontWeight: '800' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: { flexBasis: '46%', flexGrow: 1, backgroundColor: colors.heroRaised, borderRadius: radius.lg, padding: space.lg, gap: 4 },
  tileValue: { fontSize: 28, lineHeight: 34, fontWeight: '800' },
  best: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: palette.yellowSoft, borderRadius: radius.lg, padding: space.lg },
  flex: { flex: 1, gap: 2 },
  versus: { textAlign: 'center' },
  actions: { flexDirection: 'row', gap: space.md },
});
