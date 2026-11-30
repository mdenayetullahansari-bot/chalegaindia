import React from 'react';
import { StyleSheet, Text, TextProps, TextStyle } from 'react-native';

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
};

export function AppText({
  variant = 'body',
  tone = 'default',
  align,
  style,
  ...rest
}: AppTextProps) {
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[
        typeScale[variant] as TextStyle,
        { color: toneColor[tone] },
        align ? { textAlign: align } : null,
        style,
      ]}
    />
  );
}

export const textStyles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
});
