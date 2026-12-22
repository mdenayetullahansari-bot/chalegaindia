/**
 * Monthly Community Day: the next date, the meet time at every maidan, how
 * the whole city is doing on the day, and the double-points bonus to claim
 * after walking 5,000 steps.
 */
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { notify } from '@/components/admin/adminDialogs';
import { getStrings, useT } from '@/lib/i18n';
import {
  COMMUNITY_DAY_STEPS,
  claimCommunityDayBonus,
  daysUntil,
  listCommunityDays,
  shortDate,
  type CommunityDay,
} from '@/services/communityDayService';
import { AppText, Button, Card, EmptyState, ErrorState, ListRow, LoadingState, ProgressBar, Screen, ScreenHeader, StatusPill, space } from '@/ui';

const cd = () => getStrings().communityDay;

function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : '';
  if (msg.includes('5,000')) return cd().needSteps;
  if (msg.includes('Already')) return cd().alreadyClaimed;
  if (msg.includes('two days')) return cd().claimWindow;
  return cd().claimFailed;
}

export default function CommunityDayScreen() {
  const w = useT().communityDay;
  const router = useRouter();
  const [days, setDays] = useState<CommunityDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [claiming, setClaiming] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setDays(await listCommunityDays());
    } catch (e) {
      console.warn('[COMMUNITY_DAY] Load failed:', e);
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

  const claim = async (day: CommunityDay) => {
    try {
      setClaiming(true);
      const bonus = await claimCommunityDayBonus(day.day);
      await load();
      notify(cd().claimed(bonus.total, bonus.doubled, bonus.maidan > 0), cd().title);
    } catch (e) {
      notify(errorText(e), cd().title);
    } finally {
      setClaiming(false);
    }
  };

  const fmt = (n: number) => n.toLocaleString('en-IN');
  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/para" />;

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

  // The day in play: one you can still claim, else the next one.
  const current = days.find((d) => d.canClaim) ?? days.find((d) => daysUntil(d.day) > 0);
  const later = days.filter((d) => d !== current && daysUntil(d.day) > 0);

  if (!current) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState icon="calendar-outline" title={w.noneTitle} message={w.noneBody} />
        </Card>
      </Screen>
    );
  }

  const until = daysUntil(current.day);
  const started = until <= 0;
  const progress = Math.min(current.mySteps / COMMUNITY_DAY_STEPS, 1);

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card variant="hero" style={styles.gap}>
        <AppText variant="overline" tone="onDarkMuted">
          {current.isToday ? w.today : started ? w.justGone : w.inDays(until)}
        </AppText>
        <AppText variant="title" tone="onDark">
          {current.title}
        </AppText>
        <AppText tone="onDarkMuted">{`${shortDate(current.day)} · ${current.meetTime}`}</AppText>
        {current.meetNote ? <AppText tone="onDarkMuted">{current.meetNote}</AppText> : null}
      </Card>

      <Card style={[styles.gap, styles.mt]}>
        <AppText variant="bodyStrong">{w.howTitle}</AppText>
        <ListRow icon="walk" tone="success" title={w.ruleWalk} subtitle={w.ruleWalkSub} />
        <ListRow divider icon="sparkles" tone="points" title={w.ruleDouble} subtitle={w.ruleDoubleSub} />
        <ListRow divider icon="navigate" tone="primary" title={w.ruleMaidan} subtitle={w.ruleMaidanSub} onPress={() => router.push('/record-walk')} />
      </Card>

      {started ? (
        <Card style={[styles.gap, styles.mt]}>
          <View style={styles.between}>
            <AppText variant="bodyStrong">{w.yourSteps}</AppText>
            <AppText variant="bodyStrong">{`${fmt(current.mySteps)} / ${fmt(COMMUNITY_DAY_STEPS)}`}</AppText>
          </View>
          <ProgressBar value={progress} />
          {current.claimedPoints !== null ? (
            <StatusPill label={w.claimedPill(current.claimedPoints)} tone="success" icon="checkmark-circle" />
          ) : current.canClaim ? (
            <Button
              label={w.claim}
              icon="gift"
              loading={claiming}
              disabled={current.mySteps < COMMUNITY_DAY_STEPS}
              onPress={() => claim(current)}
            />
          ) : null}
          {current.claimedPoints === null && current.mySteps < COMMUNITY_DAY_STEPS ? (
            <AppText variant="caption" tone="muted">
              {w.keepWalking(fmt(COMMUNITY_DAY_STEPS - current.mySteps))}
            </AppText>
          ) : null}
        </Card>
      ) : null}

      {started ? (
        <Card style={[styles.gap, styles.mt]}>
          <AppText variant="overline" tone="muted">
            {w.cityTitle}
          </AppText>
          <AppText variant="subheading">{w.cityLine(current.cityWalkers, fmt(current.citySteps))}</AppText>
        </Card>
      ) : null}

      {current.maidans.length > 0 ? (
        <>
          <AppText variant="heading" accessibilityRole="header" style={styles.section}>
            {w.meetTitle}
          </AppText>
          <Card padded={false}>
            {current.maidans.map((m, i) => (
              <ListRow key={m} divider={i > 0} icon="location" tone="success" title={m} subtitle={w.meetAt(current.meetTime)} />
            ))}
          </Card>
        </>
      ) : null}

      {later.length > 0 ? (
        <>
          <AppText variant="heading" accessibilityRole="header" style={styles.section}>
            {w.nextTitle}
          </AppText>
          <Card padded={false}>
            {later.map((d, i) => (
              <ListRow key={d.day} divider={i > 0} icon="calendar" tone="info" title={d.title} subtitle={`${shortDate(d.day)} · ${d.meetTime}`} />
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  mt: { marginTop: space.lg },
  section: { marginTop: space.xxl, marginBottom: space.md },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
});
