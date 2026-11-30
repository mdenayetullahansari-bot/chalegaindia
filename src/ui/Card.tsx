import React from 'react';
import { Pressable, StyleSheet, View, ViewStyle } from 'react-native';

import { colors, elevation, radius, space } from './tokens';

export type CardVariant = 'default' | 'hero' | 'muted' | 'outline';

type CardProps = {
  children: React.ReactNode;
  variant?: CardVariant;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  padded?: boolean;
  style?: ViewStyle | ViewStyle[];
};

const variantStyle: Record<CardVariant, ViewStyle> = {
  default: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    ...elevation.card,
  },
  hero: {
    backgroundColor: colors.hero,
    borderColor: colors.hero,
  },
  muted: {
    backgroundColor: colors.surfaceMuted,
    borderColor: colors.surfaceMuted,
  },
  outline: {
    backgroundColor: 'transparent',
    borderColor: colors.borderStrong,
  },
};

/**
 * The one surface container. Pressable when `onPress` is given, so a card
 * never looks tappable without doing something.
 */
export function Card({
  children,
  variant = 'default',
  onPress,
  accessibilityLabel,
  accessibilityHint,
  padded = true,
  style,
}: CardProps) {
  const base = [
    styles.base,
    variantStyle[variant],
    padded && styles.padded,
    style,
  ];

  if (!onPress) {
    return <View style={base}>{children}</View>;
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [base, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  padded: { padding: space.lg },
  pressed: { opacity: 0.86, transform: [{ scale: 0.995 }] },
});
