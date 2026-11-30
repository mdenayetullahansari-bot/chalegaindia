import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import * as Location from 'expo-location';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { supabase } from '../lib/supabase';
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
  const router = useRouter();

  const [locating, setLocating] = useState(false);
  const [coordinates, setCoordinates] =
    useState<Coordinates | null>(null);
  const [wardAssignment, setWardAssignment] =
    useState<WardAssignment | null>(null);
  const [assignmentError, setAssignmentError] =
    useState<string | null>(null);

  const goBackToProfileSettings = () => {
    router.replace('/profile-settings');
  };

  const findMyWard = async () => {
    if (locating) {
      return;
    }

    try {
      setLocating(true);
      setWardAssignment(null);
      setAssignmentError(null);
      setCoordinates(null);

      const servicesEnabled =
        await Location.hasServicesEnabledAsync();

      if (!servicesEnabled) {
        Alert.alert(
          'Location is turned off',
          'Please turn on Location Services on your device and try again.',
        );
        return;
      }

      const permission =
        await Location.requestForegroundPermissionsAsync();

      if (permission.status !== 'granted') {
        Alert.alert(
          'Location permission needed',
          'Chalega needs your location permission to find your KMC ward.',
        );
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
              new Error(
                'Ward boundary matching is taking too long. Please try again.',
              ),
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

        setAssignmentError(
          error.message ||
            'Your location could not be matched to an active KMC ward.',
        );

        Alert.alert(
          'Could not determine your ward',
          error.message ||
            'Your location could not be matched to an active KMC ward.',
        );
        return;
      }

      const assignment = data as WardAssignment;

      if (
        !assignment ||
        assignment.success !== true ||
        typeof assignment.ward_number !== 'number'
      ) {
        Alert.alert(
          'Ward not found',
          'Your current location could not be matched to an active KMC ward.',
        );
        return;
      }

      setWardAssignment(assignment);

      Alert.alert(
        'KMC ward found',
        `You have been assigned to KMC Ward ${assignment.ward_number}.`,
      );
    } catch (error) {
      console.warn(
        '[KMC WARD] Location or assignment error:',
        error,
      );

      const message =
        error instanceof Error
          ? error.message
          : 'Please make sure Location Services are enabled and try again.';

      setAssignmentError(message);

      Alert.alert(
        'Could not get your ward',
        message,
      );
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
      header={<ScreenHeader title="My KMC ward" subtitle="Kolkata Municipal Corporation" fallbackHref="/profile-settings" />}
    >
      {/* Intro */}
      <Card variant="hero" style={styles.hero}>
        <View style={styles.heroIcon}>
          <Ionicons name="location" size={26} color={palette.midnight} />
        </View>
        <AppText variant="title" tone="onDark" style={styles.mt12}>
          Find your KMC ward
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt4}>
          We use your current location once to work out which ward you belong to, so you can
          connect with your local Chalega community.
        </AppText>
        <Button
          label={locating ? 'Finding your ward…' : wardAssignment ? 'Check again' : 'Find my ward'}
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
      {coordinates && wardAssignment ? (
        <Card style={[styles.mt16, styles.success]}>
          <View style={styles.row}>
            <IconBadge name="checkmark-circle" tone="success" size="lg" />
            <View style={styles.flex}>
              <AppText variant="overline" tone="success">
                Your KMC ward
              </AppText>
              <AppText variant="title">Ward {wardAssignment.ward_number}</AppText>
            </View>
            <StatusPill label="Saved" tone="success" icon="checkmark" />
          </View>
          <AppText variant="caption" tone="muted" style={styles.mt12}>
            Matched against official KMC boundary data and saved to your profile. Your exact GPS
            location isn’t stored.
          </AppText>
        </Card>
      ) : assignmentError ? (
        <View style={styles.mt16}>
          <Card>
            <ErrorState
              title="We couldn’t match your ward"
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
              <AppText variant="bodyStrong">Location captured</AppText>
              <AppText variant="caption" tone="muted">
                Checking the official KMC ward boundaries…
              </AppText>
            </View>
          </View>
        </Card>
      ) : null}

      {/* Privacy */}
      <Card variant="muted" style={styles.mt16}>
        <View style={styles.row}>
          <Ionicons name="shield-checkmark" size={22} color={colors.success} />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">Your location stays private</AppText>
            <AppText variant="caption" tone="muted">
              Your location is used only to find your ward. Precise GPS coordinates aren’t saved to
              your profile.
            </AppText>
          </View>
        </View>
      </Card>

      {/* How it works */}
      <SectionHeader title="How it works" />
      <Card padded={false}>
        <Step n={1} icon="location-outline" title="Allow location" text="Give Chalega one-time access to your current location." />
        <Step n={2} icon="map-outline" title="Match the boundary" text="Our server checks your position against official KMC ward boundaries." divider />
        <Step n={3} icon="business-outline" title="Save your ward" text="Your profile gets the matching KMC ward number." divider />
        <Step n={4} icon="people-outline" title="Join your community" text="Your ward connects you with local Chalega activity." divider />
      </Card>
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
