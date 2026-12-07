import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import { useT } from '@/lib/i18n';

import { AppText } from './AppText';
import { colors, layout, radius, space, touch } from './tokens';

type ScreenHeaderProps = {
  title: string;
  subtitle?: string;
  /** Show a back button. Falls back to `fallbackHref` when there is no history. */
  back?: boolean;
  fallbackHref?: Href;
  /** Override back behaviour, e.g. to close an in-screen view. */
  onBack?: () => void;
  right?: React.ReactNode;
};

/**
 * Header for secondary (stack-like) screens: back button, title, optional
 * trailing action. Tab roots use `PageTitle` instead.
 */
export function ScreenHeader({
  title,
  subtitle,
  back = true,
  fallbackHref = '/',
  onBack,
  right,
}: ScreenHeaderProps) {
  const router = useRouter();
  const t = useT();

  const goBack = () => {
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(fallbackHref);
    }
  };

  return (
    <View style={styles.bar}>
      <View style={styles.inner}>
        {back ? (
          <Pressable
            onPress={goBack}
            accessibilityRole="button"
            accessibilityLabel={t.ui.goBack}
            hitSlop={8}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
        ) : null}

        <View style={styles.titles}>
          <AppText variant="subheading" numberOfLines={1} accessibilityRole="header">
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              {subtitle}
            </AppText>
          ) : null}
        </View>

        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
    </View>
  );
}

type PageTitleProps = {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
};

/** Large title used at the top of each main tab. */
export function PageTitle({ eyebrow, title, subtitle, right }: PageTitleProps) {
  return (
    <View style={styles.pageTitle}>
      <View style={styles.flex}>
        {eyebrow ? (
          <AppText variant="overline" tone="primary">
            {eyebrow}
          </AppText>
        ) : null}
        <AppText variant="title" accessibilityRole="header" style={styles.titleGap}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText tone="muted" style={styles.titleGap}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: {
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  inner: {
    minHeight: 56,
    width: '100%',
    maxWidth: layout.maxContentWidth + space.gutter * 2,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.md,
    gap: space.xs,
  },
  iconButton: {
    width: touch.min,
    height: touch.min,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: colors.surfaceMuted },
  titles: { flex: 1, paddingHorizontal: space.xs },
  right: { flexDirection: 'row', alignItems: 'center' },
  pageTitle: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    marginBottom: space.xl,
  },
  titleGap: { marginTop: space.xs },
});
