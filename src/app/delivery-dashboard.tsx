import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { supabase } from '@/lib/supabase';
import {
  DeliveryPartner,
  getMyDeliveryAssignments,
  getMyDeliveryPartner,
  getMyDeliveryPayouts,
  setMyDeliveryAvailability,
  acceptMyDeliveryAssignment,
  rejectMyDeliveryAssignment,
  acceptMyDeliveryBatch,
  rejectMyDeliveryBatch,
  updateMyDeliveryJobStatus,
  markMyCODOrderCollected,
} from '@/services/deliveryService';
import {
  LocationDisclosureNeeded,
  acceptLocationDisclosure,
  startDeliveryLocationTracking,
  stopDeliveryLocationTracking,
} from '@/services/deliveryLocation';
import { LocationDisclosure } from '@/components/LocationDisclosure';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  Stat,
  StatusPill,
  TextField,
  colors,
  palette,
  radius,
  space,
  tones,
} from '@/ui';
import type { Tone } from '@/ui';

// --- Delivery logic below (state → handleProgress) is unchanged apart from a load-error flag. ---

export default function DeliveryDashboard() {
  const router = useRouter();
  const [partner, setPartner] = useState<DeliveryPartner | null>(null);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [payouts, setPayouts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [availabilityError, setAvailabilityError] = useState('');
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [deliveryActionError, setDeliveryActionError] = useState('');
  const [deliveryActionLoading, setDeliveryActionLoading] = useState('');
  const [loadError, setLoadError] = useState('');
  const [showDisclosure, setShowDisclosure] = useState(false);

  const load = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;

      setAuthenticated(!!user);

      if (!user) {
        setPartner(null);
        setAssignments([]);
        setPayouts([]);
        return;
      }

      const current = await getMyDeliveryPartner();
      setPartner(current);

      if (current) {
        const [nextAssignments, nextPayouts] = await Promise.all([
          getMyDeliveryAssignments(),
          getMyDeliveryPayouts(),
        ]);
        setAssignments(nextAssignments);
        setPayouts(nextPayouts);
      }
    } catch (error: any) {
      setLoadError(error?.message || 'Please check your connection and try again.');
      Alert.alert('Could not load delivery account', error?.message || 'Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handlePartnerLogin = async () => {
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password) {
      setLoginError('Please enter your email and password.');
      return;
    }

    try {
      setLoginLoading(true);
      setLoginError('');

      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) throw error;

      setPassword('');
      await load();
    } catch (error: any) {
      setLoginError(error?.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoginLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!partner || partner.status !== 'approved') return;
    if (partner.availability !== 'online' && partner.availability !== 'busy') return;

    let cancelled = false;

    startDeliveryLocationTracking().catch(async (error: any) => {
      if (cancelled) return;
      if (Platform.OS !== 'web') {
        try {
          await setMyDeliveryAvailability('offline');
          setPartner(prev => prev ? { ...prev, availability: 'offline' } : prev);
        } catch {
          // Leave the backend state unchanged if the safety fallback fails.
        }
      } else {
        setAvailabilityError(error?.message || 'Live location could not be refreshed.');
      }
      if (error instanceof LocationDisclosureNeeded) {
        setShowDisclosure(true);
        return;
      }
      Alert.alert(
        'Location required',
        error?.message || 'Live location is required while you are online.'
      );
    });

    return () => {
      cancelled = true;
    };
  }, [partner?.id, partner?.status, partner?.availability]);

  const approved = partner?.status === 'approved';
  const online = partner?.availability === 'online';
  const busy = partner?.availability === 'busy';
  const active = online || busy;

  const changeAvailability = async () => {
    if (!partner || !approved || availabilityLoading) return;

    try {
      setAvailabilityLoading(true);
      setAvailabilityError('');

      if (online) {
        await stopDeliveryLocationTracking();
        await setMyDeliveryAvailability('offline');
        setPartner(prev => prev ? { ...prev, availability: 'offline' } : prev);
        return;
      }

      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.geolocation) {
        try {
          await new Promise<void>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(
              async position => {
                try {
                  const { error } = await supabase.rpc('update_delivery_partner_location', {
                    p_latitude: position.coords.latitude,
                    p_longitude: position.coords.longitude,
                    p_accuracy_m: position.coords.accuracy ?? null,
                  });
                  if (error) throw error;
                  resolve();
                } catch (error) {
                  reject(error);
                }
              },
              error => reject(new Error(error.message || 'Browser location could not be read.')),
              { enableHighAccuracy: false, maximumAge: 300000, timeout: 30000 },
            );
          });
        } catch (locationError: any) {
          const locationMessage = locationError?.message || '';
          if (!/timeout|timed out/i.test(locationMessage)) throw locationError;
        }

        await setMyDeliveryAvailability('online');
        setPartner(prev => prev ? { ...prev, availability: 'online' } : prev);
        return;
      }

      await startDeliveryLocationTracking();
      await setMyDeliveryAvailability('online');
      setPartner(prev => prev ? { ...prev, availability: 'online' } : prev);
    } catch (error: any) {
      if (error instanceof LocationDisclosureNeeded) {
        setShowDisclosure(true);
        return;
      }
      const message = error?.message || 'Please allow location access and try again.';
      setAvailabilityError(message);
      Alert.alert('Could not change availability', message);
    } finally {
      setAvailabilityLoading(false);
    }
  };

  const handleBatchAssignment = async (batchId: string, action: 'accept' | 'reject') => {
    try {
      setDeliveryActionError('');
      setDeliveryActionLoading(batchId + ':' + action);
      if (action === 'accept') {
        await acceptMyDeliveryBatch(batchId);
      } else {
        await rejectMyDeliveryBatch(batchId);
      }
      await load();
    } catch (error: any) {
      const message = error?.message || 'Please try again.';
      setDeliveryActionError(message);
      Alert.alert(
        action === 'accept' ? 'Could not accept batch' : 'Could not reject batch',
        message
      );
    } finally {
      setDeliveryActionLoading('');
    }
  };

  const handleAssignment = async (assignmentId: string, action: 'accept' | 'reject') => {
    try {
      if (action === 'accept') {
        await acceptMyDeliveryAssignment(assignmentId);
      } else {
        await rejectMyDeliveryAssignment(assignmentId);
      }
      await load();
    } catch (error: any) {
      Alert.alert(action === 'accept' ? 'Could not accept job' : 'Could not reject job', error?.message || 'Please try again.');
    }
  };


  const handleCODCollection = async (orderId: string, amount: number) => {
    const confirmMessage = `Confirm that you collected ₹${amount.toFixed(0)} cash from the customer for order ${orderId}.`;
    const confirmed =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? window.confirm(confirmMessage)
        : await new Promise<boolean>(resolve => {
            Alert.alert('Confirm cash collection', confirmMessage, [
              { text: 'CANCEL', style: 'cancel', onPress: () => resolve(false) },
              { text: 'CASH COLLECTED', onPress: () => resolve(true) },
            ]);
          });

    if (!confirmed) return;

    try {
      setDeliveryActionError('');
      setDeliveryActionLoading('cod:' + orderId);
      await markMyCODOrderCollected(orderId);
      await load();
    } catch (error: any) {
      const message = error?.message || 'Could not record COD collection.';
      setDeliveryActionError(message);
      Alert.alert('COD collection failed', message);
    } finally {
      setDeliveryActionLoading('');
    }
  };

  const handleProgress = async (
    jobId: string,
    status: 'picked_up' | 'out_for_delivery' | 'delivered'
  ) => {
    try {
      await updateMyDeliveryJobStatus(jobId, status);
      await load();
    } catch (error: any) {
      Alert.alert(
        'Could not update delivery',
        error?.message || 'Please try again.'
      );
    }
  };

  /* ---------------------------------------------------------------- */
  /* UI — presentation only. All actions call the handlers above.     */
  /* ---------------------------------------------------------------- */

  const header = (
    <ScreenHeader
      title="Delivery partner"
      fallbackHref="/more"
      right={
        authenticated && partner ? (
          <Pressable
            onPress={load}
            accessibilityRole="button"
            accessibilityLabel="Refresh jobs"
            hitSlop={8}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
          >
            <Ionicons name="refresh" size={20} color={colors.primary} />
          </Pressable>
        ) : null
      }
    />
  );

  const rupees = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  const humanize = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading delivery dashboard…" />
      </Screen>
    );
  }

  if (loadError && !partner) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState
            title="We couldn’t load your delivery account"
            message={loadError}
            onRetry={load}
          />
        </Card>
      </Screen>
    );
  }

  /* ---------------- Sign in ---------------- */
  if (!authenticated) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <View style={styles.center}>
          <View style={styles.bigIcon}>
            <Ionicons name="bicycle" size={30} color={palette.midnight} />
          </View>
          <AppText variant="title" align="center" style={styles.mt12} accessibilityRole="header">
            Partner sign in
          </AppText>
          <AppText tone="muted" align="center" style={styles.mt4}>
            Use the account linked to your approved Chalega delivery partner profile.
          </AppText>
        </View>
        <Card style={styles.mt16}>
          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="partner@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
          />
          <TextField
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder="Your password"
            password
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            onSubmitEditing={handlePartnerLogin}
          />
          {loginError ? (
            <View style={styles.mb12}>
              <ErrorState compact title="Sign-in failed" message={loginError} />
            </View>
          ) : null}
          <Button
            label={loginLoading ? 'Signing in…' : 'Sign in'}
            loading={loginLoading}
            disabled={loginLoading}
            fullWidth
            onPress={handlePartnerLogin}
          />
        </Card>
        <AppText variant="caption" tone="subtle" align="center" style={styles.mt12}>
          Only accounts linked to an approved delivery partner can see delivery jobs.
        </AppText>
      </Screen>
    );
  }

  /* ---------------- Not a partner yet ---------------- */
  if (!partner) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="bicycle-outline"
            title="Become a delivery partner"
            message="Deliver Chalega orders around Kolkata and earn from completed jobs."
            actionLabel="Start application"
            onAction={() => router.push('/delivery-partner')}
          />
        </Card>
      </Screen>
    );
  }

  /* ---------------- Dashboard ---------------- */
  const totalPaid = payouts
    .filter((item) => item.status === 'paid')
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const pendingPayouts = payouts.filter((p) => p.status === 'pending').length;

  const statusLabel = approved ? (busy ? 'On a delivery' : online ? 'Online' : 'Offline') : humanize(partner.status);
  const statusColor = !approved ? palette.yellowBright : busy ? palette.orangeBright : online ? palette.limeBright : palette.onDark2;

  // Group offered jobs that share a batch (same rule as before).
  const displayed: any[] = [];
  const seenBatches = new Set<string>();
  for (const item of assignments.slice(0, 20)) {
    const batchId = item.job?.batch_id;
    if (item.status === 'offered' && batchId) {
      if (seenBatches.has(batchId)) continue;
      seenBatches.add(batchId);
      const batchItems = assignments.filter(
        (candidate) => candidate.status === 'offered' && candidate.job?.batch_id === batchId,
      );
      const total = batchItems.reduce((sum, candidate) => sum + Number(candidate.job?.partner_earnings || 0), 0);
      displayed.push({ type: 'batch', item, batchItems, total });
    } else {
      displayed.push({ type: 'job', item });
    }
  }

  const jobTone = (s: string): Tone =>
    s === 'offered' ? 'points' : s === 'delivered' || s === 'completed' ? 'success' : s === 'rejected' || s === 'cancelled' ? 'danger' : 'primary';

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={false} onRefresh={load}>
      <LocationDisclosure
        visible={showDisclosure}
        onNotNow={() => setShowDisclosure(false)}
        onContinue={async () => {
          setShowDisclosure(false);
          await acceptLocationDisclosure();
          await changeAvailability();
        }}
      />
      {/* Status */}
      <Card variant="hero" style={styles.hero}>
        <View style={styles.rowBetween}>
          <AppText variant="overline" tone="onDarkMuted">
            Chalega delivery
          </AppText>
          <View style={styles.statusPill}>
            <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
            <AppText variant="caption" tone="onDark" style={styles.bold}>
              {statusLabel}
            </AppText>
          </View>
        </View>
        <AppText variant="title" tone="onDark" style={styles.mt8}>
          {approved ? (active ? 'You’re receiving jobs' : 'You’re offline') : 'Application under review'}
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt4}>
          {!approved
            ? 'Once approved, delivery jobs will appear here.'
            : busy
              ? 'Finish your active delivery to go offline.'
              : online
                ? 'Live location is shared while you’re online.'
                : 'Go online to start receiving delivery offers.'}
        </AppText>

        {approved && !busy ? (
          <Button
            label={availabilityLoading ? 'Updating…' : online ? 'Go offline' : 'Go online'}
            icon={online ? 'pause-circle' : 'radio-button-on'}
            variant={online ? 'secondary' : 'onDark'}
            loading={availabilityLoading}
            disabled={availabilityLoading}
            fullWidth
            onPress={changeAvailability}
            style={styles.mt16}
          />
        ) : null}
        {availabilityError ? (
          <View style={[styles.heroError]}>
            <Ionicons name="alert-circle" size={16} color={palette.orangeBright} />
            <AppText variant="caption" tone="onDark" style={styles.flex}>
              {availabilityError}
            </AppText>
          </View>
        ) : null}
      </Card>

      {loadError ? (
        <View style={styles.mt12}>
          <ErrorState compact title="Couldn’t refresh" message={loadError} onRetry={load} />
        </View>
      ) : null}

      {/* Stats */}
      <View style={styles.statRow}>
        <Stat label="Jobs" icon="cube" tone="primary" value={String(assignments.length)} />
        <Stat label="Paid" icon="wallet" tone="success" value={rupees(totalPaid)} />
        <Stat label="Pending" icon="time" tone="points" value={String(pendingPayouts)} hint="payouts" />
      </View>

      {/* Jobs */}
      <SectionHeader title="My deliveries" />
      {deliveryActionError ? (
        <View style={styles.mb12}>
          <ErrorState compact title="Action failed" message={deliveryActionError} />
        </View>
      ) : null}

      {assignments.length === 0 ? (
        <Card>
          <EmptyState
            icon="cube-outline"
            title="No delivery jobs yet"
            message={approved ? 'Go online and new offers will appear here.' : 'Jobs appear here once your account is approved.'}
          />
        </Card>
      ) : (
        <View style={styles.list}>
          {displayed.slice(0, 10).map((entry) => {
            if (entry.type === 'batch') {
              const { item, batchItems, total } = entry;
              return (
                <Card key={item.job.batch_id} style={styles.offer}>
                  <View style={styles.rowBetween}>
                    <StatusPill label="Batch offer" tone="points" icon="layers" />
                    <AppText variant="heading" tone="points" style={styles.tabular}>
                      Earn {rupees(total)}
                    </AppText>
                  </View>
                  <AppText variant="subheading" style={styles.mt8}>
                    {batchItems.length} deliveries
                  </AppText>
                  {item.job?.drop_area ? (
                    <View style={styles.metaRow}>
                      <Ionicons name="location-outline" size={14} color={colors.textMuted} />
                      <AppText variant="caption" tone="muted">
                        {item.job.drop_area}
                      </AppText>
                    </View>
                  ) : null}
                  <AppText variant="caption" tone="subtle" style={styles.mt4}>
                    {batchItems.map((candidate: any) => candidate.job?.order_id).filter(Boolean).join(' · ')}
                  </AppText>
                  {online ? (
                    <View style={styles.actions}>
                      <Button
                        label={deliveryActionLoading === item.job.batch_id + ':reject' ? 'Rejecting…' : 'Reject'}
                        variant="secondary"
                        size="sm"
                        disabled={!!deliveryActionLoading}
                        onPress={() => handleBatchAssignment(item.job.batch_id, 'reject')}
                        style={styles.flex}
                        fullWidth
                      />
                      <Button
                        label={deliveryActionLoading === item.job.batch_id + ':accept' ? 'Accepting…' : 'Accept batch'}
                        size="sm"
                        icon="checkmark"
                        disabled={!!deliveryActionLoading}
                        onPress={() => handleBatchAssignment(item.job.batch_id, 'accept')}
                        style={styles.flex}
                        fullWidth
                      />
                    </View>
                  ) : (
                    <AppText variant="caption" tone="muted" style={styles.mt8}>
                      Go online to accept this offer.
                    </AppText>
                  )}
                </Card>
              );
            }

            const item = entry.item;
            const jobStatus: string = item.job?.status || item.status;
            const codPending =
              item.job?.status === 'delivered' &&
              item.job?.order_id &&
              item.job?.payment_method === 'COD' &&
              item.job?.payment_status === 'pending';

            return (
              <Card key={item.id} style={item.status === 'offered' ? styles.offer : undefined}>
                <View style={styles.rowBetween}>
                  <AppText variant="bodyStrong" selectable numberOfLines={1} style={styles.flex}>
                    {item.job?.order_id || 'Delivery job'}
                  </AppText>
                  <StatusPill label={humanize(jobStatus)} tone={jobTone(jobStatus)} />
                </View>
                <View style={styles.metaRow}>
                  <Ionicons name="calendar-outline" size={14} color={colors.textMuted} />
                  <AppText variant="caption" tone="muted">
                    {new Date(item.offered_at).toLocaleDateString('en-IN')}
                  </AppText>
                  {item.job?.partner_earnings ? (
                    <AppText variant="caption" tone="points" style={styles.bold}>
                      · Earn {rupees(Number(item.job.partner_earnings))}
                    </AppText>
                  ) : null}
                </View>
                {item.job?.drop_area || item.job?.drop_pin ? (
                  <View style={styles.metaRow}>
                    <Ionicons name="location-outline" size={14} color={colors.textMuted} />
                    <AppText variant="caption" tone="muted">
                      {[item.job?.drop_area, item.job?.drop_pin ? `PIN ${item.job.drop_pin}` : null].filter(Boolean).join(' · ')}
                    </AppText>
                  </View>
                ) : null}

                {item.status === 'offered' && online ? (
                  <View style={styles.actions}>
                    <Button label="Reject" variant="secondary" size="sm" onPress={() => handleAssignment(item.id, 'reject')} style={styles.flex} fullWidth />
                    <Button label="Accept" size="sm" icon="checkmark" onPress={() => handleAssignment(item.id, 'accept')} style={styles.flex} fullWidth />
                  </View>
                ) : null}
                {active && item.job?.status === 'accepted' ? (
                  <Button label="Picked up" icon="bag-check" fullWidth onPress={() => handleProgress(item.job.id, 'picked_up')} style={styles.mt12} />
                ) : null}
                {active && item.job?.status === 'picked_up' ? (
                  <Button label="Out for delivery" icon="bicycle" fullWidth onPress={() => handleProgress(item.job.id, 'out_for_delivery')} style={styles.mt12} />
                ) : null}
                {active && item.job?.status === 'out_for_delivery' ? (
                  <Button label="Mark delivered" icon="checkmark-done" fullWidth onPress={() => handleProgress(item.job.id, 'delivered')} style={styles.mt12} />
                ) : null}
                {codPending ? (
                  <View style={styles.cod}>
                    <View style={styles.rowGap}>
                      <Ionicons name="cash" size={18} color={tones.points.fg} />
                      <AppText variant="caption" style={styles.flex}>
                        Collect {rupees(Number(item.job?.order_total || 0))} cash from the customer.
                      </AppText>
                    </View>
                    <Button
                      label={
                        deliveryActionLoading === 'cod:' + item.job.order_id
                          ? 'Recording…'
                          : `Cash collected ${rupees(Number(item.job?.order_total || 0))}`
                      }
                      icon="cash-outline"
                      fullWidth
                      loading={deliveryActionLoading === 'cod:' + item.job.order_id}
                      disabled={!!deliveryActionLoading}
                      onPress={() => handleCODCollection(item.job.order_id, Number(item.job?.order_total || 0))}
                      style={styles.mt8}
                    />
                  </View>
                ) : null}
              </Card>
            );
          })}
        </View>
      )}

      {/* Account */}
      <SectionHeader title="Delivery account" />
      <Card padded={false}>
        <Row icon="bicycle-outline" label="Vehicle" value={humanize(partner.vehicle_type)} />
        <Row icon="pricetag-outline" label="Vehicle number" value={partner.vehicle_number || 'Not provided'} divider />
        <Row icon="map-outline" label="Area" value={partner.city_area || 'Not provided'} divider />
        <Row icon="call-outline" label="Phone" value={partner.phone || 'Not provided'} divider />
        <Row
          icon="navigate-outline"
          label="Live location"
          value={partner.location_updated_at ? 'GPS active' : active ? 'Waiting for GPS' : 'Offline'}
          divider
        />
      </Card>

      {/* Payouts */}
      <SectionHeader title="Payouts" />
      <Card padded={false}>
        {payouts.length === 0 ? (
          <AppText tone="muted" style={styles.padded}>
            No payouts yet. Completed deliveries are paid out here.
          </AppText>
        ) : (
          payouts.slice(0, 5).map((item, i) => (
            <View key={item.id} style={[styles.payout, i > 0 && styles.divider]}>
              <View style={styles.flex}>
                <AppText variant="bodyStrong" style={styles.tabular}>
                  {rupees(Number(item.amount))}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {new Date(item.created_at).toLocaleDateString('en-IN')}
                </AppText>
              </View>
              <StatusPill
                label={humanize(String(item.status))}
                tone={item.status === 'paid' ? 'success' : item.status === 'pending' ? 'warning' : 'neutral'}
              />
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

function Row({
  icon,
  label,
  value,
  divider = false,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
  divider?: boolean;
}) {
  return (
    <View style={[styles.infoRow, divider && styles.divider]}>
      <Ionicons name={icon} size={18} color={colors.textMuted} />
      <AppText tone="muted" style={styles.flex}>
        {label}
      </AppText>
      <AppText variant="bodyStrong" numberOfLines={1} style={styles.infoValue}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.7 },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  mb12: { marginBottom: space.md },
  padded: { padding: space.lg },
  center: { alignItems: 'center', paddingTop: space.lg },
  bigIcon: {
    width: 64,
    height: 64,
    borderRadius: radius.xl,
    backgroundColor: palette.limeBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  hero: { padding: space.xl, borderRadius: radius.xl },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: palette.midnight2,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  heroError: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    marginTop: space.md,
    padding: space.sm,
    borderRadius: radius.md,
    backgroundColor: palette.midnight2,
  },
  statRow: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  list: { gap: space.md },
  offer: { borderColor: colors.points, borderWidth: 1.5 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: space.xs },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  cod: {
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.pointsSoft,
  },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  infoValue: { maxWidth: '55%' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  payout: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
});
