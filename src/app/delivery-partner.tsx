import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import {
  applyAsDeliveryPartner,
  DeliveryVehicleType,
} from '@/services/deliveryService';
import {
  AppText,
  Button,
  Card,
  Screen,
  ScreenHeader,
  TextField,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

const VEHICLES: Array<{
  value: DeliveryVehicleType;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}> = [
  { value: 'bike', label: 'Bike', icon: 'bicycle' },
  { value: 'scooter', label: 'Scooter', icon: 'bicycle' },
  { value: 'car', label: 'Car', icon: 'car' },
  { value: 'bicycle', label: 'Cycle', icon: 'bicycle' },
];

export default function DeliveryPartnerOnboarding() {
  const router = useRouter();
  const [vehicleType, setVehicleType] = useState<DeliveryVehicleType>('bike');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [cityArea, setCityArea] = useState('');
  const [saving, setSaving] = useState(false);
  const [attempted, setAttempted] = useState(false);

  const submit = async () => {
    if (!phone.trim()) {
      Alert.alert('Phone required', 'Please enter the phone number you will use for deliveries.');
      return;
    }

    if (!cityArea.trim()) {
      Alert.alert('Area required', 'Please enter your main delivery area.');
      return;
    }

    setSaving(true);
    try {
      await applyAsDeliveryPartner({
        vehicleType,
        vehicleNumber,
        phone,
        cityArea,
      });

      // Web has no native alert buttons, so go straight to the dashboard there.
      if (Platform.OS === 'web') {
        router.replace('/delivery-dashboard');
        return;
      }

      Alert.alert(
        'Application Submitted',
        'Your Chalega Delivery Partner application has been received. Your account will remain offline until it is approved.',
        [{ text: 'Done', onPress: () => router.replace('/delivery-dashboard') }]
      );
    } catch (error: any) {
      Alert.alert(
        'Could not submit',
        error?.message || 'Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  /* ---------------------------------------------------------------- */
  /* UI — presentation only.                                          */
  /* ---------------------------------------------------------------- */

  // Same checks as submit(), shown inline because web has no native alerts.
  const phoneError = attempted && !phone.trim() ? 'Enter the phone number you will use for deliveries.' : null;
  const areaError = attempted && !cityArea.trim() ? 'Enter your main delivery area.' : null;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        edges={['top', 'bottom']}
        header={<ScreenHeader title="Become a delivery partner" fallbackHref="/more" />}
        footer={
          <View style={styles.footerBar}>
            <Button
              label={saving ? 'Submitting…' : 'Apply as delivery partner'}
              icon="arrow-forward"
              iconPosition="right"
              loading={saving}
              disabled={saving}
              fullWidth
              onPress={() => {
                setAttempted(true);
                submit();
              }}
            />
          </View>
        }
      >
        <Card variant="hero" style={styles.hero}>
          <View style={styles.heroIcon}>
            <Ionicons name="bicycle" size={26} color={palette.midnight} />
          </View>
          <AppText variant="title" tone="onDark" style={styles.mt12}>
            Earn while you move
          </AppText>
          <AppText tone="onDarkMuted" style={styles.mt4}>
            Join the local Chalega delivery network and take delivery jobs when you’re available.
          </AppText>
        </Card>

        <AppText variant="heading" accessibilityRole="header" style={styles.section}>
          Your vehicle
        </AppText>
        <View style={styles.vehicles} accessibilityRole="radiogroup">
          {VEHICLES.map((vehicle) => {
            const selected = vehicleType === vehicle.value;
            return (
              <Pressable
                key={vehicle.value}
                onPress={() => setVehicleType(vehicle.value)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                aria-checked={selected}
                style={({ pressed }) => [styles.vehicle, selected && styles.vehicleOn, pressed && styles.pressed]}
              >
                <Ionicons name={vehicle.icon} size={24} color={selected ? colors.primary : colors.textMuted} />
                <AppText variant="caption" tone={selected ? 'primary' : 'default'} style={styles.bold}>
                  {vehicle.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        <AppText variant="heading" accessibilityRole="header" style={styles.section}>
          Your details
        </AppText>
        <Card>
          <TextField
            label="Phone number"
            value={phone}
            onChangeText={setPhone}
            placeholder="10-digit mobile number"
            keyboardType="phone-pad"
            maxLength={15}
            autoComplete="tel"
            error={phoneError}
          />
          <TextField
            label="Vehicle number (optional)"
            value={vehicleNumber}
            onChangeText={setVehicleNumber}
            placeholder="e.g. WB01AB1234"
            autoCapitalize="characters"
            maxLength={20}
          />
          <TextField
            label="Main delivery area"
            value={cityArea}
            onChangeText={setCityArea}
            placeholder="e.g. Entally / Park Street"
            autoCapitalize="words"
            maxLength={80}
            error={areaError}
          />
        </Card>

        <Card variant="muted" style={styles.mt16}>
          <View style={styles.row}>
            <Ionicons name="shield-checkmark" size={20} color={colors.success} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              Chalega reviews every application before you can accept jobs. You choose when to go
              online, and you can stay offline whenever you’re not delivering.
            </AppText>
          </View>
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  pressed: { opacity: 0.75 },
  mt4: { marginTop: space.xs },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  hero: { padding: space.xl, borderRadius: radius.xl },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    backgroundColor: palette.limeBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: { marginTop: space.xxl, marginBottom: space.md },
  vehicles: { flexDirection: 'row', gap: space.sm },
  vehicle: {
    flex: 1,
    alignItems: 'center',
    gap: space.xs,
    paddingVertical: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  vehicleOn: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primarySoft },
  footerBar: {
    paddingHorizontal: space.gutter,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
