import React, { useCallback, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { confirmDestructive, showNotice } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import { getStrings, useT } from '@/lib/i18n';
import {
  SkillRequest,
  completeSkillRequest,
  customerUpdateSkillRequest,
  errorMessage,
  getMySkillRequests,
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

/** "Sat, 12 Dec, 2:00 pm" in the app language, with Western digits. */
const when = (iso: string | null) => {
  const s = getStrings();
  if (!iso) return s.skillRequests.flexibleTime;
  const d = new Date(iso);
  const dates = s.dates;
  return `${dates.weekdaysShort[d.getDay()]}, ${dates.shortDayTime(
    d.getDate(),
    dates.monthsShort[d.getMonth()],
    dates.time(d.getHours(), d.getMinutes()),
  )}`;
};

export default function SkillRequestsScreen() {
  const t = useT();
  if (!FEATURES.wardSkills) return <FeatureUnavailable title={t.skillRequests.title} fallbackHref="/skills" />;
  return <SkillRequestsList />;
}

function SkillRequestsList() {
  const router = useRouter();
  const w = useT().skillRequests;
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

  const header = <ScreenHeader title={w.title} subtitle="Ward Skills" fallbackHref="/skills" />;

  if (state === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (state === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={w.loadError} onRetry={() => { setState('loading'); load(); }} />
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
            ['customer', w.tabBooked, counts.customer],
            ['provider', w.tabWithMe, counts.provider],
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
              title={w.emptyCustomerTitle}
              message={w.emptyCustomerBody}
              actionLabel={w.browse}
              onAction={() => router.replace('/skills')}
            />
          ) : (
            <EmptyState
              icon="briefcase-outline"
              title={w.emptyProviderTitle}
              message={w.emptyProviderBody}
              actionLabel={w.yourProfile}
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
  const w = useT().skillRequests;
  const [busy, setBusy] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteAmount, setQuoteAmount] = useState('');
  const [quoteNote, setQuoteNote] = useState('');
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);

  const run = (key: string, action: () => Promise<void>, confirm?: string) => {
    const go = async () => {
      setBusy(key);
      setError(null);
      try {
        await action();
        await onChanged();
      } catch (e) {
        setError(errorMessage(e, getStrings().skillRequests.actionFailed));
      } finally {
        setBusy(null);
      }
    };
    if (confirm) {
      confirmDestructive({ title: confirm, message: '', confirmLabel: getStrings().skillRequests.yes, onConfirm: () => void go() });
      return;
    }
    void go();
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
        <StatusPill label={w.status[r.status]} tone={requestStatusTone[r.status]} />
      </View>

      <AppText style={styles.mt8}>{r.description}</AppText>
      {r.area ? (
        <AppText variant="caption" tone="muted" style={styles.mt4}>
          {w.area(r.area)}
        </AppText>
      ) : null}

      {r.quote_amount != null ? (
        <View style={styles.quoteBox}>
          <AppText variant="bodyStrong">{w.quote(r.quote_amount.toLocaleString('en-IN'))}</AppText>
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
          accessibilityLabel={w.call(phone)}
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
          label={w.acceptQuote}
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
            label={w.accept}
            size="sm"
            loading={busy === 'accept'}
            onPress={() => run('accept', () => respondToSkillRequest(r.id, 'accept'))}
            style={styles.flex}
          />
          <Button label={w.sendQuote} size="sm" variant="secondary" onPress={() => setQuoting(true)} style={styles.flex} />
          <Button
            label={w.decline}
            size="sm"
            variant="ghost"
            loading={busy === 'decline'}
            onPress={() => run('decline', () => respondToSkillRequest(r.id, 'decline'), w.declineConfirm)}
          />
        </View>
      ) : null}

      {!isCustomer && quoting ? (
        <View style={styles.mt12}>
          <TextField label={w.priceLabel} value={quoteAmount} onChangeText={setQuoteAmount} keyboardType="number-pad" prefix="₹" />
          <TextField label={w.noteLabel} value={quoteNote} onChangeText={setQuoteNote} placeholder={w.notePlaceholder} />
          <View style={styles.buttonRow}>
            <Button label={w.cancel} size="sm" variant="secondary" onPress={() => setQuoting(false)} style={styles.flex} />
            <Button
              label={w.sendQuote}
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
          {w.waitingQuote}
        </AppText>
      ) : null}

      {/* Shared actions */}
      {r.status === 'accepted' ? (
        <Button
          label={w.markDone}
          icon="checkmark-done"
          variant="secondary"
          loading={busy === 'done'}
          fullWidth
          onPress={() => run('done', () => completeSkillRequest(r.id), w.markDoneConfirm)}
          style={styles.mt12}
        />
      ) : null}

      {isCustomer && (r.status === 'requested' || r.status === 'quoted' || r.status === 'accepted') ? (
        <Button
          label={w.cancelRequest}
          variant="ghost"
          size="sm"
          loading={busy === 'cancel'}
          onPress={() => run('cancel', () => customerUpdateSkillRequest(r.id, 'cancel'), w.cancelConfirm)}
          style={styles.mt8}
        />
      ) : null}

      {/* Rating */}
      {isCustomer && r.status === 'done' && !r.has_review ? (
        <View style={styles.mt12}>
          <AppText variant="bodyStrong">{w.howDidItGo}</AppText>
          <View style={styles.stars} accessibilityRole="radiogroup">
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                onPress={() => setRating(n)}
                accessibilityRole="radio"
                accessibilityState={{ selected: rating === n }}
                accessibilityLabel={w.stars(n)}
                hitSlop={6}
              >
                <Ionicons name={n <= rating ? 'star' : 'star-outline'} size={30} color={colors.streak} />
              </Pressable>
            ))}
          </View>
          <TextField label={w.commentLabel} value={comment} onChangeText={setComment} maxLength={500} />
          <Button
            label={w.submitRating}
            size="sm"
            disabled={rating === 0}
            loading={busy === 'review'}
            onPress={() =>
              run('review', async () => {
                await reviewSkillRequest(r.id, rating, comment.trim());
                showNotice(getStrings().skillRequests.ratedTitle, getStrings().skillRequests.ratedBody);
              })
            }
          />
        </View>
      ) : null}

      {isCustomer && r.status === 'done' && r.has_review ? (
        <AppText variant="caption" tone="muted" style={styles.mt12}>
          {w.youRated(r.my_rating ?? 0)}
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
