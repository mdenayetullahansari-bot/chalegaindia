import React from 'react';
import { StyleSheet, Text, TextProps, TextStyle } from 'react-native';

import { toBengaliDigits, useBengaliDigits } from '@/lib/i18n/numerals';

import { colors, type as typeScale, TypeVariant } from './tokens';

export type TextTone =
  | 'default'
  | 'muted'
  | 'subtle'
  | 'primary'
  | 'points'
  | 'streak'
  | 'success'
  | 'danger'
  | 'onDark'
  | 'onDarkMuted'
  | 'onDarkAccent';

const toneColor: Record<TextTone, string> = {
  default: colors.text,
  muted: colors.textMuted,
  subtle: colors.textSubtle,
  primary: colors.primary,
  points: colors.points,
  streak: colors.streak,
  success: colors.success,
  danger: colors.danger,
  onDark: colors.textOnDark,
  onDarkMuted: colors.textOnDarkMuted,
  onDarkAccent: colors.primaryOnDark,
};

export type AppTextProps = TextProps & {
  variant?: TypeVariant;
  tone?: TextTone;
  align?: TextStyle['textAlign'];
  /**
   * Keep 0–9 even when the person shows numbers in Bengali digits (codes,
   * phone numbers to dial). `selectable` text keeps 0–9 too, since people copy it.
   */
  latinDigits?: boolean;
};

/** Swaps the digits in plain text children; nested elements draw their own text. */
function withBengaliDigits(children: React.ReactNode): React.ReactNode {
  if (typeof children === 'string') return toBengaliDigits(children);
  if (typeof children === 'number') return toBengaliDigits(String(children));
  if (!Array.isArray(children)) return children;
  // Children.map keeps keys stable for mixed text and elements ("Hi {name}, {n} steps").
  return React.Children.map(children, (child) =>
    typeof child === 'string' || typeof child === 'number' ? toBengaliDigits(String(child)) : child,
  );
}

export function AppText({
  variant = 'body',
  tone = 'default',
  align,
  latinDigits,
  style,
  children,
  ...rest
}: AppTextProps) {
  const bengaliDigits = useBengaliDigits() && !latinDigits && !rest.selectable;
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      {...rest}
      accessibilityLabel={
        bengaliDigits && rest.accessibilityLabel ? toBengaliDigits(rest.accessibilityLabel) : rest.accessibilityLabel
      }
      style={[
        typeScale[variant] as TextStyle,
        { color: toneColor[tone] },
        align ? { textAlign: align } : null,
        style,
      ]}
    >
      {bengaliDigits ? withBengaliDigits(children) : children}
    </Text>
  );
}

export const textStyles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
});
