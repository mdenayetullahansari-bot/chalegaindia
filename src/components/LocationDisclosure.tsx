import React from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT } from '@/lib/i18n';
import { AppText, Button, Card, colors, space } from '@/ui';

/**
 * Prominent disclosure shown before the app asks for background location
 * (Google Play's User Data policy). It must say what is collected, that it
 * is collected when the app is closed or not in use, and why, and be
 * accepted with an explicit action.
 */
export function LocationDisclosure({
  visible,
  onContinue,
  onNotNow,
}: {
  visible: boolean;
  onContinue: () => void;
  onNotNow: () => void;
}) {
  const w = useT().locationDisclosure;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onNotNow}>
      <View style={styles.backdrop}>
        <Card style={styles.card}>
          <View style={styles.icon}>
            <Ionicons name="location" size={32} color={colors.primary} />
          </View>
          <AppText variant="heading" align="center" accessibilityRole="header">
            {w.title}
          </AppText>
          <AppText variant="body" style={styles.mt12}>
            {w.body}
          </AppText>
          <AppText variant="body" tone="muted" style={styles.mt8}>
            {w.startsStops}
          </AppText>
          <AppText variant="body" tone="muted" style={styles.mt4}>
            {w.useOnly}
          </AppText>
          <AppText variant="body" tone="muted" style={styles.mt4}>
            {w.notification}
          </AppText>
          <AppText variant="caption" tone="subtle" style={styles.mt12}>
            {w.next}
          </AppText>
          <View style={styles.buttons}>
            <Button label={w.continue} fullWidth onPress={onContinue} />
            <Button label={w.notNow} variant="ghost" fullWidth onPress={onNotNow} />
          </View>
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: space.lg,
  },
  card: { padding: space.xl },
  icon: { alignItems: 'center', marginBottom: space.md },
  buttons: { marginTop: space.xl, gap: space.sm },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
});
