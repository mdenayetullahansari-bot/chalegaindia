import React, { useCallback, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { confirmAction, notify } from '@/components/admin/adminDialogs';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import {
  SkillRequest,
  completeSkillRequest,
  customerUpdateSkillRequest,
  errorMessage,
  getMySkillRequests,
  requestStatusLabel,
  requestStatusTone,
  respondToSkillRequest,
  reviewSkillRequest,
} from '@/services/skillsService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  StatusPill,
  TextField,
  colors,
  radius,
  space,
  tones,
} from '@/ui';

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    : 'Flexible time';

export default function SkillRequestsScreen() {
  if (!FEATURES.wardSkills) return <FeatureUnavailable title="My bookings" fallbackHref="/skills" />;
  return <SkillRequestsList />;
}

function SkillRequestsList() {
  const router = useRouter();
  const [requests, setRequests] = useState<SkillRequest[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [tab, setTab] = useState<'customer' | 'provider'>('customer');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const rows = await getMySkillRequests();
      setRequests(rows);
      setState('ready');
      // Providers with incoming requests and no bookings of their own land on their tab.
      if (rows.length > 0 && !rows.some((r) => r.role === 'customer')) setTab('provider');
    } catch (error) {
      console.log('Ward Skills: requests load failed', error);
      setState('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const visible = useMemo(() => requests.filter((r) => r.role === tab), [requests, tab]);
  const counts = useMemo(
    () => ({
      customer: requests.filter((r) => r.role === 'customer').length,
      provider: requests.filter((r) => r.role === 'provider' && (r.status === 'requested' || r.status === 'accepted')).length,
    }),
    [requests],
  );

  const header = <ScreenHeader title="My bookings" subtitle="Ward Skills" fallbackHref="/skills" />;

  if (state === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your bookings…" />
      </Screen>
    );
  }

  if (state === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title="We couldn’t load your bookings" onRetry={() => { setState('loading'); load(); }} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      edges={['top', 'bottom']}
      header={header}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
    >
      <View style={styles.segment}>
        {(
          [
            ['customer', 'I booked', counts.customer],
            ['provider', 'Booked with me', counts.provider],
          ] as const
        ).map(([value, label, count]) => (
          <Pressable
            key={value}
            onPress={() => setTab(value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === value }}
            style={[styles.segmentItem, tab === value && styles.segmentActive]}
          >
            <AppText variant="bodyStrong" tone={tab === value ? 'default' : 'muted'}>
              {label}
              {count > 0 ? ` (${count})` : ''}
            </AppText>
          </Pressable>
        ))}
      </View>

      {visible.length === 0 ? (
        <Card style={styles.mt12}>
          {tab === 'customer' ? (
            <EmptyState
              icon="calendar-outline"
              title="No bookings yet"
              message="Find a skilled neighbour and send a request."
              actionLabel="Browse Ward Skills"
              onAction={() => router.replace('/skills')}
            />
          ) : (
            <EmptyState
              icon="briefcase-outline"
              title="No requests yet"
              message="Requests from neighbours appear here once your skill profile is live."
              actionLabel="Your skill profile"
              onAction={() => router.push('/skill-register')}
            />
          )}
        </Card>
      ) : (
        <View style={styles.list}>
          {visible.map((r) => (
            <RequestCard key={r.id} request={r} onChanged={load} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function RequestCard({ request: r, onChanged }: { request: SkillRequest; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteAmount, setQuoteAmount] = useState('');
  const [quoteNote, setQuoteNote] = useState('');
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);

  const run = async (key: string, action: () => Promise<void>, confirm?: string) => {
    if (confirm && !(await confirmAction(confirm, 'Yes'))) return;
    setBusy(key);
    setError(null);
    try {
      await action();
      await onChanged();
    } catch (e) {
      setError(errorMessage(e, 'That didn’t work. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const isCustomer = r.role === 'customer';
  const phone = isCustomer ? r.provider_phone : r.customer_phone;
  const quoteValue = Number(quoteAmount);

  return (
    <Card>
      <View style={styles.rowBetween}>
        <View style={styles.flex}>
          <AppText variant="subheading" numberOfLines={1}>
            {isCustomer ? r.provider_name : r.customer_name}
          </AppText>
          <AppText variant="caption" tone="muted">
            {when(r.preferred_at)}
          </AppText>
        </View>
        <StatusPill label={requestStatusLabel[r.status]} tone={requestStatusTone[r.status]} />
      </View>

      <AppText style={styles.mt8}>{r.description}</AppText>
      {r.area ? (
        <AppText variant="caption" tone="muted" style={styles.mt4}>
          Area: {r.area}
        </AppText>
      ) : null}

      {r.quote_amount != null ? (
        <View style={styles.quoteBox}>
          <AppText variant="bodyStrong">Quote: ₹{r.quote_amount.toLocaleString('en-IN')}</AppText>
          {r.quote_note ? (
            <AppText variant="caption" tone="muted">
              {r.quote_note}
            </AppText>
          ) : null}
        </View>
      ) : null}

      {phone ? (
        <Pressable
          onPress={() => Linking.openURL(`tel:${phone.replace(/\s/g, '')}`)}
          accessibilityRole="button"
          accessibilityLabel={`Call ${phone}`}
          style={styles.callRow}
        >
          <Ionicons name="call" size={18} color={colors.primary} />
          <AppText variant="bodyStrong" tone="primary">
            {phone}
          </AppText>
        </Pressable>
      ) : null}

      {/* Customer actions */}
      {isCustomer && r.status === 'quoted' ? (
        <Button
          label="Accept quote"
          icon="checkmark"
          loading={busy === 'accept'}
          fullWidth
          onPress={() => run('accept', () => customerUpdateSkillRequest(r.id, 'accept_quote'))}
          style={styles.mt12}
        />
      ) : null}

      {/* Provider actions */}
      {!isCustomer && r.status === 'requested' && !quoting ? (
        <View style={[styles.buttonRow, styles.mt12]}>
          <Button
            label="Accept"
            size="sm"
            loading={busy === 'accept'}
            onPress={() => run('accept', () => respondToSkillRequest(r.id, 'accept'))}
            style={styles.flex}
          />
          <Button label="Send quote" size="sm" variant="secondary" onPress={() => setQuoting(true)} style={styles.flex} />
          <Button
            label="Decline"
            size="sm"
            variant="ghost"
            loading={busy === 'decline'}
            onPress={() => run('decline', () => respondToSkillRequest(r.id, 'decline'), 'Decline this request?')}
          />
        </View>
      ) : null}

      {!isCustomer && quoting ? (
        <View style={styles.mt12}>
          <TextField label="Your price (₹)" value={quoteAmount} onChangeText={setQuoteAmount} keyboardType="number-pad" prefix="₹" />
          <TextField label="Note (optional)" value={quoteNote} onChangeText={setQuoteNote} placeholder="e.g. Includes paint, 2 days" />
          <View style={styles.buttonRow}>
            <Button label="Cancel" size="sm" variant="secondary" onPress={() => setQuoting(false)} style={styles.flex} />
            <Button
              label="Send quote"
              size="sm"
              loading={busy === 'quote'}
              disabled={!Number.isInteger(quoteValue) || quoteValue < 0 || !quoteAmount.trim()}
              onPress={() =>
                run('quote', async () => {
                  await respondToSkillRequest(r.id, 'quote', { amount: quoteValue, note: quoteNote.trim() });
                  setQuoting(false);
                })
              }
              style={styles.flex}
            />
          </View>
        </View>
      ) : null}

      {!isCustomer && r.status === 'quoted' ? (
        <AppText variant="caption" tone="muted" style={styles.mt12}>
          Waiting for the customer to accept your quote.
        </AppText>
      ) : null}

      {/* Shared actions */}
      {r.status === 'accepted' ? (
        <Button
          label="Mark job as done"
          icon="checkmark-done"
          variant="secondary"
          loading={busy === 'done'}
          fullWidth
          onPress={() => run('done', () => completeSkillRequest(r.id), 'Mark this job as done?')}
          style={styles.mt12}
        />
      ) : null}

      {isCustomer && (r.status === 'requested' || r.status === 'quoted' || r.status === 'accepted') ? (
        <Button
          label="Cancel request"
          variant="ghost"
          size="sm"
          loading={busy === 'cancel'}
          onPress={() => run('cancel', () => customerUpdateSkillRequest(r.id, 'cancel'), 'Cancel this request?')}
          style={styles.mt8}
        />
      ) : null}

      {/* Rating */}
      {isCustomer && r.status === 'done' && !r.has_review ? (
        <View style={styles.mt12}>
          <AppText variant="bodyStrong">How did it go?</AppText>
          <View style={styles.stars} accessibilityRole="radiogroup">
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                onPress={() => setRating(n)}
                accessibilityRole="radio"
                accessibilityState={{ selected: rating === n }}
                accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}
                hitSlop={6}
              >
                <Ionicons name={n <= rating ? 'star' : 'star-outline'} size={30} color={colors.streak} />
              </Pressable>
            ))}
          </View>
          <TextField label="Comment (optional)" value={comment} onChangeText={setComment} maxLength={500} />
          <Button
            label="Submit rating"
            size="sm"
            disabled={rating === 0}
            loading={busy === 'review'}
            onPress={() =>
              run('review', async () => {
                await reviewSkillRequest(r.id, rating, comment.trim());
                notify('Thank you for rating this job.', 'Rating saved');
              })
            }
          />
        </View>
      ) : null}

      {isCustomer && r.status === 'done' && r.has_review ? (
        <AppText variant="caption" tone="muted" style={styles.mt12}>
          You rated this job {r.my_rating}★.
        </AppText>
      ) : null}

      {error ? (
        <AppText variant="caption" tone="danger" style={styles.mt8}>
          {error}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  buttonRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  list: { gap: space.md, marginTop: space.md },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  segment: {
    flexDirection: 'row',
    padding: space.xs,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: radius.sm,
  },
  segmentActive: { backgroundColor: colors.surface },
  quoteBox: {
    marginTop: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: tones.points.bg,
  },
  callRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.md,
    minHeight: 44,
  },
  stars: { flexDirection: 'row', gap: space.sm, marginVertical: space.sm },
});
