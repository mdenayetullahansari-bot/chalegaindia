import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { AppText } from './AppText';
import { IconName } from './IconBadge';
import { colors, radius, space, Tone, tones } from './tokens';

/* ---------------------------------------------------------------- */
/* SectionHeader                                                    */
/* ---------------------------------------------------------------- */

type SectionHeaderProps = {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function SectionHeader({ title, actionLabel, onAction }: SectionHeaderProps) {
  return (
    <View style={styles.section}>
      <AppText variant="heading" accessibilityRole="header" style={styles.flex}>
        {title}
      </AppText>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="link"
          hitSlop={12}
          style={({ pressed }) => pressed && styles.pressedText}
        >
          <AppText variant="caption" tone="primary" style={styles.bold}>
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------------- */
/* StatusPill                                                       */
/* ---------------------------------------------------------------- */

type StatusPillProps = {
  label: string;
  tone?: Tone;
  icon?: IconName;
};

export function StatusPill({ label, tone = 'neutral', icon }: StatusPillProps) {
  const t = tones[tone];
  return (
    <View style={[styles.pill, { backgroundColor: t.bg }]}>
      {icon ? <Ionicons name={icon} size={13} color={t.fg} /> : null}
      <AppText variant="caption" style={[styles.bold, { color: t.fg }]}>
        {label}
      </AppText>
    </View>
  );
}

/* ---------------------------------------------------------------- */
/* Stat                                                             */
/* ---------------------------------------------------------------- */

type StatProps = {
  label: string;
  value: string;
  icon?: IconName;
  tone?: Tone;
  hint?: string;
  onPress?: () => void;
};

/** Compact metric tile. Use 2–3 per row inside a `View style={{flexDirection:'row', gap}}`. */
export function Stat({ label, value, icon, tone = 'primary', hint, onPress }: StatProps) {
  const t = tones[tone];
  const body = (
    <>
      <View style={styles.statTop}>
        {icon ? <Ionicons name={icon} size={16} color={t.fg} /> : null}
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {label}
        </AppText>
      </View>
      <AppText variant="metricSm" numberOfLines={1} style={styles.tabular}>
        {value}
      </AppText>
      {hint ? (
        <AppText variant="caption" tone="subtle" numberOfLines={1}>
          {hint}
        </AppText>
      ) : null}
    </>
  );

  if (!onPress) {
    return <View style={styles.stat}>{body}</View>;
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}${hint ? `. ${hint}` : ''}`}
      style={({ pressed }) => [styles.stat, pressed && styles.pressedTile]}
    >
      {body}
    </Pressable>
  );
}

/* ---------------------------------------------------------------- */
/* Tile — square quick action                                       */
/* ---------------------------------------------------------------- */

type TileProps = {
  label: string;
  icon: IconName;
  tone?: Tone;
  onPress: () => void;
};

export function Tile({ label, icon, tone = 'primary', onPress }: TileProps) {
  const t = tones[tone];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.tile, pressed && styles.pressedTile]}
    >
      <View style={[styles.tileIcon, { backgroundColor: t.bg }]}>
        <Ionicons name={icon} size={22} color={t.fg} />
      </View>
      <AppText variant="caption" style={styles.bold} numberOfLines={1}>
        {label}
      </AppText>
    </Pressable>
  );
}

/* ---------------------------------------------------------------- */
/* Divider / Spacer                                                 */
/* ---------------------------------------------------------------- */

export function Divider() {
  return <View style={styles.divider} />;
}

export function Spacer({ size = space.lg }: { size?: number }) {
  return <View style={{ height: size }} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  section: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space.xxl,
    marginBottom: space.md,
  },
  pressedText: { opacity: 0.6 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  stat: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    gap: 2,
  },
  statTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pressedTile: { backgroundColor: colors.surfaceMuted },
  tile: {
    flex: 1,
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.md,
    borderRadius: radius.lg,
  },
  tileIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: space.md,
  },
});
