import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import * as Location from 'expo-location';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '../lib/supabase';
import { getStrings, useT } from '@/lib/i18n';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  IconBadge,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  TextField,
  colors,
  palette,
  radius,
  space,
} from '@/ui';
import type { IconName } from '@/ui';

// --- Ward-finding logic below (types → findMyWard) is unchanged. ---

type Coordinates = {
  latitude: number;
  longitude: number;
};

type WardAssignment = {
  success: boolean;
  ward_id: number;
  ward_number: number;
  boundary_version: string | null;
  assignment_method: string;
};

export default function KmcWardScreen() {
  const w = useT().kmcWard;

  const [locating, setLocating] = useState(false);
  const [coordinates, setCoordinates] =
    useState<Coordinates | null>(null);
  const [wardAssignment, setWardAssignment] =
    useState<WardAssignment | null>(null);
  const [assignmentError, setAssignmentError] =
    useState<string | null>(null);
  const [manualNumber, setManualNumber] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  /** Saves a ward chosen by number (1-144), for Joka or when GPS can't match. */
  const saveManualWard = async () => {
    const k = getStrings().kmcWard;
    const n = Number(manualNumber.trim());
    if (!Number.isInteger(n) || n < 1 || n > 144) {
      Alert.alert(k.manualTitle, k.manualInvalid);
      return;
    }
    try {
      setSavingManual(true);
      const { data, error } = await supabase.rpc('set_my_kmc_ward', { p_ward_number: n });
      if (error) throw error;
      const result = (data ?? {}) as Partial<WardAssignment>;
      setAssignmentError(null);
      setWardAssignment({
        success: true,
        ward_id: Number(result.ward_id) || n,
        ward_number: Number(result.ward_number) || n,
        boundary_version: null,
        assignment_method: 'manual',
      } as WardAssignment);
      Alert.alert(k.foundTitle, k.foundBody(n));
    } catch (e) {
      console.warn('[KMC WARD] Manual ward failed:', e);
      Alert.alert(k.manualTitle, k.manualFailed);
    } finally {
      setSavingManual(false);
    }
  };

  const findMyWard = async () => {
    if (locating) {
      return;
    }

    const k = getStrings().kmcWard;
    try {
      setLocating(true);
      setWardAssignment(null);
      setAssignmentError(null);
      setCoordinates(null);

      const servicesEnabled =
        await Location.hasServicesEnabledAsync();

      if (!servicesEnabled) {
        Alert.alert(k.locationOffTitle, k.locationOffBody);
        return;
      }

      const permission =
        await Location.requestForegroundPermissionsAsync();

      if (permission.status !== 'granted') {
        Alert.alert(k.permissionTitle, k.permissionBody);
        return;
      }

      const position =
        await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });

      const latitude = position.coords.latitude;
      const longitude = position.coords.longitude;

      /*
       * Keep the coordinates only in local React state for this
       * screen/session. They are not saved to the profile.
       *
       * The server-side RPC receives the coordinates and performs
       * the official KMC boundary match itself.
       */
      setCoordinates({
        latitude,
        longitude,
      });

      const rpcPromise = supabase.rpc(
        'assign_my_kmc_ward',
        {
          p_lat: latitude,
          p_lng: longitude,
        },
      );

      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(
          () =>
            reject(
              new Error(k.tooLong),
            ),
          15000,
        );
      });

      const { data, error } = await Promise.race([
        rpcPromise,
        timeoutPromise,
      ]);

      if (error) {
        console.warn(
          '[KMC WARD] Ward assignment RPC error:',
          error,
        );

        setAssignmentError(error.message || k.noMatch);

        Alert.alert(k.errorTitle, error.message || k.noMatch);
        return;
      }

      const assignment = data as WardAssignment;

      if (
        !assignment ||
        assignment.success !== true ||
        typeof assignment.ward_number !== 'number'
      ) {
        Alert.alert(k.notFoundTitle, k.notFoundBody);
        return;
      }

      setWardAssignment(assignment);

      Alert.alert(k.foundTitle, k.foundBody(assignment.ward_number));
    } catch (error) {
      console.warn(
        '[KMC WARD] Location or assignment error:',
        error,
      );

      const message =
        error instanceof Error
          ? error.message
          : k.genericError;

      setAssignmentError(message);

      Alert.alert(k.getErrorTitle, message);
    } finally {
      setLocating(false);
    }
  };

  /* ---------------------------------------------------------------- */
  /* UI — presentation only.                                          */
  /* ---------------------------------------------------------------- */

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/profile-settings" />}
    >
      {/* Intro */}
      <Card variant="hero" style={styles.hero}>
        <View style={styles.heroIcon}>
          <Ionicons name="location" size={26} color={palette.midnight} />
        </View>
        <AppText variant="title" tone="onDark" style={styles.mt12}>
          {w.heroTitle}
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt4}>
          {w.heroBody}
        </AppText>
        <Button
          label={locating ? w.finding : wardAssignment ? w.checkAgain : w.find}
          icon="navigate"
          variant="onDark"
          fullWidth
          loading={locating}
          disabled={locating}
          onPress={findMyWard}
          style={styles.mt16}
        />
      </Card>

      {/* Result */}
      {wardAssignment ? (
        <Card style={[styles.mt16, styles.success]}>
          <View style={styles.row}>
            <IconBadge name="checkmark-circle" tone="success" size="lg" />
            <View style={styles.flex}>
              <AppText variant="overline" tone="success">
                {w.yourWard}
              </AppText>
              <AppText variant="title">{w.ward(wardAssignment.ward_number)}</AppText>
            </View>
            <StatusPill label={w.saved} tone="success" icon="checkmark" />
          </View>
          <AppText variant="caption" tone="muted" style={styles.mt12}>
            {wardAssignment.assignment_method === 'manual' ? w.savedManualBody : w.savedBody}
          </AppText>
        </Card>
      ) : assignmentError ? (
        <View style={styles.mt16}>
          <Card>
            <ErrorState
              title={w.matchErrorTitle}
              message={assignmentError}
              onRetry={findMyWard}
            />
          </Card>
        </View>
      ) : coordinates ? (
        <Card style={styles.mt16}>
          <View style={styles.row}>
            <ActivityIndicator color={colors.primary} />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{w.captured}</AppText>
              <AppText variant="caption" tone="muted">
                {w.checking}
              </AppText>
            </View>
          </View>
        </Card>
      ) : null}

      {/* Choose by number */}
      <Card style={styles.mt16}>
        <AppText variant="bodyStrong">{w.manualTitle}</AppText>
        <AppText variant="caption" tone="muted" style={styles.mt4}>
          {w.manualBody}
        </AppText>
        <View style={[styles.row, styles.mt12]}>
          <View style={styles.flex}>
            <TextField
              label={w.manualLabel}
              value={manualNumber}
              onChangeText={setManualNumber}
              keyboardType="number-pad"
              maxLength={3}
              placeholder="65"
            />
          </View>
          <Button label={w.manualSave} size="sm" loading={savingManual} disabled={savingManual || locating} onPress={saveManualWard} />
        </View>
      </Card>

      {/* Privacy */}
      <Card variant="muted" style={styles.mt16}>
        <View style={styles.row}>
          <Ionicons name="shield-checkmark" size={22} color={colors.success} />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{w.privateTitle}</AppText>
            <AppText variant="caption" tone="muted">
              {w.privateBody}
            </AppText>
          </View>
        </View>
      </Card>

      {/* How it works */}
      <SectionHeader title={w.howSection} />
      <Card padded={false}>
        <Step n={1} icon="location-outline" title={w.step1Title} text={w.step1} />
        <Step n={2} icon="map-outline" title={w.step2Title} text={w.step2} divider />
        <Step n={3} icon="business-outline" title={w.step3Title} text={w.step3} divider />
        <Step n={4} icon="people-outline" title={w.step4Title} text={w.step4} divider />
      </Card>
      <AppText variant="caption" tone="subtle" align="center" style={styles.mt16}>
        {w.mapCredit}
      </AppText>
    </Screen>
  );
}

function Step({
  n,
  icon,
  title,
  text,
  divider = false,
}: {
  n: number;
  icon: IconName;
  title: string;
  text: string;
  divider?: boolean;
}) {
  return (
    <View style={[styles.step, divider && styles.divider]}>
      <View style={styles.stepNum}>
        <AppText variant="caption" tone="primary" style={styles.bold}>
          {n}
        </AppText>
      </View>
      <View style={styles.flex}>
        <View style={styles.stepTitle}>
          <Ionicons name={icon} size={16} color={colors.textMuted} />
          <AppText variant="bodyStrong">{title}</AppText>
        </View>
        <AppText variant="caption" tone="muted">
          {text}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  mt4: { marginTop: space.xs },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  hero: { padding: space.xl, borderRadius: radius.xl },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    backgroundColor: palette.limeBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  success: { backgroundColor: colors.successSoft, borderColor: colors.successSoft },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.lg },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  stepNum: {
    width: 26,
    height: 26,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTitle: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
});
