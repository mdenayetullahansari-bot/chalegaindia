import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT } from '@/lib/i18n';

import { AppText } from './AppText';
import { colors, space } from './tokens';

export type TimelineStepState = 'done' | 'current' | 'upcoming' | 'cancelled';

export type TimelineStep = {
  title: string;
  description?: string;
  state: TimelineStepState;
};

/**
 * Vertical status timeline. The caller decides each step's state from the
 * server-reported status, so this component never infers progress itself.
 */
export function Timeline({ steps }: { steps: TimelineStep[] }) {
  const t = useT();
  return (
    <View accessibilityRole="list">
      {steps.map((step, index) => {
        const last = index === steps.length - 1;
        const reached = step.state === 'done' || step.state === 'current';
        const nextReached =
          !last && (steps[index + 1].state === 'done' || steps[index + 1].state === 'current');

        const dotColor =
          step.state === 'cancelled'
            ? colors.danger
            : step.state === 'done'
              ? colors.success
              : step.state === 'current'
                ? colors.primary
                : colors.surface;

        return (
          <View
            key={`${step.title}-${index}`}
            style={styles.row}
            accessible
            accessibilityLabel={`${step.title}. ${
              step.state === 'done'
                ? t.ui.done
                : step.state === 'current'
                  ? t.ui.currentStep
                  : step.state === 'cancelled'
                    ? t.ui.cancelled
                    : t.ui.notYet
            }`}
          >
            <View style={styles.rail}>
              <View
                style={[
                  styles.dot,
                  { backgroundColor: dotColor },
                  step.state === 'upcoming' && styles.dotUpcoming,
                  step.state === 'current' && styles.dotCurrent,
                ]}
              >
                {step.state === 'done' ? (
                  <Ionicons name="checkmark" size={14} color={colors.surface} />
                ) : step.state === 'cancelled' ? (
                  <Ionicons name="close" size={14} color={colors.surface} />
                ) : step.state === 'current' ? (
                  <View style={styles.currentCore} />
                ) : null}
              </View>
              {!last ? (
                <View
                  style={[
                    styles.line,
                    { backgroundColor: reached && nextReached ? colors.success : colors.border },
                  ]}
                />
              ) : null}
            </View>

            <View style={[styles.text, !last && styles.textGap]}>
              <AppText
                variant="bodyStrong"
                tone={step.state === 'upcoming' ? 'subtle' : step.state === 'cancelled' ? 'danger' : 'default'}
              >
                {step.title}
                {step.state === 'current' ? (
                  <AppText variant="caption" tone="primary" style={styles.bold}>
                    {`  ·  ${t.ui.now}`}
                  </AppText>
                ) : null}
              </AppText>
              {step.description ? (
                <AppText variant="caption" tone={step.state === 'upcoming' ? 'subtle' : 'muted'}>
                  {step.description}
                </AppText>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bold: { fontWeight: '700' },
  row: { flexDirection: 'row', gap: space.md },
  rail: { alignItems: 'center', width: 24 },
  dot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotUpcoming: { borderWidth: 2, borderColor: colors.borderStrong },
  dotCurrent: { borderWidth: 0 },
  currentCore: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.surface },
  line: { flex: 1, width: 2, minHeight: 16, marginVertical: 2 },
  text: { flex: 1, paddingTop: 1 },
  textGap: { paddingBottom: space.lg },
});
