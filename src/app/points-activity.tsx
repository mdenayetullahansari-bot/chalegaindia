import React, {
  useCallback,
  useEffect,
  useState,
} from 'react';

import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import {
  useFocusEffect,
  useRouter,
} from 'expo-router';

import { supabase } from '../lib/supabase';
import {
  AppText,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  Stat,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

type PointsTransaction = {
  id: string;
  amount: number;
  balance_after: number;
  transaction_type: string;
  transaction_key: string;
  description: string;
  created_at: string;
  title: string;
  type: string;
  timestamp: string;
};

import {
  formatLocalDateTime,
} from '../lib/date';

export default function PointsActivityScreen() {
  const router = useRouter();

  const [points, setPoints] =
    useState(0);

  const [history, setHistory] =
    useState<PointsTransaction[]>(
      []
    );

  const [loading, setLoading] =
    useState(true);

  const [loadError, setLoadError] =
    useState(false);

  /*
   * ----------------------------------------------------
   * LOAD ACTIVITY
   * ----------------------------------------------------
   */
  const loadActivity =
    useCallback(async () => {
      try {
        setLoading(true);
        setLoadError(false);

        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) throw userError;
        if (!user) {
          throw new Error(
            'Please sign in to view your Chalega Points activity.'
          );
        }

        const [
          { data: profile, error: profileError },
          { data: transactions, error: transactionsError },
        ] = await Promise.all([
          supabase
            .from('profiles')
            .select('points')
            .eq('id', user.id)
            .single(),
          supabase.rpc('get_my_points_transactions'),
        ]);

        if (profileError) throw profileError;
        if (transactionsError) throw transactionsError;

        setPoints(
          Math.max(0, Number(profile?.points) || 0)
        );

        const serverHistory = (transactions ?? []) as Array<{
          id: string;
          amount: number;
          balance_after: number;
          transaction_type: string;
          transaction_key: string;
          description: string;
          created_at: string;
        }>;

        setHistory(
          serverHistory.map(item => ({
            ...item,
            title:
              item.transaction_type === 'health_checkin'
                ? 'Health Check-in'
                : item.transaction_type === 'reward_redemption'
                  ? 'Reward Redeemed'
                  : item.transaction_type === 'competition_reward'
                    ? 'Competition Reward'
                    : item.description,
            type: item.transaction_type,
            timestamp: item.created_at,
          }))
        );
      } catch (error) {
        console.log(
          'Could not load Chalega Points activity:',
          error
        );
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    }, []);

  /*
   * ----------------------------------------------------
   * INITIAL LOAD
   * ----------------------------------------------------
   */
  useEffect(() => {
    loadActivity();
  }, [loadActivity]);

  /*
   * ----------------------------------------------------
   * REFRESH WHEN SCREEN OPENS
   * ----------------------------------------------------
   */
  useFocusEffect(
    useCallback(() => {
      loadActivity();
    }, [loadActivity])
  );

  /*
   * ----------------------------------------------------
   * TOTAL EARNED
   * ----------------------------------------------------
   */
  const earnedPoints =
    history
      .filter(
        item =>
          item.amount > 0
      )
      .reduce(
        (
          total,
          item
        ) =>
          total +
          item.amount,
        0
      );

  /*
   * ----------------------------------------------------
   * TOTAL SPENT
   * ----------------------------------------------------
   */
  const spentPoints =
    history
      .filter(
        item =>
          item.amount < 0
      )
      .reduce(
        (
          total,
          item
        ) =>
          total +
          Math.abs(
            item.amount
          ),
        0
      );


  /* ---------------------------------------------------------------- */
  /* UI — presentation only.                                          */
  /* ---------------------------------------------------------------- */

  const header = <ScreenHeader title="Points activity" fallbackHref="/rewards" />;
  const fmt = (n: number) => n.toLocaleString('en-IN');

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your activity…" />
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState
            title="We couldn’t load your activity"
            message="Your points are safe on our server. Check your connection and try again."
            onRetry={loadActivity}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card variant="hero" style={styles.hero}>
        <AppText variant="overline" tone="onDarkMuted">
          Current balance
        </AppText>
        <View style={styles.balanceRow}>
          <Ionicons name="star" size={24} color={palette.orangeBright} />
          <AppText variant="metric" tone="onDark" style={styles.tabular}>
            {fmt(points)}
          </AppText>
          <AppText tone="onDarkMuted" style={styles.semibold}>
            points
          </AppText>
        </View>
      </Card>

      <View style={styles.statRow}>
        <Stat label="Earned" icon="arrow-up" tone="success" value={`+${fmt(earnedPoints)}`} />
        <Stat label="Spent" icon="arrow-down" tone="danger" value={`−${fmt(spentPoints)}`} />
      </View>

      <View style={styles.sectionRow}>
        <AppText variant="heading" accessibilityRole="header">
          All activity
        </AppText>
        <AppText variant="caption" tone="muted">
          {history.length} {history.length === 1 ? 'transaction' : 'transactions'}
        </AppText>
      </View>

      <Card padded={false}>
        {history.length === 0 ? (
          <EmptyState
            icon="sparkles-outline"
            title="No activity yet"
            message="Complete a walking mission or a healthy challenge and your points will appear here."
            actionLabel="See missions"
            onAction={() => router.push('/missions')}
          />
        ) : (
          history.map((item, index) => {
            const positive = item.amount > 0;
            return (
              <View
                key={item.id}
                style={[styles.txRow, index > 0 && styles.divider]}
                accessible
                accessibilityLabel={`${item.title}, ${positive ? 'plus' : 'minus'} ${Math.abs(item.amount)} points, ${formatLocalDateTime(item.timestamp)}`}
              >
                <View
                  style={[
                    styles.txIcon,
                    { backgroundColor: positive ? colors.successSoft : colors.dangerSoft },
                  ]}
                >
                  <Ionicons
                    name={positive ? 'arrow-up' : 'arrow-down'}
                    size={16}
                    color={positive ? colors.success : colors.danger}
                  />
                </View>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" numberOfLines={2}>
                    {item.title}
                  </AppText>
                  {item.description && item.description !== item.title ? (
                    <AppText variant="caption" tone="muted" numberOfLines={2}>
                      {item.description}
                    </AppText>
                  ) : null}
                  <AppText variant="caption" tone="subtle">
                    {formatLocalDateTime(item.timestamp)}
                  </AppText>
                </View>
                <AppText
                  variant="bodyStrong"
                  tone={positive ? 'success' : 'danger'}
                  style={styles.tabular}
                >
                  {positive ? `+${item.amount}` : `${item.amount}`}
                </AppText>
              </View>
            );
          })
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  semibold: { fontWeight: '600' },
  tabular: { fontVariant: ['tabular-nums'] },
  hero: { padding: space.xl, borderRadius: radius.xl },
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  statRow: { flexDirection: 'row', gap: space.md, marginTop: space.md },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: space.xxl,
    marginBottom: space.md,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  txIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
