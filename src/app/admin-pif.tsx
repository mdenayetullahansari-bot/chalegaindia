import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { confirmAction, notify } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles } from '@/components/admin/AdminParts';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import {
  CATEGORY_LABEL,
  DOC_TYPES,
  PifBasket,
  PifBeneficiary,
  PifCategory,
  PifDistribution,
  PifDonation,
  PifSummary,
  adminCancelPifDistribution,
  adminCreatePifDistribution,
  adminListPifBeneficiaries,
  adminListPifDistributions,
  adminListPifDonations,
  adminRecordPifDonation,
  adminSavePifBeneficiary,
  adminSetPifBeneficiaryStatus,
  confirmPifDelivery,
  getPifSummary,
  inr,
  kolkataToday,
  listPifBaskets,
} from '@/services/payItForwardService';
import { adminMarkPifGiftRefunded } from '@/services/pifGiftService';
import { errorMessage } from '@/services/skillsService';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  LoadingState,
  RadioOption,
  Screen,
  ScreenHeader,
  SectionHeader,
  Stat,
  TextField,
  colors,
  radius,
  space,
} from '@/ui';

type Tab = 'overview' | 'people' | 'deliveries';

export default function AdminPif() {
  if (!FEATURES.payItForward) return <FeatureUnavailable title="Pay It Forward admin" fallbackHref="/admin" />;
  return <AdminPifPanel />;
}

