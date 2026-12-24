/**
 * Sell on Chalega: a local business registers its shop (tax and food
 * licence numbers included), lists products for review, and sees exactly
 * what it receives per order. Ordering opens later; this gets shops ready.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { ChipRow } from '@/components/bodol/BodolParts';
import { useT } from '@/lib/i18n';
import {
  FOOD_CATEGORIES,
  SELLER_CATEGORIES,
  getMySeller,
  inLaunchPeriod,
  rupees,
  saveMyProduct,
  saveMySeller,
  sellerPayout,
  setMyProductPaused,
  type MarketRates,
  type Product,
  type Seller,
  type SellerCategory,
  type SellerForm,
} from '@/services/marketplaceService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, StatusPill, TextField, colors, space, type Tone } from '@/ui';

const statusTone: Record<string, Tone> = { pending: 'warning', approved: 'success', paused: 'neutral', rejected: 'danger' };

const emptyForm: SellerForm = {
  businessName: '',
  ownerName: '',
  phone: '',
  category: 'packaged',
  area: '',
  address: '',
  about: '',
  emoji: '',
  pan: '',
  gstin: '',
  gstEnrolment: '',
  fssai: '',
  returnPolicy: '',
};

function formFrom(s: Seller): SellerForm {
  const { id: _id, ward: _w, status: _s, adminNote: _n, approvedAt: _a, products: _p, pendingProducts: _pp, ...rest } = s;
  return rest;
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <AppText variant={strong ? 'bodyStrong' : 'body'} tone={strong ? 'default' : 'muted'} style={styles.flex}>
        {label}
      </AppText>
      <AppText variant={strong ? 'bodyStrong' : 'body'}>{value}</AppText>
    </View>
  );
}

function Calculator({ rates, category, launch }: { rates: MarketRates; category: SellerCategory; launch: boolean }) {
  const s = useT().sell;
  const [amount, setAmount] = useState('500');
  const n = Math.max(Number(amount.replace(/[^0-9]/g, '')) || 0, 0);
  const p = sellerPayout(n, category, rates, launch);
  return (
    <Card>
      <AppText variant="heading">{s.calcTitle}</AppText>
      <TextField label={s.calcAmount} value={amount} onChangeText={setAmount} keyboardType="number-pad" prefix="₹" maxLength={7} />
      <Line label={s.calcCommission(String(Math.round(p.pct * 10) / 10))} value={`− ${rupees(p.commission)}`} />
      <Line label={s.calcOrderFee} value={`− ${rupees(p.orderFee)}`} />
      <Line label={s.calcGst} value={`− ${rupees(p.gst)}`} />
      <Line label={s.calcTcs} value={`− ${rupees(p.tcs)}`} />
      <Line label={s.calcTds} value={`− ${rupees(p.tds)}`} />
      <Line label={s.calcNet} value={rupees(p.net)} strong />
      <AppText variant="caption" tone="muted" style={styles.mt}>
        {s.calcNote}
      </AppText>
    </Card>
  );
}

function ProductEditor({ product, onSaved, onCancel }: { product: Product | null; onSaved: () => void; onCancel?: () => void }) {
  const s = useT().sell;
  const [title, setTitle] = useState(product?.title ?? '');
  const [desc, setDesc] = useState(product?.description ?? '');
  const [price, setPrice] = useState(product ? String(product.price) : '');
  const [unit, setUnit] = useState(product?.unit ?? '');
  const [stock, setStock] = useState(product ? String(product.stock) : '');
  const [emoji, setEmoji] = useState(product?.emoji ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const save = async () => {
    const p = Number(price);
    const st = Number(stock);
    if (title.trim().length < 2 || !(p > 0) || !Number.isFinite(st) || st < 0) {
      setMsg(s.productError);
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      await saveMyProduct(product?.id ?? null, { title, description: desc, price: Math.round(p), unit: unit || 'piece', stock: Math.round(st), emoji });
      setMsg(s.productSaved);
      if (!product) {
        setTitle('');
        setDesc('');
        setPrice('');
        setUnit('');
        setStock('');
        setEmoji('');
      }
      onSaved();
    } catch (e) {
      setMsg(errorMessage(e, s.errFailed));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <AppText variant="heading">{product ? s.editProduct : s.addProduct}</AppText>
      <TextField label={s.productTitle} value={title} onChangeText={setTitle} maxLength={80} />
      <TextField label={s.productDesc} value={desc} onChangeText={setDesc} maxLength={400} multiline />
      <View style={styles.row}>
        <View style={styles.flex}>
          <TextField label={s.price} value={price} onChangeText={setPrice} keyboardType="number-pad" prefix="₹" maxLength={6} />
        </View>
        <View style={styles.flex}>
          <TextField label={s.unit} value={unit} onChangeText={setUnit} maxLength={30} placeholder={s.unitPh} />
        </View>
      </View>
      <View style={styles.row}>
        <View style={styles.flex}>
          <TextField label={s.stock} value={stock} onChangeText={setStock} keyboardType="number-pad" maxLength={6} />
        </View>
        <View style={styles.flex}>
          <TextField label={s.emoji} value={emoji} onChangeText={setEmoji} maxLength={8} placeholder="📦" />
        </View>
      </View>
      {msg ? (
        <AppText variant="caption" tone="muted" style={styles.mb}>
          {msg}
        </AppText>
      ) : null}
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button label={s.saveProduct} loading={busy} onPress={save} />
        </View>
        {onCancel ? (
          <View style={styles.flex}>
            <Button label={s.cancel} variant="secondary" onPress={onCancel} />
          </View>
        ) : null}
      </View>
    </Card>
  );
}

export default function Sell() {
  const t = useT();
  const s = t.sell;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rates, setRates] = useState<MarketRates | null>(null);
  const [seller, setSeller] = useState<Seller | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState<SellerForm>(emptyForm);
  const [editing, setEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formMsg, setFormMsg] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const r = await getMySeller();
      setRates(r.rates);
      setSeller(r.seller);
      setProducts(r.products);
      if (r.seller) setForm(formFrom(r.seller));
    } catch (e) {
      setError(errorMessage(e, s.errFailed));
    } finally {
      setLoading(false);
    }
  }, [s.errFailed]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const set = <K extends keyof SellerForm>(k: K) => (v: SellerForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const needsFssai = FOOD_CATEGORIES.includes(form.category);
  const launch = useMemo(() => (rates ? inLaunchPeriod(seller?.approvedAt ?? null, rates) : false), [rates, seller]);

  const submit = async () => {
    if (form.businessName.trim().length < 2 || form.ownerName.trim().length < 2) {
      setFormMsg(s.errName);
      return;
    }
    if (form.phone.replace(/[^0-9]/g, '').slice(-10).length !== 10) {
      setFormMsg(s.errPhone);
      return;
    }
    setSaving(true);
    setFormMsg('');
    try {
      await saveMySeller(form);
      setFormMsg(s.submitted);
      setEditing(false);
      await load();
    } catch (e) {
      setFormMsg(errorMessage(e, s.errFailed));
    } finally {
      setSaving(false);
    }
  };

  const togglePause = async (p: Product) => {
    try {
      await setMyProductPaused(p.id, p.status !== 'paused');
      await load();
    } catch (e) {
      setFormMsg(errorMessage(e, s.errFailed));
    }
  };

  const header = <ScreenHeader title={s.title} subtitle={s.subtitle} fallbackHref="/shop" />;
  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <LoadingState />
      </Screen>
    );
  }
  if (error || !rates) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState message={error} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  const showForm = !seller || editing;

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card variant="hero">
        <AppText variant="title" tone="onDark">
          {s.heroTitle}
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt}>
          {s.heroBody}
        </AppText>
        <AppText variant="caption" tone="onDark" style={styles.mt}>
          {s.comingSoon}
        </AppText>
      </Card>

      {seller ? (
        <Card>
          <View style={styles.between}>
            <AppText variant="heading" style={styles.flex}>
              {seller.emoji} {seller.businessName}
            </AppText>
            <StatusPill label={s.status[seller.status] ?? seller.status} tone={statusTone[seller.status]} />
          </View>
          <AppText tone="muted">{s.categories[seller.category]}</AppText>
          {seller.adminNote ? <AppText style={styles.mt}>{s.note(seller.adminNote)}</AppText> : null}
          {formMsg && !editing ? (
            <AppText variant="caption" tone="muted" style={styles.mt}>
              {formMsg}
            </AppText>
          ) : null}
          {!editing ? (
            <View style={styles.mt}>
              <Button label={s.edit} variant="secondary" size="sm" onPress={() => setEditing(true)} />
            </View>
          ) : null}
        </Card>
      ) : null}

      {showForm ? (
        <Card>
          <AppText variant="heading">{s.formTitle}</AppText>
          <TextField label={s.businessName} value={form.businessName} onChangeText={set('businessName')} maxLength={80} />
          <TextField label={s.ownerName} value={form.ownerName} onChangeText={set('ownerName')} maxLength={80} />
          <TextField label={s.phone} value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" maxLength={14} prefix="+91" />
          <AppText variant="caption" style={styles.label}>
            {s.category}
          </AppText>
          <ChipRow
            options={SELLER_CATEGORIES.map((c) => ({ key: c, label: s.categories[c] ?? c }))}
            value={form.category}
            onChange={(k) => set('category')(k as SellerCategory)}
          />
          <TextField label={s.area} value={form.area} onChangeText={set('area')} maxLength={80} />
          <TextField label={s.address} value={form.address} onChangeText={set('address')} maxLength={300} multiline />
          <TextField label={s.about} value={form.about} onChangeText={set('about')} maxLength={500} multiline />
          <TextField label={s.emoji} value={form.emoji} onChangeText={set('emoji')} maxLength={8} placeholder="🛍️" />
          <TextField label={s.pan} value={form.pan} onChangeText={(v) => set('pan')(v.toUpperCase())} maxLength={10} autoCapitalize="characters" />
          <TextField label={s.gstin} value={form.gstin} onChangeText={(v) => set('gstin')(v.toUpperCase())} maxLength={15} autoCapitalize="characters" hint={s.gstHint} />
          <TextField label={s.gstEnrolment} value={form.gstEnrolment} onChangeText={set('gstEnrolment')} maxLength={30} />
          {needsFssai ? (
            <TextField label={s.fssai} value={form.fssai} onChangeText={set('fssai')} keyboardType="number-pad" maxLength={14} hint={s.fssaiHint} />
          ) : null}
          <TextField label={s.returnPolicy} value={form.returnPolicy} onChangeText={set('returnPolicy')} maxLength={300} placeholder={s.returnPh} />
          {formMsg ? (
            <AppText variant="caption" tone="muted" style={styles.mb}>
              {formMsg}
            </AppText>
          ) : null}
          <View style={styles.row}>
            <View style={styles.flex}>
              <Button label={seller ? s.saveChanges : s.submit} loading={saving} onPress={submit} />
            </View>
            {seller ? (
              <View style={styles.flex}>
                <Button label={s.cancel} variant="secondary" onPress={() => { setEditing(false); setForm(formFrom(seller)); }} />
              </View>
            ) : null}
          </View>
        </Card>
      ) : null}

      <Card>
        <AppText variant="heading">{s.feesTitle}</AppText>
        {SELLER_CATEGORIES.filter((c) => c !== 'other').map((c) => (
          <AppText key={c} tone="muted">
            {s.feeLine(s.categories[c] ?? c, rates.commission[c])}
          </AppText>
        ))}
        <AppText tone="muted">{s.orderFeeLine(rupees(rates.orderFee))}</AppText>
        <AppText style={styles.mt}>{s.launchLine(rates.launchDiscountPct, rates.launchDays)}</AppText>
        <AppText style={styles.mt}>{s.payoutLine(rates.payoutHoldDays)}</AppText>
        <AppText variant="bodyStrong" style={styles.mt}>
          {s.noJoiningFee}
        </AppText>
      </Card>

      <Calculator rates={rates} category={form.category} launch={launch} />

      {seller && seller.status !== 'rejected' ? (
        <>
          <Card>
            <AppText variant="heading">{s.productsTitle}</AppText>
            {products.length === 0 ? <AppText tone="muted">{s.noProducts}</AppText> : null}
            {products.map((p) => (
              <View key={p.id} style={styles.product}>
                <View style={styles.between}>
                  <AppText variant="bodyStrong" style={styles.flex}>
                    {p.emoji} {p.title}
                  </AppText>
                  <StatusPill label={s.status[p.status] ?? p.status} tone={statusTone[p.status]} />
                </View>
                <AppText tone="muted">
                  {rupees(p.price)} / {p.unit} · {s.stockLine(p.stock)}
                </AppText>
                {p.adminNote ? <AppText variant="caption">{s.note(p.adminNote)}</AppText> : null}
                <View style={[styles.row, styles.mt]}>
                  <Button label={s.edit} variant="secondary" size="sm" onPress={() => setEditId(p.id)} />
                  {p.status === 'approved' || p.status === 'paused' ? (
                    <Button label={p.status === 'paused' ? s.resume : s.pause} variant="secondary" size="sm" onPress={() => togglePause(p)} />
                  ) : null}
                </View>
                {editId === p.id ? (
                  <ProductEditor product={p} onSaved={() => { setEditId(null); load(); }} onCancel={() => setEditId(null)} />
                ) : null}
              </View>
            ))}
          </Card>
          <ProductEditor product={null} onSaved={load} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mt: { marginTop: space.sm },
  mb: { marginBottom: space.sm },
  label: { marginBottom: space.xs, color: colors.textMuted },
  row: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  between: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 4 },
  product: { paddingVertical: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, marginTop: space.sm },
});
