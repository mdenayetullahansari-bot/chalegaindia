import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import {
  AppText,
  Card,
  IconBadge,
  ListRow,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  space,
} from '@/ui';
import type { IconName, Tone } from '@/ui';
import { useT } from '@/lib/i18n';

type ActionKey = 'walk' | 'health' | 'community' | 'civic' | 'happiness';

/** Title and text come from t.entally.actions. */
type Action = {
  key: ActionKey;
  icon: IconName;
  tone: Tone;
  route?: Href;
};

const ACTIONS: Action[] = [
  { key: 'walk', icon: 'walk', tone: 'primary', route: '/walking' },
  { key: 'health', icon: 'heart', tone: 'danger', route: '/explore' },
  { key: 'community', icon: 'people', tone: 'info' },
  { key: 'civic', icon: 'flag', tone: 'streak' },
  { key: 'happiness', icon: 'happy', tone: 'points' },
];

export default function EntallyScreen() {
  const router = useRouter();
  const w = useT().entally;

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/" />}
    >
      <Card variant="hero">
        <AppText variant="overline" tone="onDarkMuted">
          {w.overline}
        </AppText>
        <AppText variant="title" tone="onDark" style={styles.mt8}>
          {w.heroTitle}
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt8}>
          {w.heroBody}
        </AppText>
      </Card>

      <Card style={styles.mt12}>
        <View style={styles.row}>
          <IconBadge name="map" tone="neutral" />
          <View style={styles.flex}>
            <AppText variant="overline" tone="muted">
              {w.wardLabel}
            </AppText>
            <AppText variant="subheading">{w.beingVerified}</AppText>
            <AppText variant="caption" tone="muted">
              {w.wardNotice}
            </AppText>
          </View>
        </View>
      </Card>

      <SectionHeader title={w.community} />
      <Card padded={false}>
        {ACTIONS.map((action, index) => (
          <ListRow
            key={action.key}
            divider={index > 0}
            icon={action.icon}
            tone={action.tone}
            title={w.actions[action.key].title}
            subtitle={w.actions[action.key].text}
            onPress={action.route ? () => router.push(action.route as Href) : undefined}
            trailing={action.route ? undefined : <StatusPill label={w.comingSoon} />}
          />
        ))}
      </Card>

      <Card variant="muted" style={styles.mt12}>
        <AppText variant="caption" tone="muted">
          {w.note}
        </AppText>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
});
