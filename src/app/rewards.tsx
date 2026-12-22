import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { supabase } from '../lib/supabase';
import { getStrings, useT } from '@/lib/i18n';
import { AdDailyLimitError, createRewardedAd } from '@/lib/rewardedAds';
import { withTimeout } from '@/lib/withTimeout';
import { getLevel } from '@/lib/levels';
import { redeemPartnerReward } from '@/services/partnerRewardsService';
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

type Reward = {
  id: string;
  emoji: string;
  category: string;
  title: string;
  description: string;
  cost: number;
  /** 'partner_discount' rewards come from local shops and give a code. */
  rewardType: string;
  partnerName: string;
  partnerArea: string;
};

const DEFAULT_REWARDS: Reward[] = [];

/** Text for alerts shown from handlers, read when they show. */
const rw = () => getStrings().rewards;


export default function RewardsScreen() {
  const router = useRouter();
  const t = useT();
  const w = t.rewards;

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
      ] = await withTimeout(
        Promise.all([
          supabase
            .from('profiles')
            .select('points')
            .single(),
          supabase.rpc('get_my_points_transactions'),
          supabase.rpc('get_my_reward_redemptions'),
          supabase
            .from('chalega_reward_catalog')
            .select('id, emoji, category, title, description, cost, reward_type, partner_name, partner_area')
            .eq('active', true)
            .order('sort_order', { ascending: true }),
        ]),
        undefined,
        'Your wallet',
      );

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
            reward_type: string | null;
            partner_name: string | null;
            partner_area: string | null;
          }) => ({
            id: reward.id,
            emoji: reward.emoji,
            category: reward.category,
            title: reward.title,
            description: reward.description,
            cost: Number(reward.cost) || 0,
            rewardType: reward.reward_type ?? '',
            partnerName: reward.partner_name ?? '',
            partnerArea: reward.partner_area ?? '',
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
        Alert.alert(rw().adWebTitle, rw().adWebBody);
      }
      return;
    }

    if (adStatus === 'sign-in') {
      Alert.alert(
        rw().signInTitle,
        rw().signInBody,
        [
          { text: rw().notNow, style: 'cancel' },
          { text: rw().signIn, onPress: () => router.push('/auth') },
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

      Alert.alert(rw().adAddedTitle, rw().adAddedBody);
    } catch (error) {
      console.warn('[REWARDED AD] Error:', error);

      if (error instanceof AdDailyLimitError) {
        setAdStatus('error');
        Alert.alert(rw().dailyLimit, error.message);
      } else if (error instanceof Error && /sign in/i.test(error.message)) {
        signInRequired = true;
        setAdStatus('sign-in');
        Alert.alert(
          rw().signInTitle,
          rw().signInBody,
          [
            { text: rw().notNow, style: 'cancel' },
            { text: rw().signIn, onPress: () => router.push('/auth') },
          ]
        );
      } else {
        setAdStatus('error');
        Alert.alert(rw().verifyTitle, rw().verifyBody);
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

  const levelInfo = useMemo(() => getLevel(points), [points]);
  const level = levelInfo.level;
  const levelName = levelInfo.name;
  const progress = levelInfo.progress * 100;
  const nextLevelPoints = levelInfo.pointsToNext;

  const recentHistory = history.slice(0, 6);

  const claimReward = async (reward: Reward) => {
    if (claimed.includes(reward.id)) {
      Alert.alert(rw().alreadyTitle, rw().alreadyBody);
      return;
    }

    if (points < reward.cost) {
      Alert.alert(
        rw().keepWalkingTitle,
        rw().keepWalkingBody((reward.cost - points).toLocaleString('en-IN'))
      );
      return;
    }

    const redeem = async () => {
      if (reward.rewardType === 'partner_discount') {
        try {
          await redeemPartnerReward(reward.id);
          await loadWallet();
          router.push('/reward-codes');
        } catch (error) {
          console.log('Partner reward redemption failed:', error);
          if (Platform.OS === 'web') window.alert(rw().redeemFailed);
          else Alert.alert(rw().failedTitle, rw().redeemFailed);
        }
        return;
      }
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
          window.alert(rw().redeemedWeb(reward.title));
        } else {
          Alert.alert(
            rw().redeemedTitle,
            rw().redeemedBody(reward.title),
            [
              {
                text: rw().keepGoing,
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
          window.alert(rw().redeemFailed);
        } else {
          Alert.alert(rw().failedTitle, rw().redeemFailed);
        }
      }
    };

    const message = rw().confirmBody(
      reward.cost.toLocaleString('en-IN'),
      reward.title
    );

    if (Platform.OS === 'web') {
      const confirmed = window.confirm(
        `${rw().confirmTitle}\n\n${message}`
      );

      if (confirmed) {
        await redeem();
      }

      return;
    }

    Alert.alert(
      rw().confirmTitle,
      message,
      [
        {
          text: rw().cancel,
          style: 'cancel',
        },
        {
          text: rw().redeemButton,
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

  const header = <ScreenHeader title={w.title} fallbackHref="/more" />;
  const pa = t.pointsActivity;
  const txTitle = (item: PointsTransaction) =>
    item.type === 'health_checkin'
      ? pa.healthCheckin
      : item.type === 'reward_redemption'
        ? pa.rewardRedeemed
        : item.type === 'competition_reward'
          ? pa.competitionReward
          : item.title;
  const when = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return pa.when(d.getDate(), t.dates.monthsShort[d.getMonth()], d.getFullYear(), t.dates.time(d.getHours(), d.getMinutes()));
  };
  const shownLevelName = t.walk.levelNames[level - 1] ?? levelName;
  const fmt = (n: number) => n.toLocaleString('en-IN');
  const adsAvailable = Platform.OS !== 'web' && !!rewardedAd;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState
            title={w.loadError}
            message={w.loadErrorBody}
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
          {w.wallet}
        </AppText>
        <View style={styles.balanceRow}>
          <Ionicons name="star" size={26} color={palette.orangeBright} />
          <AppText variant="metric" tone="onDark" style={styles.tabular}>
            {fmt(points)}
          </AppText>
          <AppText tone="onDarkMuted" style={styles.semibold}>
            {w.points}
          </AppText>
        </View>

        <View style={[styles.rowBetween, styles.mt16]}>
          <AppText variant="caption" tone="onDark" style={styles.bold}>
            {w.level(level, shownLevelName)}
          </AppText>
          <AppText variant="caption" tone="onDarkMuted">
            {levelInfo.isMax ? w.topLevel : w.toLevel(fmt(nextLevelPoints), level + 1)}
          </AppText>
        </View>
        <View style={styles.mt8}>
          <ProgressBar
            value={progress / 100}
            color={palette.orangeBright}
            track={palette.midnight3}
            accessibilityLabel={w.levelProgress}
          />
        </View>

        <Pressable
          onPress={showAllHistory}
          accessibilityRole="link"
          style={({ pressed }) => [styles.heroLink, pressed && styles.pressed]}
        >
          <AppText variant="caption" tone="onDarkAccent" style={styles.bold}>
            {w.activity}
          </AppText>
          <Ionicons name="chevron-forward" size={14} color={palette.tealBright} />
        </Pressable>
      </Card>

      {/* Earn */}
      <SectionHeader title={w.earnMore} />
      <View style={styles.earnGrid}>
        <EarnTile icon="walk" tone="primary" title={w.walk} text={w.walkText} onPress={() => router.push('/walking')} />
        <EarnTile icon="flag" tone="primary" title={w.missions} text={w.missionsText} onPress={() => router.push('/missions')} />
        <EarnTile icon="heart" tone="danger" title={w.checkin} text={w.checkinText} onPress={() => router.push('/daily-health-checkin')} />
        <EarnTile
          icon="play-circle"
          tone="points"
          title={adBusy ? w.verifying : w.watchAd}
          text={
            !adsAvailable
              ? w.adMobileOnly
              : adBusy
                ? w.adChecking
                : adStatus === 'ready'
                  ? w.adReady
                  : adStatus === 'sign-in'
                    ? w.adSignIn
                    : adStatus === 'error'
                      ? w.adError
                      : w.adLoading
          }
          // Same rule as main: tappable when ready, after an error (retries)
          // or when sign-in is needed (prompts); not while loading.
          disabled={!adsAvailable || adBusy || adStatus === 'loading'}
          onPress={watchAdForCoins}
        />
      </View>

      {/* Catalogue */}
      <SectionHeader title={w.redeemTitle} />
      {rewards.length === 0 ? (
        <Card>
          <EmptyState
            icon="gift-outline"
            title={w.noRewardsTitle}
            message={w.noRewardsBody}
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
                    {reward.partnerName ? (
                      <AppText variant="caption" tone="primary">
                        {w.atPartner(reward.partnerArea ? `${reward.partnerName}, ${reward.partnerArea}` : reward.partnerName)}
                      </AppText>
                    ) : null}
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
                    <StatusPill label={w.redeemed} tone="success" icon="checkmark" />
                  ) : affordable ? (
                    <StatusPill label={w.readyToRedeem} tone="points" />
                  ) : (
                    <AppText variant="caption" tone="muted">
                      {w.moreNeeded(fmt(reward.cost - points))}
                    </AppText>
                  )}
                </View>

                {!alreadyClaimed && !affordable ? (
                  <View style={styles.mt8}>
                    <ProgressBar value={rewardProgress} color={colors.points} height={6} />
                  </View>
                ) : null}

                {alreadyClaimed && reward.rewardType === 'partner_discount' ? (
                  <Button
                    label={w.showCode}
                    icon="qr-code-outline"
                    variant="secondary"
                    fullWidth
                    onPress={() => router.push('/reward-codes')}
                    style={styles.mt12}
                  />
                ) : null}

                {!alreadyClaimed ? (
                  <Button
                    label={affordable ? w.redeem : w.locked}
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

      <Button
        label={w.myCodes}
        icon="ticket-outline"
        variant="secondary"
        fullWidth
        onPress={() => router.push('/reward-codes')}
        style={styles.mt12}
      />

      {/* Recent activity */}
      <SectionHeader title={w.recent} actionLabel={w.viewAll} onAction={showAllHistory} />
      <Card padded={false}>
        {recentHistory.length === 0 ? (
          <EmptyState
            icon="sparkles-outline"
            title={w.emptyTitle}
            message={w.emptyBody}
            actionLabel={w.seeMissions}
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
                    {txTitle(item)}
                  </AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>
                    {when(item.timestamp)}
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
          title={w.partnerTitle}
          subtitle={w.partnerSub}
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
