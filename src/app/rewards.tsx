import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { supabase } from '../lib/supabase';
import { createRewardedAd } from '@/lib/rewardedAds';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconBadge,
  ListRow,
  LoadingState,
  ProgressBar,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  colors,
  palette,
  radius,
  space,
} from '@/ui';
import type { IconName, Tone } from '@/ui';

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
import { formatLocalDateTime } from '../lib/date';

type Reward = {
  id: string;
  emoji: string;
  category: string;
  title: string;
  description: string;
  cost: number;
};

const DEFAULT_REWARDS: Reward[] = [];


export default function RewardsScreen() {
  const router = useRouter();

  const [points, setPoints] = useState(0);
  const [history, setHistory] = useState<PointsTransaction[]>([]);
  const [claimed, setClaimed] = useState<string[]>([]);
  const [rewards, setRewards] = useState<Reward[]>(DEFAULT_REWARDS);
  const [loading, setLoading] = useState(true);
  const [adReady, setAdReady] = useState(false);
  const [adStatus, setAdStatus] = useState<'loading' | 'ready' | 'error' | 'sign-in'>('loading');
  const [adBusy, setAdBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const loadWallet = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(false);

      const [
        { data: profileData, error: profileError },
        { data: transactionData, error: transactionError },
        { data: redemptionData, error: redemptionError },
        { data: rewardCatalogData, error: rewardCatalogError },
      ] = await Promise.all([
        supabase
          .from('profiles')
          .select('points')
          .single(),
        supabase.rpc('get_my_points_transactions'),
        supabase.rpc('get_my_reward_redemptions'),
        supabase
          .from('chalega_reward_catalog')
          .select('id, emoji, category, title, description, cost')
          .eq('active', true)
          .order('sort_order', { ascending: true }),
      ]);

      if (profileError) throw profileError;
      if (transactionError) throw transactionError;
      if (redemptionError) throw redemptionError;
      if (rewardCatalogError) throw rewardCatalogError;

      setPoints(
        Math.max(
          0,
          Math.round(Number(profileData?.points) || 0)
        )
      );
      
      setRewards(
        (rewardCatalogData ?? []).map(
          (reward: {
            id: string;
            emoji: string;
            category: string;
            title: string;
            description: string;
            cost: number;
          }) => ({
            id: reward.id,
            emoji: reward.emoji,
            category: reward.category,
            title: reward.title,
            description: reward.description,
            cost: Number(reward.cost) || 0,
          })
        )
      );

      setHistory(
        (transactionData ?? []).map(
          (transaction: {
            id: string;
            amount: number;
            balance_after: number;
            transaction_type: string;
            transaction_key: string;
            description: string;
            created_at: string;
          }) => ({
            ...transaction,
            title: transaction.description,
            type: transaction.transaction_type,
            timestamp: transaction.created_at,
          })
        )
      );

      setClaimed(
        (redemptionData ?? [])
          .map(
            (redemption: { reward_id: string | null }) =>
              redemption.reward_id
          )
          .filter(
            (rewardId: string | null): rewardId is string =>
              Boolean(rewardId)
          )
      );
    } catch (error) {
      console.log(
        'Could not load Chalega wallet:',
        error
      );
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWallet();
  }, [loadWallet]);

  const rewardedAd = useMemo(
    () => createRewardedAd(),
    []
  );

  useEffect(() => {
    if (!rewardedAd) {
      return;
    }

    const removeLoaded = rewardedAd.addListener(
      'loaded',
      () => {
        setAdReady(true);
        setAdStatus('ready');
      }
    );

    const removeClosed = rewardedAd.addListener(
      'closed',
      () => {
        setAdReady(false);
        setAdStatus('loading');
      }
    );

    const removeError = rewardedAd.addListener(
      'error',
      error => {
        setAdReady(false);
        setAdStatus(
          error instanceof Error && /sign in/i.test(error.message)
            ? 'sign-in'
            : 'error'
        );
      }
    );

    rewardedAd.load();

    return () => {
      removeLoaded();
      removeClosed();
      removeError();
    };
  }, [rewardedAd]);

  const watchAdForCoins = async () => {
    if (!rewardedAd || adBusy) {
      if (Platform.OS === 'web') {
        Alert.alert(
          'Watch Ads on Mobile',
          'Rewarded ads are available in the Chalega mobile app.'
        );
      }
      return;
    }

    if (adStatus === 'sign-in') {
      Alert.alert(
        'Sign in to earn Coins',
        'Create an account to watch rewarded ads and have your Coins saved to your wallet.',
        [
          { text: 'NOT NOW', style: 'cancel' },
          { text: 'SIGN IN', onPress: () => router.push('/auth') },
        ]
      );
      return;
    }

    if (!adReady) {
      if (adStatus === 'error') {
        setAdStatus('loading');
        rewardedAd.load();
      }
      return;
    }

    let signInRequired = false;

    try {
      setAdBusy(true);
      setAdReady(false);
      setAdStatus('loading');

      await rewardedAd.show();
      await loadWallet();

      Alert.alert(
        '🎉 Coins Added',
        'Your 25 Chalega Coins were verified and added to your wallet.'
      );
    } catch (error) {
      console.warn('[REWARDED AD] Error:', error);

      if (error instanceof Error && /sign in/i.test(error.message)) {
        signInRequired = true;
        setAdStatus('sign-in');
        Alert.alert(
          'Sign in to earn Coins',
          'Create an account to watch rewarded ads and have your Coins saved to your wallet.',
          [
            { text: 'NOT NOW', style: 'cancel' },
            { text: 'SIGN IN', onPress: () => router.push('/auth') },
          ]
        );
      } else {
        setAdStatus('error');
        Alert.alert(
          'Reward Verification',
          'The ad completed, but verification is still pending. Please check your Coin wallet again shortly.'
        );
      }
    } finally {
      setAdBusy(false);
      if (!signInRequired) {
        rewardedAd.load();
      }
    }
  };

  /*
   * Refresh whenever the user returns to Rewards.
   * This means Walking or Missions can change the
   * balance and Rewards immediately reflects it.
   */
  useFocusEffect(
    useCallback(() => {
      loadWallet();
    }, [loadWallet])
  );

  const level = useMemo(() => {
    if (points >= 5000) return 5;
    if (points >= 2500) return 4;
    if (points >= 1000) return 3;
    if (points >= 500) return 2;
    return 1;
  }, [points]);

  const levelName = [
    'New Walker',
    'Active Walker',
    'Healthy Walker',
    'Chalega Pro',
    'Chalega Champion',
  ][level - 1];

  const levelStart = [
    0,
    500,
    1000,
    2500,
    5000,
  ][level - 1];

  const levelEnd =
    level === 5
      ? 5000
      : [500, 1000, 2500, 5000][level - 1];

  const progress =
    level === 5
      ? 100
      : Math.min(
          100,
          Math.max(
            0,
            ((points - levelStart) /
              (levelEnd - levelStart)) *
              100
          )
        );

  const nextLevelPoints =
    level === 5
      ? 0
      : Math.max(levelEnd - points, 0);

  const recentHistory = history.slice(0, 6);

  const claimReward = async (reward: Reward) => {
    if (claimed.includes(reward.id)) {
      Alert.alert(
        'Already Claimed',
        'This reward has already been claimed.'
      );
      return;
    }

    if (points < reward.cost) {
      Alert.alert(
        'Keep Walking 🚶',
        `You need ${(
          reward.cost - points
        ).toLocaleString('en-IN')} more Chalega Coins.`
      );
      return;
    }

    const redeem = async () => {
      try {
        const {
          data: redemptionResult,
          error: redemptionError,
        } = await supabase.rpc(
          'redeem_chalega_reward',
          {
            p_reward_id: reward.id,
          }
        );

        if (redemptionError) {
          throw redemptionError;
        }

        const newBalance = Math.max(
          0,
          Math.round(
            Number(redemptionResult?.balance) || 0
          )
        );

        setPoints(newBalance);

        await loadWallet();

        if (Platform.OS === 'web') {
          window.alert(
            `${reward.title} has been redeemed successfully!`
          );
        } else {
          Alert.alert(
            '🎉 Reward Redeemed!',
            `${reward.title} has been added to your Chalega rewards history.`,
            [
              {
                text: 'KEEP GOING',
              },
            ]
          );
        }
      } catch (error) {
        console.log(
          'Reward redemption failed:',
          error
        );

        if (Platform.OS === 'web') {
          window.alert(
            'We could not complete the redemption.'
          );
        } else {
          Alert.alert(
            'Something went wrong',
            'We could not complete the redemption.'
          );
        }
      }
    };

    const message =
      `Use ${reward.cost.toLocaleString(
        'en-IN'
      )} Chalega Coins for ${reward.title}?`;

    if (Platform.OS === 'web') {
      const confirmed = window.confirm(
        `Redeem Reward?\n\n${message}`
      );

      if (confirmed) {
        await redeem();
      }

      return;
    }

    Alert.alert(
      'Redeem Reward?',
      message,
      [
        {
          text: 'CANCEL',
          style: 'cancel',
        },
        {
          text: 'REDEEM',
          onPress: redeem,
        },
      ]
    );
  };

  const showAllHistory = () => {
    router.push('/points-activity');
  };

  /* ---------------------------------------------------------------- */
  /* UI — presentation only. Wallet, redemption and ad logic above is */
  /* unchanged.                                                       */
  /* ---------------------------------------------------------------- */

  const header = <ScreenHeader title="Rewards" fallbackHref="/more" />;
  const fmt = (n: number) => n.toLocaleString('en-IN');
  const adsAvailable = Platform.OS !== 'web' && !!rewardedAd;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your Chalega wallet…" />
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState
            title="We couldn’t load your wallet"
            message="Your points are safe on our server. Check your connection and try again."
            onRetry={loadWallet}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      {/* Wallet */}
      <Card variant="hero" style={styles.hero}>
        <AppText variant="overline" tone="onDarkMuted">
          Your Chalega wallet
        </AppText>
        <View style={styles.balanceRow}>
          <Ionicons name="star" size={26} color={palette.orangeBright} />
          <AppText variant="metric" tone="onDark" style={styles.tabular}>
            {fmt(points)}
          </AppText>
          <AppText tone="onDarkMuted" style={styles.semibold}>
            points
          </AppText>
        </View>

        <View style={[styles.rowBetween, styles.mt16]}>
          <AppText variant="caption" tone="onDark" style={styles.bold}>
            Level {level} · {levelName}
          </AppText>
          <AppText variant="caption" tone="onDarkMuted">
            {level === 5 ? 'Top level' : `${fmt(nextLevelPoints)} to level ${level + 1}`}
          </AppText>
        </View>
        <View style={styles.mt8}>
          <ProgressBar
            value={progress / 100}
            color={palette.orangeBright}
            track={palette.midnight3}
            accessibilityLabel="Progress to next level"
          />
        </View>

        <Pressable
          onPress={showAllHistory}
          accessibilityRole="link"
          style={({ pressed }) => [styles.heroLink, pressed && styles.pressed]}
        >
          <AppText variant="caption" tone="onDarkAccent" style={styles.bold}>
            Points activity
          </AppText>
          <Ionicons name="chevron-forward" size={14} color={palette.tealBright} />
        </Pressable>
      </Card>

      {/* Earn */}
      <SectionHeader title="Earn more points" />
      <View style={styles.earnGrid}>
        <EarnTile icon="walk" tone="primary" title="Walk" text="Reach your daily goal" onPress={() => router.push('/walking')} />
        <EarnTile icon="flag" tone="primary" title="Missions" text="Daily healthy actions" onPress={() => router.push('/missions')} />
        <EarnTile icon="heart" tone="danger" title="Check-in" text="30-second daily check-in" onPress={() => router.push('/daily-health-checkin')} />
        <EarnTile
          icon="play-circle"
          tone="points"
          title={adBusy ? 'Verifying…' : 'Watch an ad'}
          text={
            !adsAvailable
              ? 'Available in the mobile app'
              : adBusy
                ? 'Checking your reward'
                : adStatus === 'ready'
                  ? 'Short ad · +25 points'
                  : adStatus === 'sign-in'
                    ? 'Sign in to watch ads and earn +25 points'
                    : adStatus === 'error'
                      ? 'Ad unavailable. Tap to try again.'
                      : 'Loading an ad…'
          }
          // Same rule as main: tappable when ready, after an error (retries)
          // or when sign-in is needed (prompts); not while loading.
          disabled={!adsAvailable || adBusy || adStatus === 'loading'}
          onPress={watchAdForCoins}
        />
      </View>

      {/* Catalogue */}
      <SectionHeader title="Redeem rewards" />
      {rewards.length === 0 ? (
        <Card>
          <EmptyState
            icon="gift-outline"
            title="No rewards available right now"
            message="New rewards are added regularly. Keep earning points so you’re ready."
          />
        </Card>
      ) : (
        <View style={styles.list}>
          {rewards.map((reward) => {
            const alreadyClaimed = claimed.includes(reward.id);
            const affordable = points >= reward.cost;
            const rewardProgress = reward.cost > 0 ? Math.min(1, points / reward.cost) : 1;

            return (
              <Card key={reward.id}>
                <View style={styles.row}>
                  <View style={styles.rewardArt}>
                    <AppText style={styles.rewardEmoji}>{reward.emoji}</AppText>
                  </View>
                  <View style={styles.flex}>
                    <AppText variant="overline" tone="muted">
                      {reward.category}
                    </AppText>
                    <AppText variant="subheading">{reward.title}</AppText>
                    <AppText variant="caption" tone="muted">
                      {reward.description}
                    </AppText>
                  </View>
                </View>

                <View style={[styles.rowBetween, styles.mt12]}>
                  <View style={styles.costRow}>
                    <Ionicons name="star" size={14} color={colors.points} />
                    <AppText variant="bodyStrong" style={styles.tabular}>
                      {fmt(reward.cost)}
                    </AppText>
                  </View>
                  {alreadyClaimed ? (
                    <StatusPill label="Redeemed" tone="success" icon="checkmark" />
                  ) : affordable ? (
                    <StatusPill label="Ready to redeem" tone="points" />
                  ) : (
                    <AppText variant="caption" tone="muted">
                      {fmt(reward.cost - points)} more needed
                    </AppText>
                  )}
                </View>

                {!alreadyClaimed && !affordable ? (
                  <View style={styles.mt8}>
                    <ProgressBar value={rewardProgress} color={colors.points} height={6} />
                  </View>
                ) : null}

                {!alreadyClaimed ? (
                  <Button
                    label={affordable ? 'Redeem' : 'Locked'}
                    icon={affordable ? 'gift' : 'lock-closed'}
                    variant={affordable ? 'primary' : 'secondary'}
                    disabled={!affordable}
                    fullWidth
                    onPress={() => claimReward(reward)}
                    style={styles.mt12}
                  />
                ) : null}
              </Card>
            );
          })}
        </View>
      )}

      {/* Recent activity */}
      <SectionHeader title="Recent activity" actionLabel="View all" onAction={showAllHistory} />
      <Card padded={false}>
        {recentHistory.length === 0 ? (
          <EmptyState
            icon="sparkles-outline"
            title="Your wallet is ready"
            message="Complete a mission or walk to your goal, and your points will appear here."
            actionLabel="See missions"
            onAction={() => router.push('/missions')}
          />
        ) : (
          recentHistory.map((item, index) => {
            const positive = item.amount >= 0;
            return (
              <View key={item.id} style={[styles.txRow, index > 0 && styles.divider]}>
                <View style={[styles.txIcon, { backgroundColor: positive ? colors.successSoft : colors.dangerSoft }]}>
                  <Ionicons
                    name={positive ? 'arrow-up' : 'arrow-down'}
                    size={16}
                    color={positive ? colors.success : colors.danger}
                  />
                </View>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" numberOfLines={1}>
                    {item.title}
                  </AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>
                    {formatLocalDateTime(item.timestamp)}
                  </AppText>
                </View>
                <AppText
                  variant="bodyStrong"
                  tone={positive ? 'success' : 'danger'}
                  style={styles.tabular}
                >
                  {item.amount > 0 ? `+${item.amount}` : item.amount}
                </AppText>
              </View>
            );
          })
        )}
      </Card>

      <Card padded={false} style={styles.mt16}>
        <ListRow
          icon="business"
          tone="info"
          title="Partner with Chalega"
          subtitle="Businesses can sponsor community rewards"
          onPress={() => router.push('/partner')}
        />
      </Card>
    </Screen>
  );
}

function EarnTile({
  icon,
  tone,
  title,
  text,
  onPress,
  disabled = false,
}: {
  icon: IconName;
  tone: Tone;
  title: string;
  text: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${text}`}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.earn, pressed && styles.pressed, disabled && styles.earnDisabled]}
    >
      <IconBadge name={icon} tone={tone} size="sm" />
      <AppText variant="bodyStrong" style={styles.mt8}>
        {title}
      </AppText>
      <AppText variant="caption" tone="muted" numberOfLines={2}>
        {text}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  semibold: { fontWeight: '600' },
  tabular: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.8 },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  hero: { padding: space.xl, borderRadius: radius.xl },
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  heroLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 2,
    marginTop: space.lg,
    minHeight: 32,
  },
  earnGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  earn: {
    width: '47%',
    flexGrow: 1,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  earnDisabled: { opacity: 0.6 },
  list: { gap: space.md },
  rewardArt: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.pointsSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rewardEmoji: { fontSize: 28, lineHeight: 34 },
  costRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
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
