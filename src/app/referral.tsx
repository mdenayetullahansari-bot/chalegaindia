import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Share, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import Ionicons from '@expo/vector-icons/Ionicons';

import {
  getMyReferralCode,
  getMyReferralSummary,
  type ReferralSummary,
} from '@/services/referralService';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  Stat,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

// --- Referral logic below is unchanged apart from a load-error flag. ---
export default function ReferralScreen() {
  const router = useRouter();

  const [referralCode, setReferralCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [summary, setSummary] = useState<ReferralSummary>({
    totalReferrals: 0,
    pendingReferrals: 0,
    qualifiedReferrals: 0,
    rewardedReferrals: 0,
    coinsEarned: 0,
  });

  const loadReferralCode = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(false);

      const [code, referralSummary] = await Promise.all([
        getMyReferralCode(),
        getMyReferralSummary(),
      ]);

      setReferralCode(code);
      setSummary(referralSummary);
    } catch (error) {
      console.log('Could not load referral code:', error);
      setLoadError(true);

      Alert.alert(
        'Referral unavailable',
        'We could not load your referral code right now. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReferralCode();
  }, [loadReferralCode]);

  const shareReferral = async () => {
    if (!referralCode) {
      return;
    }

    try {
      const referralLink =
        'https://chalegaindia.vercel.app/auth?ref=' +
        encodeURIComponent(referralCode);

      await Share.share({
        message:
          'Join me on Chalega Kolkata - walk, compete and connect.\n\n' +
          'Join using my referral link:\n' +
          referralLink +
          '\n\nReferral code: ' +
          referralCode +
          '\n\nChalega Kolkata',
      });
    } catch (error) {
      console.log('Referral sharing failed:', error);
    }
  };

  /* ---------------------------------------------------------------- */
  /* UI — presentation only.                                          */
  /* ---------------------------------------------------------------- */

  return (
    <Screen
      edges={['top', 'bottom']}
      header={<ScreenHeader title="Refer & grow" fallbackHref="/more" />}
    >
      <Card variant="hero" style={styles.hero}>
        <View style={styles.heroIcon}>
          <Ionicons name="people" size={26} color={palette.midnight} />
        </View>
        <AppText variant="title" tone="onDark" style={styles.mt12}>
          Bring your people to Chalega
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt4}>
          Invite friends and family to walk, compete and build healthier habits together.
        </AppText>
      </Card>

      {loading ? (
        <Card style={styles.mt16}>
          <LoadingState label="Loading your referral code…" />
        </Card>
      ) : loadError ? (
        <Card style={styles.mt16}>
          <ErrorState
            title="We couldn’t load your referral code"
            message="Check your connection and try again."
            onRetry={loadReferralCode}
          />
        </Card>
      ) : (
        <>
          <SectionHeader title="Your referral code" />
          <Card style={styles.codeCard}>
            <AppText
              variant="display"
              selectable
              align="center"
              style={styles.code}
              accessibilityLabel={`Your referral code is ${referralCode.split('').join(' ')}`}
            >
              {referralCode || '—'}
            </AppText>
            <AppText variant="caption" tone="muted" align="center">
              Long-press to copy, or share it directly.
            </AppText>
            <Button
              label="Share my code"
              icon="share-social"
              fullWidth
              disabled={!referralCode}
              onPress={shareReferral}
              style={styles.mt16}
            />
          </Card>

          <View style={styles.stats}>
            <Stat label="Invited" icon="person-add" tone="primary" value={String(summary.totalReferrals)} />
            <Stat label="Rewarded" icon="checkmark-circle" tone="success" value={String(summary.rewardedReferrals)} />
            <Stat label="Points earned" icon="star" tone="points" value={String(summary.coinsEarned)} />
          </View>
          {summary.pendingReferrals > 0 ? (
            <AppText variant="caption" tone="muted" style={styles.mt8}>
              {summary.pendingReferrals} {summary.pendingReferrals === 1 ? 'friend has' : 'friends have'} joined
              and {summary.pendingReferrals === 1 ? 'is' : 'are'} working towards their first 1,000 steps.
            </AppText>
          ) : null}
        </>
      )}

      <SectionHeader title="How referrals work" />
      <Card padded={false}>
        <HowStep n={1} title="Share your code" text="Send your code or link to someone you know." />
        <HowStep n={2} title="They join Chalega" text="They sign up using your referral link or code." divider />
        <HowStep n={3} title="They walk 1,000 steps" text="Once they reach their first 1,000 steps, the referral qualifies." divider />
        <HowStep n={4} title="You both earn" text="You each receive 25 Chalega Points." divider />
      </Card>
    </Screen>
  );
}

function HowStep({ n, title, text, divider = false }: { n: number; title: string; text: string; divider?: boolean }) {
  return (
    <View style={[styles.step, divider && styles.divider]}>
      <View style={styles.stepNum}>
        <AppText variant="caption" tone="primary" style={styles.bold}>
          {n}
        </AppText>
      </View>
      <View style={styles.flex}>
        <AppText variant="bodyStrong">{title}</AppText>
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
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  hero: { padding: space.xl, borderRadius: radius.xl },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    backgroundColor: palette.limeBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeCard: { borderStyle: 'dashed', borderWidth: 2, borderColor: colors.primary },
  code: { letterSpacing: 4, fontVariant: ['tabular-nums'], marginBottom: space.xs },
  stats: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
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
});
