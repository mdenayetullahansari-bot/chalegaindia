/** Small shared pieces for the Para Bodol screens. */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';

import { AppText, colors, palette, radius, space } from '@/ui';

export type ChipOption = { key: string; label: string };

export function ChipRow({
  options,
  value,
  onChange,
  scroll = true,
}: {
  options: ChipOption[];
  value: string;
  onChange: (key: string) => void;
  scroll?: boolean;
}) {
  const chips = options.map((o) => {
    const selected = o.key === value;
    return (
      <Pressable
        key={o.key}
        onPress={() => onChange(o.key)}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}
      >
        <AppText variant="caption" style={[styles.bold, { color: selected ? palette.white : colors.text }]}>
          {o.label}
        </AppText>
      </Pressable>
    );
  });
  if (!scroll) return <View style={styles.wrap}>{chips}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroller} contentContainerStyle={styles.chips}>
      {chips}
    </ScrollView>
  );
}

const CATEGORY_ICONS: Record<string, React.ComponentProps<typeof Ionicons>['name']> = {
  books: 'book',
  clothes: 'shirt',
  kids: 'happy',
  kitchen: 'restaurant',
  furniture: 'bed',
  plants: 'leaf',
  electronics: 'phone-portrait',
  sports: 'football',
  other: 'cube',
};

/** The item's photo, or its category icon when there is none. */
export function BodolThumb({ url, category, size }: { url: string | null; category: string; size: number }) {
  if (url) {
    return <Image source={{ uri: url }} style={[styles.thumb, { width: size, height: size }]} contentFit="cover" transition={150} />;
  }
  return (
    <View style={[styles.thumb, styles.thumbEmpty, { width: size, height: size }]}>
      <Ionicons name={CATEGORY_ICONS[category] ?? 'cube'} size={Math.round(size * 0.42)} color={colors.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  scroller: { marginHorizontal: -space.gutter },
  chips: { paddingHorizontal: space.gutter, gap: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: space.md + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: { backgroundColor: colors.hero, borderColor: colors.hero },
  pressed: { opacity: 0.8 },
  bold: { fontWeight: '700' },
  thumb: { borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
});
