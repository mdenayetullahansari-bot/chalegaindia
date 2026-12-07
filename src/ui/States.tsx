import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, StyleSheet, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT } from '@/lib/i18n';

import { AppText } from './AppText';
import { Button } from './Button';
import { IconName } from './IconBadge';
import { colors, radius, space, tones } from './tokens';

/* ---------------------------------------------------------------- */
/* LoadingState                                                     */
/* ---------------------------------------------------------------- */

export function LoadingState({ label }: { label?: string }) {
  const t = useT();
  return (
    <View style={styles.center} accessibilityLiveRegion="polite">
      <ActivityIndicator color={colors.primary} size="large" />
      <AppText variant="caption" tone="muted" style={styles.gap}>
        {label ?? t.ui.loading}
      </AppText>
    </View>
  );
}

/* ---------------------------------------------------------------- */
/* EmptyState                                                       */
/* ---------------------------------------------------------------- */

type EmptyStateProps = {
  icon?: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
};

/** Every empty list tells people what to do next. */
export function EmptyState({
  icon = 'leaf-outline',
  title,
  message,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <View style={styles.block}>
      <View style={[styles.iconWrap, { backgroundColor: tones.primary.bg }]}>
        <Ionicons name={icon} size={28} color={tones.primary.fg} />
      </View>
      <AppText variant="subheading" align="center" style={styles.gap}>
        {title}
      </AppText>
      {message ? (
        <AppText tone="muted" align="center" style={styles.gapSm}>
          {message}
        </AppText>
      ) : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} style={styles.action} />
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------------- */
/* ErrorState                                                       */
/* ---------------------------------------------------------------- */

type ErrorStateProps = {
  title?: string;
  message?: string;
  onRetry?: () => void;
  compact?: boolean;
};

/**
 * Plain-language error. Never claims an action succeeded; offers a retry
 * when one is possible.
 */
export function ErrorState({
  title: titleProp,
  message: messageProp,
  onRetry,
  compact = false,
}: ErrorStateProps) {
  const t = useT();
  const title = titleProp ?? t.ui.errorTitle;
  const message = messageProp ?? t.ui.errorBody;
  if (compact) {
    return (
      <View style={styles.banner} accessibilityRole="alert">
        <Ionicons name="alert-circle" size={20} color={tones.danger.fg} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong" tone="danger">
            {title}
          </AppText>
          <AppText variant="caption" tone="muted">
            {message}
          </AppText>
        </View>
        {onRetry ? (
          <Button label={t.ui.retry} size="sm" variant="secondary" onPress={onRetry} />
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.block} accessibilityRole="alert">
      <View style={[styles.iconWrap, { backgroundColor: tones.danger.bg }]}>
        <Ionicons name="cloud-offline-outline" size={28} color={tones.danger.fg} />
      </View>
      <AppText variant="subheading" align="center" style={styles.gap}>
        {title}
      </AppText>
      <AppText tone="muted" align="center" style={styles.gapSm}>
        {message}
      </AppText>
      {onRetry ? (
        <Button
          label={t.ui.tryAgain}
          icon="refresh"
          variant="secondary"
          onPress={onRetry}
          style={styles.action}
        />
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------------- */
/* Skeleton                                                         */
/* ---------------------------------------------------------------- */

type SkeletonProps = {
  height?: number;
  width?: ViewStyle['width'];
  radius?: number;
  style?: ViewStyle;
};

/** Low-cost pulsing placeholder (native driver opacity only). */
export function Skeleton({
  height = 16,
  width = '100%',
  radius: r = radius.sm,
  style,
}: SkeletonProps) {
  const opacity = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { height, width, borderRadius: r, backgroundColor: colors.surfaceMuted, opacity },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xxl,
  },
  block: {
    alignItems: 'center',
    paddingVertical: space.xxxl,
    paddingHorizontal: space.xl,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gap: { marginTop: space.md },
  gapSm: { marginTop: space.xs },
  action: { marginTop: space.lg, alignSelf: 'center' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: tones.danger.bg,
  },
});
