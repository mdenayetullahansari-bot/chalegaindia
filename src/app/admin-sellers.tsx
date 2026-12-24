/**
 * Admin: marketplace sellers. Approve shops after checking PAN, GST and
 * FSSAI; approve new or changed products; edit commission and fees.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { notify } from '@/components/admin/adminDialogs';
import { AdminIntro, SoftEmpty } from '@/components/admin/AdminParts';
import { ChipRow } from '@/components/bodol/BodolParts';
import { getStrings, useT } from '@/lib/i18n';
import {
  SELLER_CATEGORIES,
  adminListSellers,
  adminSaveMarketRates,
  adminSetProductStatus,
  adminSetSellerStatus,
  rupees,
  type MarketRates,
  type Product,
  type ReviewStatus,
  type Seller,
} from '@/services/marketplaceService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, StatusPill, TextField, space, type Tone } from '@/ui';

type Tab = 'sellers' | 'products' | 'rates';
const sx = () => getStrings().adminSellers;
const statusTone: Record<string, Tone> = { pending: 'warning', approved: 'success', paused: 'neutral', rejected: 'danger' };

function Actions({ status, onSet }: { status: ReviewStatus; onSet: (s: ReviewStatus, note: string) => Promise<void> }) {
  const w = useT().adminSellers;
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<ReviewStatus | null>(null);
  const run = async (s: ReviewStatus) => {
    setBusy(s);
    try {
      await onSet(s, note);
      setNote('');
    } catch (e) {
      notify(errorMessage(e, sx().failed));
    } finally {
      setBusy(null);
    }
  };
  return (
    <View style={styles.mt}>
      <TextField label={w.noteLabel} value={note} onChangeText={setNote} maxLength={300} />
      <View style={styles.row}>
        {status !== 'approved' && status !== 'paused' ? (
          <Button label={w.approve} size="sm" loading={busy === 'approved'} disabled={!!busy} onPress={() => run('approved')} />
        ) : null}
        {status === 'approved' ? <Button label={w.pause} variant="secondary" size="sm" disabled={!!busy} onPress={() => run('paused')} /> : null}
        {status === 'paused' ? <Button label={w.resume} variant="secondary" size="sm" disabled={!!busy} onPress={() => run('approved')} /> : null}
        {status !== 'rejected' ? (
          <Button label={w.reject} variant="danger" size="sm" loading={busy === 'rejected'} disabled={!!busy} onPress={() => run('rejected')} />
        ) : null}
      </View>
    </View>
  );
}

function SellerCard({ s, onChanged }: { s: Seller; onChanged: () => void }) {
  const t = useT();
  const w = t.adminSellers;
  return (
    <Card style={styles.card}>
      <View style={styles.between}>
        <AppText variant="bodyStrong" style={styles.flex}>
          {s.emoji} {s.businessName}
        </AppText>
        <StatusPill label={t.sell.status[s.status] ?? s.status} tone={statusTone[s.status]} />
      </View>
      <AppText variant="caption" tone="muted">
        {s.ownerName} · {w.shopLine(t.sell.categories[s.category] ?? s.category, s.area, s.phone)}
      </AppText>
      {s.address ? <AppText variant="caption" tone="muted">{s.address}</AppText> : null}
      <AppText variant="caption" latinDigits>
        {w.taxLine(s.pan, s.gstin || s.gstEnrolment, s.fssai)}
      </AppText>
      <AppText variant="caption" tone="muted">
        {w.productCount(s.products ?? 0, s.pendingProducts ?? 0)}
      </AppText>
      {s.adminNote ? <AppText variant="caption">{t.sell.note(s.adminNote)}</AppText> : null}
      <Actions
        status={s.status}
        onSet={async (st, note) => {
          await adminSetSellerStatus(s.id, st, note);
          onChanged();
        }}
      />
    </Card>
  );
}

function ProductCard({ p, onChanged }: { p: Product; onChanged: () => void }) {
  const w = useT().adminSellers;
  return (
    <Card style={styles.card}>
      <AppText variant="bodyStrong">
        {p.emoji} {p.title}
      </AppText>
      <AppText variant="caption" tone="muted">
        {w.productLine(p.shop ?? '', rupees(p.price), p.unit, p.stock)}
      </AppText>
      {p.description ? <AppText variant="caption">{p.description}</AppText> : null}
      <Actions
        status={p.status}
        onSet={async (st, note) => {
          await adminSetProductStatus(p.id, st, note);
          onChanged();
        }}
      />
    </Card>
  );
}

function RatesForm({ rates, onSaved }: { rates: MarketRates; onSaved: () => void }) {
  const t = useT();
  const w = t.adminSellers;
  const [comm, setComm] = useState<Record<string, string>>(
    Object.fromEntries(SELLER_CATEGORIES.map((c) => [c, String(rates.commission[c])])),
  );
  const fields = [
    ['orderFee', w.rOrderFee],
    ['platformFee', w.rPlatformFee],
    ['deliveryFee', w.rDeliveryFee],
    ['freeDeliveryFrom', w.rFreeFrom],
    ['codFee', w.rCodFee],
    ['launchDiscountPct', w.rLaunchPct],
    ['launchDays', w.rLaunchDays],
    ['payoutHoldDays', w.rHoldDays],
  ] as const;
  const [vals, setVals] = useState<Record<string, string>>(Object.fromEntries(fields.map(([k]) => [k, String(rates[k])])));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const nums = (o: Record<string, string>) => Object.values(o).every((v) => v.trim() !== '' && Number(v) >= 0 && Number.isFinite(Number(v)));
    if (!nums(comm) || !nums(vals)) return notify(w.ratesError);
    setBusy(true);
    try {
      await adminSaveMarketRates({
        ...rates,
        commission: Object.fromEntries(SELLER_CATEGORIES.map((c) => [c, Number(comm[c])])) as MarketRates['commission'],
        ...(Object.fromEntries(fields.map(([k]) => [k, Math.round(Number(vals[k]))])) as Pick<MarketRates, (typeof fields)[number][0]>),
      });
      notify(w.ratesSaved);
      onSaved();
    } catch (e) {
      notify(errorMessage(e, w.failed));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <AppText tone="muted" style={styles.mb}>
        {w.ratesIntro}
      </AppText>
      {SELLER_CATEGORIES.map((c) => (
        <TextField
          key={c}
          label={w.commissionFor(t.sell.categories[c] ?? c)}
          value={comm[c]}
          onChangeText={(v) => setComm((o) => ({ ...o, [c]: v }))}
          keyboardType="decimal-pad"
          maxLength={5}
        />
      ))}
      {fields.map(([k, label]) => (
        <TextField key={k} label={label} value={vals[k]} onChangeText={(v) => setVals((o) => ({ ...o, [k]: v }))} keyboardType="number-pad" maxLength={6} />
      ))}
      <Button label={w.saveRates} loading={busy} onPress={save} />
    </Card>
  );
}

export default function AdminSellers() {
  const w = useT().adminSellers;
  const [tab, setTab] = useState<Tab>('sellers');
  const [data, setData] = useState<Awaited<ReturnType<typeof adminListSellers>> | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await adminListSellers());
    } catch (e) {
      setError(errorMessage(e, sx().loadFailed));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Screen edges={['top', 'bottom']} header={<ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/admin" />}>
      <AdminIntro eyebrow={w.eyebrow} title={w.title} subtitle={w.intro} />
      <ChipRow
        scroll={false}
        options={[
          { key: 'sellers', label: w.tabSellers(data?.sellers.length ?? 0) },
          { key: 'products', label: w.tabProducts(data?.pendingProducts.length ?? 0) },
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
        ) : !data ? (
          <LoadingState label={w.loading} />
        ) : tab === 'sellers' ? (
          data.sellers.length === 0 ? (
            <SoftEmpty text={w.noSellers} />
          ) : (
            data.sellers.map((s) => <SellerCard key={s.id} s={s} onChanged={load} />)
          )
        ) : tab === 'products' ? (
          data.pendingProducts.length === 0 ? (
            <SoftEmpty text={w.noProducts} />
          ) : (
            data.pendingProducts.map((p) => <ProductCard key={p.id} p={p} onChanged={load} />)
          )
        ) : (
          <RatesForm key={JSON.stringify(data.rates)} rates={data.rates} onSaved={load} />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mt: { marginTop: space.sm },
  mb: { marginBottom: space.sm },
  card: { marginBottom: space.sm },
  row: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', marginTop: space.xs },
  between: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
