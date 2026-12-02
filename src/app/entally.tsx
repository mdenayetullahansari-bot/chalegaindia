import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import { ENTALLY_ASSEMBLY } from '../data/entallyAssembly';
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

type Action = {
  icon: IconName;
  tone: Tone;
  title: string;
  text: string;
  route?: Href;
};

const ACTIONS: Action[] = [
  { icon: 'walk', tone: 'primary', title: 'Walk', text: 'Join walking challenges and build a daily habit.', route: '/walking' },
  { icon: 'heart', tone: 'danger', title: 'Health', text: 'Simple health and wellness habits.', route: '/explore' },
  { icon: 'people', tone: 'info', title: 'Community', text: 'See what people around Entally are doing together.' },
  { icon: 'flag', tone: 'streak', title: 'Civic', text: 'Report local issues and follow community action.' },
  { icon: 'happy', tone: 'points', title: 'Happiness', text: 'Small ideas for happier neighbours and neighbourhoods.' },
];

export default function EntallyScreen() {
  const router = useRouter();

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title="Entally" subtitle="Assembly 163" fallbackHref="/" />}
    >
      <Card variant="hero">
        <AppText variant="overline" tone="onDarkMuted">
          Entally · Assembly 163
        </AppText>
        <AppText variant="title" tone="onDark" style={styles.mt8}>
          {ENTALLY_ASSEMBLY.copy.title}
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt8}>
          {ENTALLY_ASSEMBLY.copy.subtitle}
        </AppText>
      </Card>

      <Card style={styles.mt12}>
        <View style={styles.row}>
          <IconBadge name="map" tone="neutral" />
          <View style={styles.flex}>
            <AppText variant="overline" tone="muted">
              KMC 2026 ward
            </AppText>
            <AppText variant="subheading">Being verified</AppText>
            <AppText variant="caption" tone="muted">
              {ENTALLY_ASSEMBLY.copy.wardNotice}
            </AppText>
          </View>
        </View>
      </Card>

      <SectionHeader title="Your Entally community" />
      <Card padded={false}>
        {ACTIONS.map((action, index) => (
          <ListRow
            key={action.title}
            divider={index > 0}
            icon={action.icon}
            tone={action.tone}
            title={action.title}
            subtitle={action.text}
            onPress={action.route ? () => router.push(action.route as Href) : undefined}
            trailing={action.route ? undefined : <StatusPill label="Coming soon" />}
          />
        ))}
      </Card>

      <Card variant="muted" style={styles.mt12}>
        <AppText variant="caption" tone="muted">
          Ward boundaries are kept separate from the Assembly layer, so the final KMC 2026
          notification can be added without rebuilding this page.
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
