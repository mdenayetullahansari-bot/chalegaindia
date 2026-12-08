import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { ErrorBoundaryProps } from 'expo-router';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT } from '@/lib/i18n';
import { AppText, Button, colors, space } from '@/ui';

/**
 * Shown by expo-router when a screen throws while drawing, instead of a
 * blank or red screen. "Try again" redraws the screen; "Go to Home" leaves
 * it. The error stays on the phone: nothing is sent anywhere.
 */
export function CrashScreen({ error, retry }: ErrorBoundaryProps) {
  const w = useT().appShell;
  if (__DEV__) console.error('Screen crashed:', error);

  return (
    <View style={styles.page} accessibilityRole="alert">
      <Ionicons name="alert-circle-outline" size={56} color={colors.danger} />
      <AppText variant="heading" align="center" style={styles.mt16}>
        {w.crashTitle}
      </AppText>
      <AppText variant="body" tone="muted" align="center" style={styles.mt8}>
        {w.crashBody}
      </AppText>
      {__DEV__ ? (
        <AppText variant="caption" tone="danger" align="center" style={styles.mt8}>
          {error.message}
        </AppText>
      ) : null}
      <View style={styles.buttons}>
        <Button label={w.tryAgain} icon="refresh" fullWidth onPress={() => void retry()} />
        <Button
          label={w.goHome}
          variant="ghost"
          fullWidth
          onPress={() => {
            try {
              router.replace('/');
            } catch {
              void retry();
            }
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xxl,
    backgroundColor: colors.background,
  },
  buttons: { alignSelf: 'stretch', marginTop: space.xxl, gap: space.sm },
  mt8: { marginTop: space.sm },
  mt16: { marginTop: space.lg },
});