function AdminPifPanel() {
  const [tab, setTab] = useState<Tab>('overview');
  const [summary, setSummary] = useState<PifSummary | null>(null);
  const [donations, setDonations] = useState<PifDonation[]>([]);
  const [people, setPeople] = useState<PifBeneficiary[]>([]);
  const [deliveries, setDeliveries] = useState<PifDistribution[]>([]);
  const [baskets, setBaskets] = useState<PifBasket[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (refresh = false) => {
    try {
      refresh ? setRefreshing(true) : setLoading(true);
      setError('');
      const [s, d, p, x, b] = await Promise.all([
        getPifSummary(),
        adminListPifDonations(),
        adminListPifBeneficiaries(),
        adminListPifDistributions(null),
        listPifBaskets(),
      ]);
      setSummary(s);
      setDonations(d);
      setPeople(p);
      setDeliveries(x);
      setBaskets(b);
    } catch (e) {
      setError(errorMessage(e, 'Could not load Pay It Forward.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const header = <ScreenHeader title="Pay It Forward" subtitle="Admin" fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading Pay It Forward…" />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro
        eyebrow="Community giving"
        title="Pay It Forward"
        subtitle="Record donations, verify households and deliver baskets. Names and phone numbers stay in admin only."
      />

      {error || !summary ? (
        <Card>
          <ErrorState title="Couldn’t load Pay It Forward" message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label="In hand" icon="wallet" tone="success" value={inr(summary.balance)} />
            <Stat label="On the way" icon="bicycle" tone="warning" value={inr(summary.committed)} />
          </View>

          <View style={[styles.segment, styles.mt16]}>
            {(
              [
                ['overview', 'Donations'],
                ['people', `Households (${people.filter((p) => p.status === 'active').length})`],
                ['deliveries', `Deliveries (${deliveries.filter((d) => d.status === 'planned').length})`],
              ] as [Tab, string][]
            ).map(([value, label]) => (
              <Pressable
                key={value}
                onPress={() => setTab(value)}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === value }}
                style={[styles.segmentItem, tab === value && styles.segmentActive]}
              >
                <AppText variant="caption" style={styles.bold} tone={tab === value ? 'default' : 'muted'}>
                  {label}
                </AppText>
              </Pressable>
            ))}
          </View>

          {tab === 'overview' ? <DonationsTab summary={summary} donations={donations} onChanged={() => load(true)} /> : null}
          {tab === 'people' ? (
            <PeopleTab people={people} baskets={baskets} onChanged={() => load(true)} onPlanned={() => setTab('deliveries')} />
          ) : null}
          {tab === 'deliveries' ? <DeliveriesTab deliveries={deliveries} onChanged={() => load(true)} /> : null}
        </>
      )}
    </Screen>
  );
}

/* ------------------------------------------------------------------ */
/* Donations                                                           */
/* ------------------------------------------------------------------ */

function DonationsTab({ summary, donations, onChanged }: { summary: PifSummary; donations: PifDonation[]; onChanged: () => void }) {
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const value = Number(amount);

  const record = async () => {
    setError(null);
    if (!Number.isFinite(value) || value <= 0) return setError('Enter the amount received.');
    if (reference.trim().length < 3) return setError('Add the UPI, bank or receipt reference.');
    if (!(await confirmAction(`Record ${inr(value)} received (ref ${reference.trim()})? This can’t be edited later.`, 'Record'))) return;
    setSaving(true);
    try {
      await adminRecordPifDonation(value, reference.trim(), note.trim());
      setAmount('');
      setReference('');
      setNote('');
      onChanged();
    } catch (e) {
      setError(errorMessage(e, 'Could not record the donation.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SectionHeader title="Ledger" />
      <Card>
        <Field label="Donated (confirmed)" value={inr(summary.total_donated)} />
        <Field label="Given out (delivered)" value={inr(summary.total_given)} />
        <Field label="Set aside for planned baskets" value={inr(summary.committed)} />
        <Field label="Available for new baskets" value={inr(summary.balance)} />
      </Card>

      <SectionHeader title="Record a donation received" />
      <Card>
        <TextField label="Amount received (₹) *" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" prefix="₹" />
        <TextField
          label="Payment reference *"
          value={reference}
          onChangeText={setReference}
          autoCapitalize="characters"
          hint="UPI transaction ID, bank reference or receipt number from the partner NGO."
        />
        <TextField label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. Puja committee collection" />
        {error ? (
          <AppText variant="caption" tone="danger" style={styles.mb8}>
            {error}
          </AppText>
        ) : null}
        <Button label="Record donation" icon="add" loading={saving} onPress={record} fullWidth />
      </Card>

      <SectionHeader title="Recent donations" />
      {donations.length === 0 ? (
        <SoftEmpty text="No donations recorded yet." />
      ) : (
        <Card padded={false}>
          {donations.map((d, index) => (
            <View key={d.id} style={[styles.listRow, index > 0 && styles.divider]}>
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{inr(d.amount)}</AppText>
                <AppText variant="caption" tone="muted">
                  {new Date(d.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} ·{' '}
                  {d.reference ?? d.source}
                  {d.note ? ` · ${d.note}` : ''}
                </AppText>
              </View>
              <View style={styles.refundCol}>
                <AdminStatus status={d.status} />
                {FEATURES.payItForwardPayments && d.source === 'basket' && d.status === 'confirmed' && d.reference ? (
                  <RefundGiftButton orderId={d.reference} onChanged={onChanged} />
                ) : null}
              </View>
            </View>
          ))}
        </Card>
      )}
    </>
  );
}

/**
 * A bought basket (gift order). The money is refunded in the Razorpay
 * dashboard; this records it, so the ledger and the buyer's order show it.
 * The server allows it only while every basket of the order is still waiting.
 */
function RefundGiftButton({ orderId, onChanged }: { orderId: string; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);

  const refund = async () => {
    const ok = await confirmAction(
      `First refund order ${orderId} in the Razorpay dashboard. Then mark every basket in this order as refunded? This can’t be undone.`,
      'Mark refunded',
    );
    if (!ok) return;
    setBusy(true);
    try {
      await adminMarkPifGiftRefunded(orderId);
      onChanged();
    } catch (e) {
      notify(errorMessage(e, 'Could not mark the order refunded.'), 'Not refunded');
    } finally {
      setBusy(false);
    }
  };

  return <Button label="Mark refunded" variant="ghost" size="sm" loading={busy} onPress={refund} />;
}

/* ------------------------------------------------------------------ */
/* Households                                                          */
/* ------------------------------------------------------------------ */

const emptyForm = {
  id: null as string | null,
  label: '',
  category: 'bpl' as PifCategory,
  ward: '',
  area: '',
  contact: '',
  members: '1',
  docType: 'ration_aay',
  docNumber: '',
  notes: '',
};

function PeopleTab({
  people,
  baskets,
  onChanged,
  onPlanned,
}: {
  people: PifBeneficiary[];
  baskets: PifBasket[];
  onChanged: () => void;
  onPlanned: () => void;
}) {
  const [form, setForm] = useState<typeof emptyForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [planning, setPlanning] = useState<string | null>(null);
  const [busy, setBusy] = useState('');

  const today = kolkataToday();

  const save = async () => {
    if (!form) return;
    setError(null);
    const ward = form.ward.trim() ? Number(form.ward) : null;
    const members = Number(form.members) || 1;
    if (form.label.trim().length < 2) return setError('Add a short private label, e.g. “Household A12”.');
    if (ward !== null && (!Number.isInteger(ward) || ward < 1 || ward > 209)) return setError('Ward must be 1 to 209.');
    if (!form.id && form.docNumber.replace(/[^A-Za-z0-9]/g, '').length < 4) {
      return setError('Enter the document number you checked. Only its last 4 characters are stored.');
    }
    setSaving(true);
    try {
      await adminSavePifBeneficiary({
        id: form.id,
        label: form.label.trim(),
        category: form.category,
        wardId: ward,
        area: form.area.trim(),
        contact: form.contact.trim(),
        members,
        docType: form.docType,
        docNumber: form.docNumber,
        notes: form.notes.trim(),
      });
      setForm(null);
      onChanged();
    } catch (e) {
      setError(errorMessage(e, 'Could not save.'));
    } finally {
      setSaving(false);
    }
  };

  const plan = async (p: PifBeneficiary, basket: PifBasket) => {
    if (!(await confirmAction(`Plan a ${basket.name} (${inr(basket.value)}) for ${p.label} today?`, 'Plan'))) return;
    setBusy(p.id + basket.id);
    try {
      const code = await adminCreatePifDistribution(p.id, basket.id, today);
      setPlanning(null);
      notify(
        `Planned. Share code ${code} with ${p.label} only. The delivery partner enters it when the basket is handed over.`,
        'Basket planned',
      );
      onChanged();
      onPlanned();
    } catch (e) {
      notify(errorMessage(e, 'Could not plan the basket.'), 'Not planned');
    } finally {
      setBusy('');
    }
  };

  const setStatus = async (p: PifBeneficiary, status: 'active' | 'paused' | 'removed') => {
    if (!(await confirmAction(`${status === 'active' ? 'Re-activate' : status === 'paused' ? 'Pause' : 'Remove'} ${p.label}?`))) return;
    setBusy(p.id + status);
    try {
      await adminSetPifBeneficiaryStatus(p.id, status);
      onChanged();
    } catch (e) {
      notify(errorMessage(e, 'Could not update.'));
    } finally {
      setBusy('');
    }
  };

  if (form) {
    return (
      <>
        <SectionHeader title={form.id ? 'Re-verify household' : 'Register a household'} />
        <Card>
          <TextField
            label="Private label *"
            value={form.label}
            onChangeText={(v) => setForm({ ...form, label: v })}
            hint="Shown only to admins, e.g. “Household A12”. Never shown publicly."
          />
          <AppText variant="caption" style={styles.label}>
            Category *
          </AppText>
          <View style={styles.options}>
            {(Object.keys(CATEGORY_LABEL) as PifCategory[]).map((c) => (
              <RadioOption key={c} title={CATEGORY_LABEL[c]} selected={form.category === c} onPress={() => setForm({ ...form, category: c })} />
            ))}
          </View>
          <AppText variant="caption" style={styles.label}>
            Document checked *
          </AppText>
          <View style={styles.options}>
            {DOC_TYPES.filter((d) => d.category === null || d.category === form.category).map((d) => (
              <RadioOption key={d.value} title={d.label} selected={form.docType === d.value} onPress={() => setForm({ ...form, docType: d.value })} />
            ))}
          </View>
          <TextField
            label={form.id ? 'Document number (to re-verify)' : 'Document number *'}
            value={form.docNumber}
            onChangeText={(v) => setForm({ ...form, docNumber: v })}
            autoCapitalize="characters"
            hint="Only the last 4 characters are stored. Ration cards are also fingerprinted to stop duplicates."
          />
          <TextField label="KMC ward" value={form.ward} onChangeText={(v) => setForm({ ...form, ward: v })} keyboardType="number-pad" />
          <TextField label="Area or landmark (admin only)" value={form.area} onChangeText={(v) => setForm({ ...form, area: v })} />
          <TextField label="Contact phone (admin only)" value={form.contact} onChangeText={(v) => setForm({ ...form, contact: v })} keyboardType="phone-pad" />
          <TextField label="People in household" value={form.members} onChangeText={(v) => setForm({ ...form, members: v })} keyboardType="number-pad" />
          <TextField label="Notes (admin only)" value={form.notes} onChangeText={(v) => setForm({ ...form, notes: v })} multiline textAlignVertical="top" />
          {error ? (
            <AppText variant="caption" tone="danger" style={styles.mb8}>
              {error}
            </AppText>
          ) : null}
          <View style={styles.buttonRow}>
            <Button label="Cancel" variant="secondary" onPress={() => setForm(null)} style={styles.flex} />
            <Button label="Save" loading={saving} onPress={save} style={styles.flex} />
          </View>
        </Card>
      </>
    );
  }

  return (
    <>
      <Button label="Register a household" icon="person-add" fullWidth onPress={() => { setError(null); setForm({ ...emptyForm }); }} style={styles.mt16} />
      <View style={[adminStyles.list, styles.mt16]}>
        {people.length === 0 ? (
          <SoftEmpty text="No households registered yet." />
        ) : (
          people.map((p) => {
            const reviewDue = p.next_review_at < today;
            return (
              <Card key={p.id}>
                <View style={adminStyles.head}>
                  <View style={adminStyles.flex}>
                    <AppText variant="subheading">{p.label}</AppText>
                    <AppText variant="caption" tone="muted">
                      {CATEGORY_LABEL[p.category]} · {p.members} {p.members === 1 ? 'person' : 'people'}
                      {p.ward_id ? ` · Ward ${p.ward_id}` : ''}
                    </AppText>
                  </View>
                  <AdminStatus status={reviewDue && p.status === 'active' ? 'review due' : p.status} />
                </View>
                <View style={adminStyles.divider} />
                <Field label="Document" value={`${DOC_TYPES.find((d) => d.value === p.doc_type)?.label ?? p.doc_type} ···${p.doc_last4 ?? ''}`} />
                <Field label="Next review" value={new Date(`${p.next_review_at}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} />
                <Field label="This month" value={`${p.delivered_this_month} of 2 baskets`} />
                {p.area ? <Field label="Area" value={p.area} /> : null}
                {p.contact_phone ? <Field label="Phone" value={p.contact_phone} /> : null}

                {planning === p.id ? (
                  <View style={styles.mt8}>
                    {baskets.map((b) => (
                      <Button
                        key={b.id}
                        label={`${b.name} · ${inr(b.value)}`}
                        size="sm"
                        variant="secondary"
                        loading={busy === p.id + b.id}
                        disabled={!!busy}
                        onPress={() => plan(p, b)}
                        style={styles.mb8}
                      />
                    ))}
                    <Button label="Cancel" size="sm" variant="ghost" onPress={() => setPlanning(null)} />
                  </View>
                ) : (
                  <View style={adminStyles.actions}>
                    {p.status === 'active' && !reviewDue && p.delivered_this_month < 2 ? (
                      <Button label="Plan a basket" size="sm" icon="basket" onPress={() => setPlanning(p.id)} />
                    ) : null}
                    <Button
                      label={reviewDue ? 'Re-verify' : 'Edit'}
                      size="sm"
                      variant="secondary"
                      onPress={() =>
                        setForm({
                          id: p.id,
                          label: p.label,
                          category: p.category,
                          ward: p.ward_id ? String(p.ward_id) : '',
                          area: p.area ?? '',
                          contact: p.contact_phone ?? '',
                          members: String(p.members),
                          docType: p.doc_type,
                          docNumber: '',
                          notes: p.notes ?? '',
                        })
                      }
                    />
                    {p.status === 'active' ? (
                      <Button label="Pause" size="sm" variant="ghost" disabled={!!busy} onPress={() => setStatus(p, 'paused')} />
                    ) : (
                      <Button label="Re-activate" size="sm" variant="ghost" disabled={!!busy} onPress={() => setStatus(p, 'active')} />
                    )}
                  </View>
                )}
              </Card>
            );
          })
        )}
      </View>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Deliveries                                                          */
/* ------------------------------------------------------------------ */

function DeliveriesTab({ deliveries, onChanged }: { deliveries: PifDistribution[]; onChanged: () => void }) {
  const planned = deliveries.filter((d) => d.status === 'planned');
  const done = deliveries.filter((d) => d.status !== 'planned').slice(0, 30);

  return (
    <>
      <SectionHeader title="To deliver" />
      {planned.length === 0 ? (
        <SoftEmpty text="Nothing planned. Plan baskets from the Households tab." />
      ) : (
        <View style={adminStyles.list}>
          {planned.map((d) => (
            <PlannedCard key={d.id} delivery={d} onChanged={onChanged} />
          ))}
        </View>
      )}

      <SectionHeader title="Delivered and cancelled" />
      {done.length === 0 ? (
        <SoftEmpty text="No completed deliveries yet." />
      ) : (
        <Card padded={false}>
          {done.map((d, index) => (
            <View key={d.id} style={[styles.listRow, index > 0 && styles.divider]}>
              <View style={styles.flex}>
                <AppText variant="bodyStrong">
                  {d.basket_name} · {inr(d.value)}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {d.beneficiary_label} ·{' '}
                  {new Date(d.delivered_at ?? d.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                </AppText>
              </View>
              <AdminStatus status={d.status} />
            </View>
          ))}
        </Card>
      )}
    </>
  );
}

function PlannedCard({ delivery: d, onChanged }: { delivery: PifDistribution; onChanged: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'confirm' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy('confirm');
    setError(null);
    try {
      await confirmPifDelivery(d.id, code.trim());
      onChanged();
    } catch (e) {
      setError(errorMessage(e, 'Could not confirm.'));
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (!(await confirmAction(`Cancel this ${d.basket_name} for ${d.beneficiary_label}? The money returns to the balance.`, 'Cancel delivery'))) return;
    setBusy('cancel');
    try {
      await adminCancelPifDistribution(d.id);
      onChanged();
    } catch (e) {
      notify(errorMessage(e, 'Could not cancel.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <View style={adminStyles.head}>
        <View style={adminStyles.flex}>
          <AppText variant="subheading">
            {d.basket_name} · {inr(d.value)}
          </AppText>
          <AppText variant="caption" tone="muted">
            {d.beneficiary_label} · {CATEGORY_LABEL[d.category]}
            {d.ward_id ? ` · Ward ${d.ward_id}` : ''}
          </AppText>
        </View>
        <AdminStatus status="planned" />
      </View>
      <View style={adminStyles.divider} />
      <Field label="Planned for" value={new Date(`${d.planned_for}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} />
      {d.area ? <Field label="Area" value={d.area} /> : null}
      {d.contact_phone ? <Field label="Phone" value={d.contact_phone} /> : null}
      <Field label="Recipient’s code" value={d.delivery_code} />
      <View style={styles.mt8}>
        <TextField
          label="Code given by the recipient"
          value={code}
          onChangeText={setCode}
          keyboardType="number-pad"
          maxLength={4}
          error={error}
        />
      </View>
      <View style={styles.buttonRow}>
        <Button label="Cancel" size="sm" variant="ghost" loading={busy === 'cancel'} disabled={!!busy} onPress={cancel} />
        <Button
          label="Confirm delivered"
          size="sm"
          icon="checkmark"
          loading={busy === 'confirm'}
          disabled={!!busy || code.trim().length !== 4}
          onPress={confirm}
          style={styles.flex}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  refundCol: { alignItems: 'flex-end', gap: space.xs },
  bold: { fontWeight: '700' },
  mt8: { marginTop: space.sm },
  mt16: { marginTop: space.lg },
  mb8: { marginBottom: space.sm },
  label: { fontWeight: '600', marginBottom: space.sm, marginTop: space.xs },
  options: { gap: space.sm, marginBottom: space.md },
  buttonRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  segment: { flexDirection: 'row', padding: space.xs, borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
  segmentItem: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: radius.sm, paddingHorizontal: space.xs },
  segmentActive: { backgroundColor: colors.surface },
});
