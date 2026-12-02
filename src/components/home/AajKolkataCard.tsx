import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { formatHour, getKolkataWeather, KolkataWeather } from '@/lib/weather';
import { AppText, Card, Skeleton, StatusPill, colors, radius, space, tones } from '@/ui';

/** Short, original thoughts for the day, in Bengali with an English line. */
const THOUGHTS: { bn: string; en: string }[] = [
  { bn: 'ছোট পদক্ষেপ, বড় পরিবর্তন।', en: 'Small steps, big change.' },
  { bn: 'আজ পাড়াটা একটু হেঁটে দেখি।', en: 'Let’s take a walk around the para today.' },
  { bn: 'জল খেতে ভুলবেন না।', en: 'Don’t forget to drink water.' },
  { bn: 'সকালের হাওয়ায় মন ভালো থাকে।', en: 'Morning air keeps the mind happy.' },
  { bn: 'নিজের যত্ন নেওয়াও একটা কাজ।', en: 'Looking after yourself is work too.' },
  { bn: 'একসাথে হাঁটলে পথ ছোট লাগে।', en: 'The road feels shorter when we walk together.' },
  { bn: 'আজকের দিনটা আপনার।', en: 'Today is yours.' },
];

const thoughtForToday = () => {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((now.getTime() - start.getTime()) / 86400000);
  return THOUGHTS[dayOfYear % THOUGHTS.length];
};

const todayLabel = () =>
  new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

/**
 * "Aaj Kolkata": today's weather, the most comfortable time to walk and a
 * thought for the day. Weather comes from Open-Meteo; if it can't be
 * reached the card still shows the date and the thought.
 */
export function AajKolkataCard() {
  const [weather, setWeather] = useState<KolkataWeather | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const thought = thoughtForToday();

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getKolkataWeather()
        .then((w) => {
          if (!active) return;
          setWeather(w);
          setState('ready');
        })
        .catch((error) => {
          console.log('Aaj Kolkata: weather unavailable', error);
          if (active) setState('error');
        });
      return () => {
        active = false;
      };
    }, []),
  );

  const walk = weather?.bestWalk;
  const walkNowish = walk && !walk.tomorrow && walk.hour <= new Date().getHours();

  return (
    <Card style={styles.card} accessibilityLabel="Aaj Kolkata, today's weather and best time to walk">
      <View style={styles.headerRow}>
        <View style={styles.flex}>
          <AppText variant="overline" tone="primary">
            Aaj Kolkata
          </AppText>
          <AppText variant="caption" tone="muted" style={styles.mt2}>
            {todayLabel()}
          </AppText>
        </View>
        {state === 'ready' && weather ? (
          <View style={styles.tempRow}>
            <Ionicons name={weather.icon} size={22} color={colors.streak} />
            <AppText variant="metricSm" style={styles.tabular}>
              {weather.temperature}°
            </AppText>
          </View>
        ) : null}
      </View>

      {state === 'loading' ? (
        <View style={styles.mt12}>
          <Skeleton height={14} width="70%" />
          <Skeleton height={14} width="50%" style={styles.mt8} />
        </View>
      ) : null}

      {state === 'ready' && weather ? (
        <>
          <AppText variant="caption" tone="muted" style={styles.mt4}>
            {weather.condition} · Feels like {weather.feelsLike}° · Humidity {weather.humidity}%
          </AppText>

          {walk ? (
            <View style={styles.walkBox}>
              <Ionicons name="walk" size={18} color={colors.primary} />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">
                  {walkNowish
                    ? 'Good time to walk now'
                    : `Best time to walk: ${walk.tomorrow ? 'tomorrow ' : ''}${formatHour(walk.hour)}`}
                </AppText>
                <AppText variant="caption" tone="muted">
                  Feels like {walk.feelsLike}°, {walk.rainChance}% chance of rain
                </AppText>
              </View>
            </View>
          ) : null}

          {weather.heatWarning || weather.rainChanceNext3h >= 60 ? (
            <View style={styles.pills}>
              {weather.heatWarning ? (
                <StatusPill label="Very hot: walk early, carry water" tone="warning" icon="sunny" />
              ) : null}
              {weather.rainChanceNext3h >= 60 ? (
                <StatusPill label="Rain likely soon" tone="info" icon="umbrella" />
              ) : null}
            </View>
          ) : null}
        </>
      ) : null}

      {state === 'error' ? (
        <AppText variant="caption" tone="subtle" style={styles.mt4}>
          Weather isn’t available right now.
        </AppText>
      ) : null}

      <View style={styles.thought}>
        <AppText variant="bodyStrong">{thought.bn}</AppText>
        <AppText variant="caption" tone="muted">
          {thought.en}
        </AppText>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space.md },
  flex: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tempRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  tabular: { fontVariant: ['tabular-nums'] },
  mt2: { marginTop: space.xxs },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  walkBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: tones.primary.bg,
  },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  thought: {
    marginTop: space.md,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    gap: space.xxs,
  },
});
