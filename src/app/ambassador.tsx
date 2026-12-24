/**
 * Ward Ambassador. A walker sees what the role is, how it pays and applies.
 * An ambassador sees their ward's walking (active walkers against the bonus
 * marks, top walkers by days walked) and their earnings, with TDS.
 */
import React, { useCallback, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { WardWalkEditor } from '@/components/ambassador/WardWalk';
import { AmbassadorBodolReview } from '@/components/ambassador/BodolReview';
import { confirmAction, notify } from '@/components/admin/adminDialogs';
import { getStrings, useT } from '@/lib/i18n';
import {
  applyToBeAmbassador,
  getMyAmbassador,
  rupees,
  withdrawMyApplication,
  type AmbassadorView,
  type WalkerView,
} from '@/services/ambassadorService';
import { cleanPhone } from '@/services/bodolService';
import { AppText, Button, Card, ErrorState, ListRow, LoadingState, ProgressBar, Screen, ScreenHeader, StatusPill, TextField, colors, space } from '@/ui';

const am = () => getStrings().ambassador;

function messageOf(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'object' && e && 'message' in e) return String((e as { message: unknown }).message);
  return '';
}

function monthLabel(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function WalkerScreen({ v, reload }: { v: WalkerView; reload: () => void }) {
  const w = useT().ambassador;
  const router = useRouter();
  const [why, setWhy] = useState('');
  const [community, setCommunity] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const r = v.rates;
  const pending = v.application?.status === 'pending';

  const apply = async () => {
    const cleaned = cleanPhone(phone);
    if (why.trim().length < 20) return notify(am().whyError, am().title);
    if (!cleaned) return notify(am().phoneError, am().title);
    try {
      setBusy(true);
      await applyToBeAmbassador(why.trim(), community.trim(), cleaned);
      notify(am().applied, am().title);
      reload();
    } catch (e) {
      const msg = messageOf(e);
      notify(msg.includes('name and ward') ? am().needProfile : msg.includes('already') ? am().alreadyApplied : am().applyFailed, am().title);
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    if (!(await confirmAction(am().withdrawConfirm, am().withdraw))) return;
    try {
      await withdrawMyApplication();
      reload();
    } catch {
      notify(am().applyFailed, am().title);
    }
  };

  return (
    <>
      <Card variant="hero" style={styles.gap}>
        <AppText variant="subheading" tone="onDark">
          {w.heroTitle}
        </AppText>
        <AppText tone="onDarkMuted">{w.heroBody}</AppText>
      </Card>

      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {w.doTitle}
      </AppText>
      <Card padded={false}>
        <ListRow icon="walk" tone="success" title={w.do1} subtitle={w.do1Sub} />
        <ListRow divider icon="storefront" tone="points" title={w.do2} subtitle={w.do2Sub} />
        <ListRow divider icon="briefcase" tone="primary" title={w.do3} subtitle={w.do3Sub} />
        <ListRow divider icon="heart" tone="streak" title={w.do4} subtitle={w.do4Sub} />
      </Card>

      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {w.earnTitle}
      </AppText>
      <Card style={styles.gap}>
        <AppText>{w.earnPartner(r.partnerPct)}</AppText>
        <AppText>{w.earnSponsor(r.sponsorPct)}</AppText>
        <AppText>{w.earnChallenge(r.challengePct, r.eventPct)}</AppText>
        <AppText>{w.earnOrder(r.orderPct)}</AppText>
        <AppText>{w.earnBonus(rupees(r.tier1Bonus), r.tier1Walkers, rupees(r.tier2Bonus), r.tier2Walkers, r.activeDays)}</AppText>
        <AppText variant="caption" tone="muted">
          {w.bonusShared}
        </AppText>
        <AppText variant="caption" tone="muted">
          {w.earnNever}
        </AppText>
      </Card>

      {pending ? (
        <Card style={[styles.gap, styles.mt]}>
          <StatusPill label={w.pendingPill} tone="points" icon="time" />
          <AppText>{w.pendingBody}</AppText>
          <Button label={w.withdraw} variant="ghost" size="sm" onPress={withdraw} />
        </Card>
      ) : !v.hasName || v.ward === null ? (
        <Card style={[styles.gap, styles.mt]}>
          <AppText variant="bodyStrong">{w.needProfileTitle}</AppText>
          <AppText tone="muted">{w.needProfile}</AppText>
          <Button label={w.finishProfile} icon="person-circle" onPress={() => router.push('/finish-profile')} />
        </Card>
      ) : v.wardTaken ? (
        <Card variant="muted" style={styles.mt}>
          <AppText>{w.wardTaken(v.ward, r.maxPerWard)}</AppText>
        </Card>
      ) : (
        <Card style={[styles.gap, styles.mt]}>
          <AppText variant="bodyStrong">{w.applyTitle(v.ward)}</AppText>
          {v.application?.status === 'rejected' ? (
            <AppText variant="caption" tone="muted">
              {w.rejectedNote}
            </AppText>
          ) : null}
          <AppText variant="caption" tone={v.daysWalked30 >= 20 ? 'success' : 'muted'}>
            {w.daysWalked(v.daysWalked30)}
          </AppText>
          <TextField label={w.whyLabel} value={why} onChangeText={setWhy} maxLength={600} multiline placeholder={w.whyPlaceholder} />
          <TextField label={w.communityLabel} value={community} onChangeText={setCommunity} maxLength={300} placeholder={w.communityPlaceholder} />
          <TextField label={w.phoneLabel} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={14} prefix="+91" />
          <Button label={w.apply} icon="send" loading={busy} onPress={apply} />
          <AppText variant="caption" tone="muted">
            {w.applyNote}
          </AppText>
        </Card>
      )}
    </>
  );
}

function AmbassadorScreen({ v }: { v: AmbassadorView }) {
  const w = useT().ambassador;
  const r = v.rates;
  const nextMark = v.activeWalkers >= r.tier2Walkers ? null : v.activeWalkers >= r.tier1Walkers ? r.tier2Walkers : r.tier1Walkers;
  const bonusNow = v.activeWalkers >= r.tier2Walkers ? r.tier2Bonus : v.activeWalkers >= r.tier1Walkers ? r.tier1Bonus : 0;
  const kindLabel = (k: string) => w.kinds[k] ?? k;

  return (
    <>
      <Card variant="hero" style={styles.gap}>
        <AppText variant="overline" tone="onDarkMuted">
          {w.yourWard}
        </AppText>
        <AppText variant="title" tone="onDark">
          {w.wardTitle(v.ward)}
        </AppText>
        {v.status === 'paused' ? <StatusPill label={w.paused} tone="points" /> : null}
        <AppText tone="onDarkMuted">{w.activeLine(v.activeWalkers, r.activeDays)}</AppText>
        <ProgressBar value={nextMark ? v.activeWalkers / nextMark : 1} />
        <AppText tone="onDark">
          {nextMark ? w.toNext(nextMark - v.activeWalkers, rupees(nextMark === r.tier1Walkers ? r.tier1Bonus : r.tier2Bonus)) : w.topTier(rupees(bonusNow))}
        </AppText>
      </Card>

      <View style={[styles.tiles, styles.mt]}>
        <Card style={styles.tile}>
          <AppText variant="metric">{v.walkersToday}</AppText>
          <AppText variant="caption" tone="muted">
            {w.today}
          </AppText>
        </Card>
        <Card style={styles.tile}>
          <AppText variant="metric">{v.walkersThisMonth}</AppText>
          <AppText variant="caption" tone="muted">
            {w.thisMonth}
          </AppText>
        </Card>
        <Card style={styles.tile}>
          <AppText variant="metric">{v.newThisMonth}</AppText>
          <AppText variant="caption" tone="muted">
            {w.newMembers}
          </AppText>
        </Card>
      </View>

      {v.coAmbassadors.length > 0 ? (
        <AppText variant="caption" tone="muted" style={styles.mt}>
          {w.coLine(v.coAmbassadors.join(', '))}
        </AppText>
      ) : null}

      {v.code ? (
        <Card style={[styles.gap, styles.mt]}>
          <AppText variant="overline" tone="points">
            {w.codeTitle}
          </AppText>
          <AppText variant="title" selectable style={styles.code}>
            {v.code}
          </AppText>
          <AppText variant="caption" tone="muted">
            {w.codeBody}
          </AppText>
          <Button
            label={w.shareCode}
            icon="share-social"
            variant="secondary"
            onPress={() => void Share.share({ message: w.shareMessage(v.code) }).catch(() => undefined)}
          />
        </Card>
      ) : null}

      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {w.broughtTitle}
      </AppText>
      <View style={styles.tiles}>
        <Card style={styles.tile}>
          <AppText variant="metric">{v.brought.joined}</AppText>
          <AppText variant="caption" tone="muted" align="center">
            {w.broughtJoined}
          </AppText>
        </Card>
        <Card style={styles.tile}>
          <AppText variant="metric">{v.brought.walkedMonth}</AppText>
          <AppText variant="caption" tone="muted" align="center">
            {w.broughtWalked}
          </AppText>
        </Card>
        <Card style={styles.tile}>
          <AppText variant="metric">{v.brought.active}</AppText>
          <AppText variant="caption" tone="muted" align="center">
            {w.broughtActive(r.activeDays)}
          </AppText>
        </Card>
      </View>
      <AppText variant="caption" tone="muted" style={styles.mtSm}>
        {w.broughtNote}
      </AppText>

      <WardWalkEditor />
      <AmbassadorBodolReview />

      {v.topWalkers.length > 0 ? (
        <>
          <AppText variant="heading" accessibilityRole="header" style={styles.section}>
            {w.topTitle}
          </AppText>
          <Card padded={false}>
            {v.topWalkers.map((t, i) => (
              <ListRow key={`${t.name}-${i}`} divider={i > 0} icon="ribbon" tone="streak" title={t.name} subtitle={w.days(t.days)} />
            ))}
          </Card>
        </>
      ) : null}

      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {w.earningsTitle}
      </AppText>
      <View style={styles.tiles}>
        <Card style={styles.tile}>
          <AppText variant="metric">{rupees(v.pendingTotal)}</AppText>
          <AppText variant="caption" tone="muted">
            {w.pendingPay}
          </AppText>
        </Card>
        <Card style={styles.tile}>
          <AppText variant="metric">{rupees(v.paidFy)}</AppText>
          <AppText variant="caption" tone="muted">
            {w.paidFy}
          </AppText>
        </Card>
      </View>
      {v.earnings.length === 0 ? (
        <Card variant="muted" style={styles.mt}>
          <AppText variant="caption" tone="muted">
            {w.noEarnings}
          </AppText>
        </Card>
      ) : (
        <Card padded={false} style={styles.mt}>
          {v.earnings.map((e, i) => (
            <View key={`${e.month}-${i}`} style={[styles.row, i > 0 && styles.divider]}>
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{e.description}</AppText>
                <AppText variant="caption" tone="muted">
                  {[monthLabel(e.month), kindLabel(e.kind), e.ratePct !== null ? w.ofMoney(e.ratePct, rupees(e.moneyIn)) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </AppText>
                {e.status === 'paid' ? (
                  <AppText variant="caption" tone="muted">
                    {e.tds > 0 ? w.paidWithTds(rupees(e.amount - e.tds), rupees(e.tds), e.paymentRef) : w.paidRef(e.paymentRef)}
                  </AppText>
                ) : null}
              </View>
              <View style={styles.right}>
                <AppText variant="bodyStrong">{rupees(e.amount)}</AppText>
                <StatusPill label={e.status === 'paid' ? w.paid : w.pending} tone={e.status === 'paid' ? 'success' : 'points'} />
              </View>
            </View>
          ))}
        </Card>
      )}
      <AppText variant="caption" tone="muted" style={styles.mt}>
        {w.tdsNote}
      </AppText>
    </>
  );
}

export default function AmbassadorPage() {
  const w = useT().ambassador;
  const [view, setView] = useState<WalkerView | AmbassadorView | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setView(await getMyAmbassador());
    } catch (e) {
      console.warn('[AMBASSADOR] Load failed:', e);
      setFailed(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/more" />;

  if (!view && !failed) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      {failed || !view ? (
        <Card>
          <ErrorState title={w.errorTitle} message={w.errorBody} onRetry={load} />
        </Card>
      ) : view.role === 'ambassador' ? (
        <AmbassadorScreen v={view} />
      ) : (
        <WalkerScreen v={view} reload={load} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  mt: { marginTop: space.lg },
  mtSm: { marginTop: space.sm },
  code: { letterSpacing: 2 },
  section: { marginTop: space.xxl, marginBottom: space.md },
  tiles: { flexDirection: 'row', gap: space.sm },
  tile: { flex: 1, alignItems: 'center', gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1, gap: 2 },
  right: { alignItems: 'flex-end', gap: 4 },
});
