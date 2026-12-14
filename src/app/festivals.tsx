/**
 * More → Festivals: Kolkata's festivals for the year, each with something to
 * do in the app (daily-use idea 6). The list is fixed in src/lib/festivals.ts.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FESTIVAL_ROUTES, festivalAction, kolkataToday, timing, upcomingFestivals, type Festival } from '@/lib/festivals';
import { useT } from '@/lib/i18n';
import { festivalDates, festivalWhen } from '@/components/festivals/festivalText';
import { AppText, Button, Card, EmptyState, Screen, ScreenHeader, SectionHeader, StatusPill, colors, space } from '@/ui';

function FestivalItem({ festival, today }: { festival: Festival; today: string }) {
  const t = useT();
  const router = useRouter();
  const when = festivalWhen(t, festival, today);
  const isOn = timing(festival, today)?.kind === 'now';

  return (
    <Card style={styles.item}>
      <View style={styles.row}>
        <Ionicons name={festival.icon} size={22} color={isOn ? colors.streak : colors.primary} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong">{t.festivals.names[festival.key]}</AppText>
          <AppText variant="caption" tone="muted">
            {festivalDates(t, festival)}
          </AppText>
        </View>
        {when ? <StatusPill label={when} tone={isOn ? 'streak' : 'neutral'} /> : null}
      </View>
      <AppText tone="muted" style={styles.mt8}>
        {t.festivals.tips[festival.key]}
      </AppText>
      {festival.moonDate ? (
        <AppText variant="caption" tone="subtle" style={styles.mt4}>
          {t.festivals.moonNote}
        </AppText>
      ) : null}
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

export default function FestivalsScreen() {
  const t = useT();
  const today = kolkataToday();
  const list = upcomingFestivals(today);
  const on = list.filter((x) => timing(x, today)?.kind === 'now');
  const later = list.filter((x) => timing(x, today)?.kind === 'soon');

  return (
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title={t.festivals.title} fallbackHref="/more" />}>
      <AppText tone="muted">{t.festivals.intro}</AppText>

      {list.length === 0 ? <EmptyState icon="calendar-outline" title={t.festivals.empty} /> : null}

      {on.length > 0 ? (
        <>
          <SectionHeader title={t.festivals.now} />
          {on.map((x) => (
            <FestivalItem key={x.id} festival={x} today={today} />
          ))}
        </>
      ) : null}

      {later.length > 0 ? (
        <>
          <SectionHeader title={t.festivals.comingUp} />
          {later.map((x) => (
            <FestivalItem key={x.id} festival={x} today={today} />
          ))}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
});
