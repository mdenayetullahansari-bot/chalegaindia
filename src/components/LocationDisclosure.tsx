import React from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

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
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onNotNow}>
      <View style={styles.backdrop}>
        <Card style={styles.card}>
          <View style={styles.icon}>
            <Ionicons name="location" size={32} color={colors.primary} />
          </View>
          <AppText variant="heading" align="center" accessibilityRole="header">
            Your location while you deliver
          </AppText>
          <AppText variant="body" style={styles.mt12}>
            Chalega Kolkata collects your location to offer you nearby delivery jobs, even when the app is closed or
            not in use, while you are online as a delivery partner.
          </AppText>
          <AppText variant="body" tone="muted" style={styles.mt8}>
            • It starts when you go online and stops when you go offline.
          </AppText>
          <AppText variant="body" tone="muted" style={styles.mt4}>
            • It is used only to match and manage deliveries, never for ads.
          </AppText>
          <AppText variant="body" tone="muted" style={styles.mt4}>
            • A notification shows while it is on.
          </AppText>
          <AppText variant="caption" tone="subtle" style={styles.mt12}>
            Next, your phone will ask for location access. Choose “Allow all the time” so jobs keep arriving when
            your screen is off.
          </AppText>
          <View style={styles.buttons}>
            <Button label="Continue" fullWidth onPress={onContinue} />
            <Button label="Not now" variant="ghost" fullWidth onPress={onNotNow} />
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
