/**
 * Bengali numerals for text that doesn't go through AppText.
 *
 * withBengaliDigits swaps 0–9 for ০–৯ in plain text children (nested elements
 * draw their own text). DigitText is a drop-in for React Native's Text that
 * does only that: no styles of its own, so screens with their own text styles
 * (orders, the story card) look the same. Like AppText, it keeps 0–9 for
 * `selectable` text and anything marked `latinDigits`.
 */
import React from 'react';
import { Text, TextProps } from 'react-native';

import { toBengaliDigits, useBengaliDigits } from '@/lib/i18n/numerals';

export function withBengaliDigits(children: React.ReactNode): React.ReactNode {
  if (typeof children === 'string') return toBengaliDigits(children);
  if (typeof children === 'number') return toBengaliDigits(String(children));
  if (!Array.isArray(children)) return children;
  // Children.map keeps keys stable for mixed text and elements ("Hi {name}, {n} steps").
  return React.Children.map(children, (child) =>
    typeof child === 'string' || typeof child === 'number' ? toBengaliDigits(String(child)) : child,
  );
}

export type DigitTextProps = TextProps & {
  /** Keep 0–9 even when the person shows numbers in Bengali digits (order numbers, phone numbers). */
  latinDigits?: boolean;
};

export function DigitText({ latinDigits, children, ...rest }: DigitTextProps) {
  const bengali = useBengaliDigits() && !latinDigits && !rest.selectable;
  return <Text {...rest}>{bengali ? withBengaliDigits(children) : children}</Text>;
}
