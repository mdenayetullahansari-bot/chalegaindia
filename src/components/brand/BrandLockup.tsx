/**
 * The Chalega Kolkata logo (Matra): the walker under the Bangla matra, with
 * "chalega" and a big KOLKATA. Used where the brand is introduced (sign-in).
 */
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { AppText } from '@/ui';

const INDIGO = '#1E2A4A';
const TERRACOTTA = '#C2452D';

export function BrandLockup() {
  return (
    <View style={styles.row} accessible accessibilityRole="image" accessibilityLabel="Chalega Kolkata">
      <Image
        source={require('../../../assets/images/logo-216.png')}
        style={styles.mark}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
      />
      <View>
        <AppText style={styles.name}>chalega</AppText>
        <AppText style={styles.city}>KOLKATA</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mark: { width: 76, height: 76 },
  name: { fontSize: 40, lineHeight: 44, fontWeight: '800', color: INDIGO, letterSpacing: -0.5 },
  city: { fontSize: 20, lineHeight: 24, fontWeight: '800', color: TERRACOTTA, letterSpacing: 4 },
});
