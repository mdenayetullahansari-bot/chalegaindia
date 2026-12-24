import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { AppText } from './AppText';
import { colors, palette, radius, space, touch } from './tokens';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'danger'
  | 'onDark';

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  icon?: IconName;
  iconPosition?: 'left' | 'right';
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  accessibilityHint?: string;
  style?: ViewStyle;
};

const variants: Record<
  ButtonVariant,
  { bg: string; fg: string; border?: string; pressedBg: string }
> = {
  primary: { bg: colors.primary, fg: palette.white, pressedBg: '#A33823' },
  secondary: {
    bg: colors.surface,
    fg: colors.text,
    border: colors.borderStrong,
    pressedBg: colors.surfaceMuted,
  },
  ghost: { bg: 'transparent', fg: colors.primary, pressedBg: colors.primarySoft },
  // Outlined, so a destructive button never looks like the terracotta main button.
  danger: { bg: colors.surface, fg: colors.danger, border: colors.danger, pressedBg: colors.dangerSoft },
  onDark: { bg: palette.tealBright, fg: palette.midnight, pressedBg: '#DB9530' },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  iconPosition = 'left',
  loading = false,
  disabled = false,
  fullWidth = false,
  accessibilityHint,
  style,
}: ButtonProps) {
  const v = variants[variant];
  const inactive = disabled || loading;

  const iconEl = icon ? (
    <Ionicons name={icon} size={size === 'sm' ? 16 : 18} color={v.fg} />
  ) : null;

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        size === 'sm' ? styles.sm : styles.md,
        {
          backgroundColor: pressed && !inactive ? v.pressedBg : v.bg,
          borderColor: v.border ?? 'transparent',
        },
        fullWidth && styles.full,
        inactive && styles.inactive,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={styles.row}>
          {iconPosition === 'left' && iconEl}
          <AppText
            variant={size === 'sm' ? 'caption' : 'bodyStrong'}
            style={{ color: v.fg, fontWeight: '700' }}
            numberOfLines={1}
          >
            {label}
          </AppText>
          {iconPosition === 'right' && iconEl}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  md: { minHeight: touch.min, paddingHorizontal: space.xl },
  sm: { minHeight: 36, paddingHorizontal: space.md },
  full: { alignSelf: 'stretch' },
  inactive: { opacity: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
