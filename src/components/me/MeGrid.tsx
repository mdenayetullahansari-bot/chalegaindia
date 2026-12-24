/**
 * The Me screen's sections as a compact grid: four icon tiles per row, the
 * name under each. Replaces long lists so everything fits in a few screens.
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Card, IconBadge, colors, radius, space, tones, type IconName, type Tone } from '@/ui';

export type MeTile = {
  key: string;
  icon: IconName;
  tone: Tone;
  label: string;
  /** Read out with the label; the short subtitle the old list showed. */
  hint?: string;
  /** Small tag on the tile, e.g. "Soon". */
  tag?: string;
  onPress?: () => void;
};

export function MeGrid({ tiles }: { tiles: MeTile[] }) {
  if (tiles.length === 0) return null;
  return (
    <Card padded={false} style={styles.card}>
      <View style={styles.grid}>
        {tiles.map((tile) => (
          <Pressable
            key={tile.key}
            onPress={tile.onPress}
            disabled={!tile.onPress}
            accessibilityRole="button"
            accessibilityLabel={[tile.label, tile.tag, tile.hint].filter(Boolean).join('. ')}
            style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
          >
            <IconBadge name={tile.icon} tone={tile.tone} size="md" />
            <AppText variant="caption" align="center" numberOfLines={2} style={styles.label}>
              {tile.label}
            </AppText>
            {tile.tag ? (
              <View style={styles.tag}>
                <AppText variant="caption" style={styles.tagText} numberOfLines={1}>
                  {tile.tag}
                </AppText>
              </View>
            ) : null}
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: {
    width: '25%',
    minHeight: 92,
    alignItems: 'center',
    paddingHorizontal: space.xxs,
    paddingVertical: space.sm,
    gap: space.xs,
    borderRadius: radius.md,
  },
  pressed: { backgroundColor: colors.surfaceMuted },
  label: { color: colors.text, fontWeight: '600', lineHeight: 16 },
  tag: { backgroundColor: tones.streak.bg, borderRadius: radius.pill, paddingHorizontal: 6 },
  tagText: { color: tones.streak.fg, fontSize: 10, lineHeight: 14, fontWeight: '700' },
});
