/**
 * Admin: Ward Ambassadors. Review applications, manage ambassadors (pause,
 * PAN on file), record money an ambassador brought in (their share comes
 * from the rates), add last month's active-ward bonuses, mark earnings paid
 * (TDS worked out by the server) and edit the rates.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirmAction, notify } from '@/components/admin/adminDialogs';
import { AdminIntro, SoftEmpty } from '@/components/admin/AdminParts';
import { ChipRow } from '@/components/bodol/BodolParts';
import { getStrings, useT } from '@/lib/i18n';
import {
  INCOME_KINDS,
  adminCancelEarning,
  adminComputeBonuses,
  adminDecideApplication,
  adminListAmbassadors,
  adminListApplications,
  adminMarkPaid,
  adminRecordIncome,
  adminSaveRates,
  adminSetAmbassador,
  lastMonthStart,
  rupees,
  type AdminAmbassador,
  type Application,
  type EarningKind,
  type Rates,
} from '@/services/ambassadorService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, StatusPill, TextField, colors, space } from '@/ui';

type Tab = 'applications' | 'ambassadors' | 'rates';
const aa = () => getStrings().adminAmbassadors;

function AmbassadorCard({ a, onChanged, max }: { a: AdminAmbassador; onChanged: () => void; max: number }) {
  const w = useT().adminAmbassadors;
  const [kind, setKind] = useState<Exclude<EarningKind, 'bonus'>>('partner');
  const [money, setMoney] = useState('');
  const [desc, setDesc] = useState('');
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState('');

  const run = async (key: string, task: () => Promise<void>) => {
    try {
      setBusy(key);
      await task();
      onChanged();
    } catch (e) {
      notify(errorMessage(e, aa().failed));
    } finally {
      setBusy('');
    }
  };

  const record = () => {
    const n = Number(money.replace(/[^0-9]/g, ''));
    if (!n) return notify(aa().moneyError);
    if (desc.trim().length < 3) return notify(aa().descError);
    void run('record', async () => {
      const share = await adminRecordIncome(a.userId, kind, n, desc.trim());
      setMoney('');
      setDesc('');
      notify(aa().recorded(rupees(share)));
    });
  };

  const pay = (id: string) => {
    if (!ref.trim()) return notify(aa().refError);
    void run(id, async () => {
      const r = await adminMarkPaid(id, ref.trim());
      notify(aa().paidDone(rupees(r.net), rupees(r.tds)));
    });
  };

  return (
    <Card style={styles.card}>
      <View style={styles.between}>
        <View style={styles.flex}>
          <AppText variant="bodyStrong">{a.name || w.noName}</AppText>
          <AppText variant="caption" tone="muted">
            {w.cardLine(a.ward, a.activeWalkers, a.phone)}
          </AppText>
          <AppText variant="caption" tone="muted">
            {[w.broughtLine(a.brought.joined, a.brought.active), a.code ? w.codeLine(a.code) : null, w.wardCount(a.wardCount, max)]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
        </View>
        <StatusPill label={a.status === 'paused' ? w.paused : w.active} tone={a.status === 'paused' ? 'points' : 'success'} />
      </View>
      <View style={styles.actions}>
        <Button
          label={a.panOnFile ? w.panYes : w.panNo}
          size="sm"
          variant="secondary"
          disabled={!!busy}
          onPress={() => run('pan', () => adminSetAmbassador(a.userId, a.status, !a.panOnFile))}
        />
        <Button
          label={a.status === 'paused' ? w.resume : w.pause}
          size="sm"
          variant="secondary"
          disabled={!!busy}
          onPress={() => run('status', () => adminSetAmbassador(a.userId, a.status === 'paused' ? 'active' : 'paused', null))}
        />
        <Button
          label={w.end}
          size="sm"
          variant="ghost"
          disabled={!!busy}
          onPress={async () => {
            if (await confirmAction(aa().endConfirm(a.name || aa().noName), aa().end)) void run('end', () => adminSetAmbassador(a.userId, 'ended', null));
          }}
        />
      </View>

      <AppText variant="overline" tone="muted" style={styles.mtSm}>
        {w.recordTitle}
      </AppText>
      <ChipRow options={INCOME_KINDS.map((k) => ({ key: k, label: w.kinds[k] ?? k }))} value={kind} onChange={(k) => setKind(k as typeof kind)} />
      <TextField label={w.moneyLabel} value={money} onChangeText={setMoney} keyboardType="number-pad" prefix="₹" />
      <TextField label={w.descLabel} value={desc} onChangeText={setDesc} maxLength={200} placeholder={w.descPlaceholder} />
      <Button label={w.record} size="sm" loading={busy === 'record'} disabled={!!busy} onPress={record} />

      <AppText variant="overline" tone="muted" style={styles.mtSm}>
        {w.pendingTitle(rupees(a.pendingTotal))}
      </AppText>
      {a.pending.length === 0 ? (
        <AppText variant="caption" tone="muted">
          {w.nothingPending}
        </AppText>
      ) : (
        <>
          <TextField label={w.refLabel} value={ref} onChangeText={setRef} maxLength={80} placeholder={w.refPlaceholder} />
          {a.pending.map((e) => (
            <View key={e.id} style={[styles.between, styles.pendingRow]}>
              <View style={styles.flex}>
                <AppText>{e.description}</AppText>
                <AppText variant="caption" tone="muted">
                  {`${w.kinds[e.kind] ?? e.kind} · ${e.month.slice(0, 7)}${e.moneyIn ? ` · ${w.from(rupees(e.moneyIn))}` : ''}`}
                </AppText>
              </View>
              <AppText variant="bodyStrong">{rupees(e.amount)}</AppText>
              <Button label={w.pay} size="sm" loading={busy === e.id} disabled={!!busy} onPress={() => pay(e.id ?? '')} />
              <Button
                label={w.cancel}
                size="sm"
                variant="ghost"
                disabled={!!busy}
                onPress={async () => {
                  if (await confirmAction(aa().cancelConfirm, aa().cancel)) void run(`c-${e.id}`, () => adminCancelEarning(e.id ?? ''));
                }}
              />
            </View>
          ))}
        </>
      )}
    </Card>
  );
}

function RatesForm({ rates, onSaved }: { rates: Rates; onSaved: () => void }) {
  const w = useT().adminAmbassadors;
  const [f, setF] = useState<Record<keyof Rates, string>>(() =>
    Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, String(v)])) as Record<keyof Rates, string>,
  );
  const [saving, setSaving] = useState(false);
  const field = (k: keyof Rates, label: string) => (
    <TextField label={label} value={f[k]} onChangeText={(v) => setF((x) => ({ ...x, [k]: v }))} keyboardType="decimal-pad" />
  );
  const save = async () => {
    const n = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, Number(v)])) as Rates;
    if (Object.values(n).some((v) => !Number.isFinite(v) || v < 0)) return notify(aa().ratesError);
    try {
      setSaving(true);
      await adminSaveRates(n);
      notify(aa().ratesSaved);
      onSaved();
    } catch (e) {
      notify(errorMessage(e, aa().failed));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Card style={styles.card}>
      <AppText variant="caption" tone="muted">
        {w.ratesIntro}
      </AppText>
      {field('partnerPct', w.rPartner)}
      {field('sponsorPct', w.rSponsor)}
      {field('challengePct', w.rChallenge)}
      {field('eventPct', w.rEvent)}
      {field('orderPct', w.rOrder)}
      {field('activeDays', w.rActiveDays)}
      {field('tier1Walkers', w.rTier1Walkers)}
      {field('tier1Bonus', w.rTier1Bonus)}
      {field('tier2Walkers', w.rTier2Walkers)}
      {field('tier2Bonus', w.rTier2Bonus)}
      {field('maxPerWard', w.rMaxPerWard)}
      <Button label={w.saveRates} loading={saving} onPress={save} />
    </Card>
  );
}

export default function AdminAmbassadors() {
  const w = useT().adminAmbassadors;
  const [tab, setTab] = useState<Tab>('applications');
  const [apps, setApps] = useState<Application[]>([]);
  const [data, setData] = useState<{ rates: Rates; ambassadors: AdminAmbassador[] } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const [a, d] = await Promise.all([adminListApplications(), adminListAmbassadors()]);
      setApps(a);
      setData(d);
    } catch (e) {
      setError(errorMessage(e, aa().loadFailed));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (a: Application, approve: boolean) => {
    try {
      setBusy(a.id);
      await adminDecideApplication(a.id, approve);
      await load();
      notify(approve ? aa().approved(a.name) : aa().rejected);
    } catch (e) {
      notify(errorMessage(e, aa().failed));
    } finally {
      setBusy('');
    }
  };

  const bonuses = async () => {
    const month = lastMonthStart();
    if (!(await confirmAction(aa().bonusConfirm(month.slice(0, 7)), aa().bonusButton))) return;
    try {
      setBusy('bonus');
      const r = await adminComputeBonuses(month);
      await load();
      notify(aa().bonusDone(r.added, rupees(r.total)));
    } catch (e) {
      notify(errorMessage(e, aa().failed));
    } finally {
      setBusy('');
    }
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <AdminIntro eyebrow={w.eyebrow} title={w.title} subtitle={w.intro} />
      <ChipRow
        scroll={false}
        options={[
          { key: 'applications', label: w.tabApplications(apps.length) },
          { key: 'ambassadors', label: w.tabAmbassadors(data?.ambassadors.length ?? 0) },
          { key: 'rates', label: w.tabRates },
        ]}
        value={tab}
        onChange={(k) => setTab(k as Tab)}
      />
      <View style={styles.mt}>
        {error ? (
          <Card>
            <ErrorState title={w.loadFailed} message={error} onRetry={load} />
          </Card>
        ) : tab === 'applications' ? (
          apps.length === 0 ? (
            <SoftEmpty text={w.noApplications} />
          ) : (
            apps.map((a) => (
              <Card key={a.id} style={styles.card}>
                <View style={styles.between}>
                  <AppText variant="bodyStrong" style={styles.flex}>
                    {a.name}
                  </AppText>
                  {a.wardTaken ? <StatusPill label={w.wardTaken} tone="danger" /> : null}
                </View>
                <AppText variant="caption" tone="muted">
                  {w.appLine(a.ward, a.daysWalked30, a.phone)}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {w.wardCount(a.wardCount, data?.rates.maxPerWard ?? 10)}
                </AppText>
                <AppText>{a.why}</AppText>
                {a.community ? (
                  <AppText variant="caption" tone="muted">
                    {w.vouch(a.community)}
                  </AppText>
                ) : null}
                <View style={styles.actions}>
                  <Button label={w.approve} size="sm" loading={busy === a.id} disabled={!!busy || a.wardTaken} onPress={() => decide(a, true)} />
                  <Button label={w.reject} size="sm" variant="ghost" disabled={!!busy} onPress={() => decide(a, false)} />
                </View>
              </Card>
            ))
          )
        ) : tab === 'ambassadors' ? (
          <>
            <Button label={w.bonusButton} icon="gift" variant="secondary" loading={busy === 'bonus'} disabled={!!busy} onPress={bonuses} />
            <View style={styles.mt}>
              {(data?.ambassadors.length ?? 0) === 0 ? (
                <SoftEmpty text={w.noAmbassadors} />
              ) : (
                data?.ambassadors.map((a) => <AmbassadorCard key={a.userId} a={a} onChanged={load} max={data.rates.maxPerWard} />)
              )}
            </View>
          </>
        ) : data ? (
          <RatesForm rates={data.rates} onSaved={load} />
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  mt: { marginTop: space.lg },
  mtSm: { marginTop: space.sm },
  card: { gap: space.sm, marginBottom: space.md },
  between: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pendingRow: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: space.sm },
});
