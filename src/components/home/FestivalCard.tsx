/**
 * Home: the next Kolkata festival, from two weeks before it until it ends
 * (daily-use idea 6). Hidden the rest of the time.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FESTIVAL_ROUTES, festivalAction, festivalForHome, kolkataToday } from '@/lib/festivals';
import { useT } from '@/lib/i18n';
import { festivalDates, festivalWhen } from '@/components/festivals/festivalText';
import { AppText, Button, Card, StatusPill, colors, space } from '@/ui';

export function FestivalCard() {
  const t = useT();
  const router = useRouter();
  const today = kolkataToday();
  const festival = festivalForHome(today);
  if (!festival) return null;

  const name = t.festivals.names[festival.key];
  const when = festivalWhen(t, festival, today) ?? '';

  return (
    <Card
      style={styles.card}
      onPress={() => router.push('/festivals')}
      accessibilityLabel={t.festivals.cardLabel(name, when)}
    >
      <View style={styles.row}>
        <Ionicons name={festival.icon} size={22} color={colors.streak} />
        <View style={styles.flex}>
          <AppText variant="overline" tone="primary">
            {t.festivals.homeOverline}
          </AppText>
          <AppText variant="bodyStrong">{name}</AppText>
          <AppText variant="caption" tone="muted">
            {festivalDates(t, festival)}
          </AppText>
        </View>
        <StatusPill label={when} tone="streak" />
      </View>
      <AppText tone="muted" style={styles.mt8}>
        {t.festivals.tips[festival.key]}
      </AppText>
      <Button
        label={t.festivals.actions[festivalAction(festival)]}
        variant="secondary"
        size="sm"
        onPress={() => router.push(FESTIVAL_ROUTES[festivalAction(festival)] as Href)}
        style={styles.mt12}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
});
