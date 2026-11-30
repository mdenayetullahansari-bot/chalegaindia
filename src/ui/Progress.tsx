import React from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, radius } from './tokens';

type ProgressBarProps = {
  /** 0..1 */
  value: number;
  color?: string;
  track?: string;
  height?: number;
  accessibilityLabel?: string;
};

export function ProgressBar({
  value,
  color = colors.primary,
  track = colors.surfaceMuted,
  height = 8,
  accessibilityLabel,
}: ProgressBarProps) {
  const clamped = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  const pct = Math.round(clamped * 100);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={[styles.track, { height, backgroundColor: track }]}
    >
      <View
        style={[
          styles.fill,
          { width: `${pct}%`, backgroundColor: color },
        ]}
      />
    </View>
  );
}

type SegmentedProgressProps = {
  total: number;
  filled: number;
  color?: string;
  track?: string;
  accessibilityLabel?: string;
};

/** Discrete progress, e.g. glasses of water or days of a week. */
export function SegmentedProgress({
  total,
  filled,
  color = colors.info,
  track = colors.surfaceMuted,
  accessibilityLabel,
}: SegmentedProgressProps) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: total, now: Math.min(filled, total) }}
      style={styles.segments}
    >
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          style={[
            styles.segment,
            { backgroundColor: i < filled ? color : track },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: radius.pill },
  segments: { flexDirection: 'row', gap: 4 },
  segment: { flex: 1, height: 8, borderRadius: radius.pill },
});
