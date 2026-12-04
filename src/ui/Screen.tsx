import React from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView, Edge } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { colors, layout, space } from './tokens';

type ScreenProps = {
  children: React.ReactNode;
  /** Rendered above the scroll area and kept fixed (e.g. ScreenHeader). */
  header?: React.ReactNode;
  /** Rendered below the scroll area and kept fixed (e.g. a checkout bar). */
  footer?: React.ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: ViewStyle;
  /** Tab screens sit above the tab bar, so they don't need a bottom inset. */
  edges?: Edge[];
  background?: string;
  /** Lets a screen scroll itself, e.g. up to a form when editing. */
  scrollRef?: React.Ref<ScrollView>;
};

/**
 * Standard screen shell: safe area, paper background, centred max-width
 * column, consistent gutters and optional pull-to-refresh.
 */
export function Screen({
  children,
  header,
  footer,
  scroll = true,
  refreshing = false,
  onRefresh,
  contentStyle,
  edges = ['top'],
  background = colors.background,
  scrollRef,
}: ScreenProps) {
  const body = scroll ? (
    <ScrollView
      ref={scrollRef}
      style={styles.flex}
      contentContainerStyle={[styles.content, contentStyle]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        ) : undefined
      }
    >
      <View style={styles.column}>{children}</View>
    </ScrollView>
  ) : (
    <View style={[styles.flex, styles.content, contentStyle]}>
      <View style={[styles.column, styles.flex]}>{children}</View>
    </View>
  );

  return (
    <SafeAreaView
      edges={edges}
      style={[styles.flex, { backgroundColor: background }]}
    >
      <StatusBar style="dark" />
      {header}
      {body}
      {footer}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    paddingHorizontal: space.gutter,
    paddingTop: space.lg,
    paddingBottom: space.huge,
  },
  column: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
});
