import React from 'react';
import { StyleSheet, Text, TextProps, TextStyle } from 'react-native';

import { isRtl, useLanguage } from '@/lib/i18n';
import { toBengaliDigits, useBengaliDigits } from '@/lib/i18n/numerals';

import { withBengaliDigits } from './DigitText';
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
  // Urdu reads right to left: right-align it unless the screen asks for another alignment.
  const rtl = isRtl(useLanguage());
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
        rtl ? styles.rtl : null,
        align ? { textAlign: align } : null,
        style,
      ]}
    >
      {bengaliDigits ? withBengaliDigits(children) : children}
    </Text>
  );
}

const styles = StyleSheet.create({
  rtl: { writingDirection: 'rtl', textAlign: 'right' },
});

export const textStyles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
});
