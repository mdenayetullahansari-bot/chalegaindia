/**
 * My reward codes: offers from local partners that the walker has redeemed.
 *
 * The walker shows the code at the shop, then taps "Mark as used" in front of
 * the shopkeeper, so each code works once.
 */
import React, { useCallback, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { getStrings, useT } from '@/lib/i18n';
import { listMyPartnerCodes, markPartnerCodeUsed, type PartnerCode } from '@/services/partnerRewardsService';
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
  colors,
  radius,
  space,
} from '@/ui';

const rc = () => getStrings().rewardCodes;

function confirm(message: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(message));
  return new Promise((resolve) =>
    Alert.alert(rc().confirmTitle, message, [
      { text: rc().cancel, style: 'cancel', onPress: () => resolve(false) },
      { text: rc().markUsed, onPress: () => resolve(true) },
    ]),
  );
}

function tell(message: string) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert(rc().title, message);
}

export default function RewardCodesScreen() {
  const router = useRouter();
  const t = useT();
  const w = t.rewardCodes;
  const [codes, setCodes] = useState<PartnerCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [working, setWorking] = useState('');

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setCodes(await listMyPartnerCodes());
    } catch (e) {
      console.warn('[REWARD CODES] Load failed:', e);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const day = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getDate()} ${t.dates.monthsShort[d.getMonth()]} ${d.getFullYear()}`;
  };

  const use = async (c: PartnerCode) => {
    if (!(await confirm(w.confirmBody(c.partnerName)))) return;
    try {
      setWorking(c.code);
      await markPartnerCodeUsed(c.code);
      await load();
    } catch (e) {
      console.warn('[REWARD CODES] Mark used failed:', e);
      tell(w.markFailed);
    } finally {
      setWorking('');
    }
  };

  const header = <ScreenHeader title={w.title} fallbackHref="/rewards" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (failed) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={w.errorTitle} message={w.errorBody} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const now = Date.now();

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <AppText tone="muted" style={styles.intro}>
        {w.intro}
      </AppText>
      {codes.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon="gift-outline"
            title={w.emptyTitle}
            message={w.emptyBody}
            actionLabel={w.emptyAction}
            onAction={() => router.push('/rewards')}
          />
        </Card>
      ) : (
        <View style={styles.list}>
          {codes.map((c) => {
            const expired = !c.usedAt && new Date(c.expiresAt).getTime() < now;
            return (
              <Card key={c.code} style={styles.card}>
                <View style={styles.head}>
                  <AppText style={styles.emoji}>{c.emoji}</AppText>
                  <View style={styles.flex}>
                    <AppText variant="subheading">{c.title}</AppText>
                    <AppText variant="caption" tone="muted">
                      {c.partnerArea ? `${c.partnerName}, ${c.partnerArea}` : c.partnerName}
                    </AppText>
                  </View>
                  {c.usedAt ? (
                    <StatusPill label={w.used} tone="success" icon="checkmark" />
                  ) : expired ? (
                    <StatusPill label={w.expired} tone="neutral" />
                  ) : null}
                </View>
                <View style={[styles.codeBox, (c.usedAt || expired) && styles.codeDone]}>
                  <AppText variant="metric" style={styles.code} selectable accessibilityLabel={w.codeLabel(c.code.split('').join(' '))}>
                    {c.code}
                  </AppText>
                </View>
                <AppText variant="caption" tone="muted">
                  {c.usedAt ? w.usedOn(day(c.usedAt)) : w.validUntil(day(c.expiresAt))}
                </AppText>
                {c.terms ? (
                  <AppText variant="caption" tone="subtle">
                    {c.terms}
                  </AppText>
                ) : null}
                {!c.usedAt && !expired ? (
                  <Button
                    label={w.markUsed}
                    icon="checkmark-done"
                    variant="secondary"
                    fullWidth
                    loading={working === c.code}
                    disabled={!!working}
                    onPress={() => use(c)}
                  />
                ) : null}
              </Card>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  intro: { marginBottom: space.md },
  list: { gap: space.md },
  card: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  emoji: { fontSize: 28 },
  codeBox: {
    alignItems: 'center',
    paddingVertical: space.md,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  codeDone: { borderColor: colors.border, backgroundColor: colors.surfaceMuted, opacity: 0.6 },
  code: { letterSpacing: 2, fontVariant: ['tabular-nums'] },
});
