import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { radius, Tone, tones } from './tokens';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

type IconBadgeProps = {
  name: IconName;
  tone?: Tone;
  size?: 'sm' | 'md' | 'lg';
  /** Override colours, e.g. on dark hero surfaces. */
  color?: string;
  background?: string;
};

const dims = {
  sm: { box: 32, icon: 17 },
  md: { box: 42, icon: 21 },
  lg: { box: 52, icon: 26 },
};

/** Ionicon on a soft tinted square. The only icon treatment in the app. */
export function IconBadge({
  name,
  tone = 'primary',
  size = 'md',
  color,
  background,
}: IconBadgeProps) {
  const t = tones[tone];
  const d = dims[size];

  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        styles.box,
        {
          width: d.box,
          height: d.box,
          backgroundColor: background ?? t.bg,
        },
      ]}
    >
      <Ionicons name={name} size={d.icon} color={color ?? t.fg} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
