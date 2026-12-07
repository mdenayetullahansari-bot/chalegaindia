import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Share, StyleSheet, View } from 'react-native';
import * as Linking from 'expo-linking';
import Ionicons from '@expo/vector-icons/Ionicons';
import { inviteLink } from '@/lib/invite';
import { getStrings, useT } from '@/lib/i18n';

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
  const t = useT();
  const w = t.referral;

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

      const r = getStrings().referral;
      Alert.alert(r.loadAlertTitle, r.loadAlertBody);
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
      const referralLink = inviteLink({ ref: referralCode });

      await Share.share({
        message: w.shareMessage(referralLink, referralCode),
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
      header={<ScreenHeader title={w.title} fallbackHref="/more" />}
    >
      <Card variant="hero" style={styles.hero}>
        <View style={styles.heroIcon}>
          <Ionicons name="people" size={26} color={palette.midnight} />
        </View>
        <AppText variant="title" tone="onDark" style={styles.mt12}>
          {w.heroTitle}
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt4}>
          {w.heroBody}
        </AppText>
      </Card>

      {loading ? (
        <Card style={styles.mt16}>
          <LoadingState label={w.loading} />
        </Card>
      ) : loadError ? (
        <Card style={styles.mt16}>
          <ErrorState
            title={w.errorTitle}
            message={w.errorBody}
            onRetry={loadReferralCode}
          />
        </Card>
      ) : (
        <>
          <SectionHeader title={w.codeSection} />
          <Card style={styles.codeCard}>
            <AppText
              variant="display"
              selectable
              align="center"
              style={styles.code}
              accessibilityLabel={w.codeLabel(referralCode.split('').join(' '))}
            >
              {referralCode || '—'}
            </AppText>
            <AppText variant="caption" tone="muted" align="center">
              {w.copyHint}
            </AppText>
            <Button
              label={w.share}
              icon="share-social"
              fullWidth
              disabled={!referralCode}
              onPress={shareReferral}
              style={styles.mt16}
            />
          </Card>

          <View style={styles.stats}>
            <Stat label={w.invited} icon="person-add" tone="primary" value={String(summary.totalReferrals)} />
            <Stat label={w.rewarded} icon="checkmark-circle" tone="success" value={String(summary.rewardedReferrals)} />
            <Stat label={w.pointsEarned} icon="star" tone="points" value={String(summary.coinsEarned)} />
          </View>
          {summary.pendingReferrals > 0 ? (
            <AppText variant="caption" tone="muted" style={styles.mt8}>
              {w.pending(summary.pendingReferrals)}
            </AppText>
          ) : null}
        </>
      )}

      <SectionHeader title={w.howSection} />
      <Card padded={false}>
        <HowStep n={1} title={w.step1Title} text={w.step1} />
        <HowStep n={2} title={w.step2Title} text={w.step2} divider />
        <HowStep n={3} title={w.step3Title} text={w.step3} divider />
        <HowStep n={4} title={w.step4Title} text={w.step4} divider />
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
