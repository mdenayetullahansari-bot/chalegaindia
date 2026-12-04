import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import type { PlanItem } from '@/lib/health/rules';
import { AppText, Card, IconBadge, Skeleton, StatusPill, colors, space, touch } from '@/ui';

/**
 * Today's plan on the Health tab: the output of the rules engine
 * (src/lib/health/rules.ts). Urgent items come first and are marked.
 */
export function DailyPlanCard({ items }: { items: PlanItem[] | null }) {
  const router = useRouter();

  if (items === null) {
    return (
      <Card>
        <Skeleton height={18} width="60%" />
        <Skeleton height={14} width="90%" style={styles.mt8} />
        <Skeleton height={14} width="80%" style={styles.mt8} />
      </Card>
    );
  }

  return (
    <Card padded={false}>
      {items.map((item, index) => {
        const label = `${item.priority === 'urgent' ? 'Urgent. ' : ''}${item.title}. ${item.reason}${item.done ? ' Done.' : ''}`;
        const content = (
          <>
            <IconBadge
              name={item.done ? 'checkmark-circle' : item.icon}
              tone={item.done ? 'success' : item.tone}
              size="sm"
            />
            <View style={styles.text}>
              {item.priority === 'urgent' ? (
                <View style={styles.pill}>
                  <StatusPill label="Urgent" tone="danger" icon="warning" />
                </View>
              ) : null}
              <AppText variant="bodyStrong" tone={item.done ? 'muted' : 'default'}>
                {item.title}
              </AppText>
              <AppText variant="caption" tone="muted">
                {item.reason}
              </AppText>
            </View>
            {item.route ? <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} /> : null}
          </>
        );
        const rowStyle = [styles.row, index > 0 && styles.divider];
        return item.route ? (
          <Pressable
            key={item.id}
            onPress={() => router.push(item.route!)}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={({ pressed }) => [rowStyle, pressed && styles.pressed]}
          >
            {content}
          </Pressable>
        ) : (
          <View key={item.id} style={rowStyle} accessible accessibilityLabel={label}>
            {content}
          </View>
        );
      })}
      <View style={[styles.note, styles.divider]}>
        <Ionicons name="information-circle-outline" size={16} color={colors.textSubtle} />
        <AppText variant="caption" tone="muted" style={styles.text}>
          Suggestions from simple rules using what you’ve entered in the app. They aren’t a diagnosis or medical
          advice; for health problems, see a doctor.
        </AppText>
      </View>
    </Card>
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
  pill: { flexDirection: 'row', marginBottom: 2 },
  note: {
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  mt8: { marginTop: space.sm },
});
