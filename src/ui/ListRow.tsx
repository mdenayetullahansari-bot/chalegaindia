import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { AppText } from './AppText';
import { IconBadge, IconName } from './IconBadge';
import { colors, space, Tone, touch } from './tokens';

type ListRowProps = {
  title: string;
  subtitle?: string;
  icon?: IconName;
  tone?: Tone;
  /** Short trailing value such as a count or status. */
  value?: string;
  trailing?: React.ReactNode;
  onPress?: () => void;
  /** Hide the chevron even when pressable (e.g. for destructive rows). */
  chevron?: boolean;
  destructive?: boolean;
  divider?: boolean;
};

/**
 * A row inside a grouped `Card padded={false}`. Use for menus, settings and
 * any list of navigable items.
 */
export function ListRow({
  title,
  subtitle,
  icon,
  tone = 'primary',
  value,
  trailing,
  onPress,
  chevron = true,
  destructive = false,
  divider = false,
}: ListRowProps) {
  const content = (
    <>
      {icon ? (
        <IconBadge name={icon} tone={destructive ? 'danger' : tone} size="sm" />
      ) : null}
      <View style={styles.text}>
        <AppText
          variant="bodyStrong"
          tone={destructive ? 'danger' : 'default'}
          numberOfLines={1}
        >
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {value ? (
        <AppText variant="caption" tone="muted">
          {value}
        </AppText>
      ) : null}
      {trailing}
      {onPress && chevron ? (
        <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
      ) : null}
    </>
  );

  const rowStyle = [styles.row, divider && styles.divider];

  if (!onPress) {
    return <View style={rowStyle}>{content}</View>;
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      style={({ pressed }) => [rowStyle, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: touch.min + 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  pressed: { backgroundColor: colors.surfaceMuted },
  text: { flex: 1, gap: 2 },
});
