import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { confirmAction, notify } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles } from '@/components/admin/AdminParts';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { getStrings, useT } from '@/lib/i18n';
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

/** Text for messages from handlers, read when they show. */
const ap = () => getStrings().adminPif;

/** "6 Dec" or "6 Dec 2026", in the app's language. */
function dayMonth(d: Date, withYear = false): string {
  const { dates } = getStrings();
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${dates.monthsShort[d.getMonth()]}${withYear ? ` ${d.getFullYear()}` : ''}`;
}

export default function AdminPif() {
  const t = useT();
  if (!FEATURES.payItForward) return <FeatureUnavailable title={t.adminPif.unavailableTitle} fallbackHref="/admin" />;
  return <AdminPifPanel />;
}

function AdminPifPanel() {
  const t = useT();
  const w = t.adminPif;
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
      if (refresh) setRefreshing(true);
      else setLoading(true);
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
      setError(errorMessage(e, ap().loadFailed));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const header = <ScreenHeader title={t.payItForward.title} subtitle={w.subtitle} fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro
        eyebrow={w.eyebrow}
        title={t.payItForward.title}
        subtitle={w.introSub}
      />

      {error || !summary ? (
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label={w.inHand} icon="wallet" tone="success" value={inr(summary.balance)} />
            <Stat label={w.onTheWay} icon="bicycle" tone="warning" value={inr(summary.committed)} />
          </View>

          <View style={[styles.segment, styles.mt16]}>
            {(
              [
                ['overview', w.donationsTab],
                ['people', w.householdsTab(people.filter((p) => p.status === 'active').length)],
                ['deliveries', w.deliveriesTab(deliveries.filter((d) => d.status === 'planned').length)],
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
  const w = useT().adminPif;
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const value = Number(amount);

  const record = async () => {
    setError(null);
    if (!Number.isFinite(value) || value <= 0) return setError(ap().amountMissing);
    if (reference.trim().length < 3) return setError(ap().referenceMissing);
    if (!(await confirmAction(ap().recordConfirm(inr(value), reference.trim()), ap().record))) return;
    setSaving(true);
    try {
      await adminRecordPifDonation(value, reference.trim(), note.trim());
      setAmount('');
      setReference('');
      setNote('');
      onChanged();
    } catch (e) {
      setError(errorMessage(e, ap().recordFailed));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SectionHeader title={w.ledger} />
      <Card>
        <Field label={w.donated} value={inr(summary.total_donated)} />
        <Field label={w.givenOut} value={inr(summary.total_given)} />
        <Field label={w.setAside} value={inr(summary.committed)} />
        <Field label={w.availableNew} value={inr(summary.balance)} />
      </Card>

      <SectionHeader title={w.recordTitle} />
      <Card>
        <TextField label={w.amountLabel} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" prefix="₹" />
        <TextField
          label={w.referenceLabel}
          value={reference}
          onChangeText={setReference}
          autoCapitalize="characters"
          hint={w.referenceHint}
        />
        <TextField label={w.noteLabel} value={note} onChangeText={setNote} placeholder={w.notePlaceholder} />
        {error ? (
          <AppText variant="caption" tone="danger" style={styles.mb8}>
            {error}
          </AppText>
        ) : null}
        <Button label={w.recordButton} icon="add" loading={saving} onPress={record} fullWidth />
      </Card>

      <SectionHeader title={w.recentDonations} />
      {donations.length === 0 ? (
        <SoftEmpty text={w.noDonations} />
      ) : (
        <Card padded={false}>
          {donations.map((d, index) => (
            <View key={d.id} style={[styles.listRow, index > 0 && styles.divider]}>
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{inr(d.amount)}</AppText>
                <AppText variant="caption" tone="muted">
                  {dayMonth(new Date(d.created_at), true)} ·{' '}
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
  const w = useT().adminPif;
  const [busy, setBusy] = useState(false);

  const refund = async () => {
    const ok = await confirmAction(ap().refundConfirm(orderId), ap().markRefunded);
    if (!ok) return;
    setBusy(true);
    try {
      await adminMarkPifGiftRefunded(orderId);
      onChanged();
    } catch (e) {
      notify(errorMessage(e, ap().refundFailed), ap().notRefunded);
    } finally {
      setBusy(false);
    }
  };

  return <Button label={w.markRefunded} variant="ghost" size="sm" loading={busy} onPress={refund} />;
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
  const t = useT();
  const w = t.adminPif;
  const categories = t.payItForward.categories as Record<string, string>;
  const docName = (value: string) => w.docTypes[value] ?? DOC_TYPES.find((d) => d.value === value)?.label ?? value;

  const today = kolkataToday();

  const save = async () => {
    if (!form) return;
    setError(null);
    const ward = form.ward.trim() ? Number(form.ward) : null;
    const members = Number(form.members) || 1;
    if (form.label.trim().length < 2) return setError(ap().labelMissing);
    if (ward !== null && (!Number.isInteger(ward) || ward < 1 || ward > 209)) return setError(ap().wardRange);
    if (!form.id && form.docNumber.replace(/[^A-Za-z0-9]/g, '').length < 4) {
      return setError(ap().docMissing);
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
      setError(errorMessage(e, ap().saveFailed));
    } finally {
      setSaving(false);
    }
  };

  const plan = async (p: PifBeneficiary, basket: PifBasket) => {
    if (!(await confirmAction(ap().planConfirm(basket.name, inr(basket.value), p.label), ap().plan))) return;
    setBusy(p.id + basket.id);
    try {
      const code = await adminCreatePifDistribution(p.id, basket.id, today);
      setPlanning(null);
      notify(ap().plannedBody(code, p.label), ap().plannedTitle);
      onChanged();
      onPlanned();
    } catch (e) {
      notify(errorMessage(e, ap().planFailed), ap().notPlanned);
    } finally {
      setBusy('');
    }
  };

  const setStatus = async (p: PifBeneficiary, status: 'active' | 'paused' | 'removed') => {
    if (!(await confirmAction(status === 'active' ? ap().reactivateConfirm(p.label) : status === 'paused' ? ap().pauseConfirm(p.label) : ap().removeConfirm(p.label)))) return;
    setBusy(p.id + status);
    try {
      await adminSetPifBeneficiaryStatus(p.id, status);
      onChanged();
    } catch (e) {
      notify(errorMessage(e, ap().updateFailed));
    } finally {
      setBusy('');
    }
  };

  if (form) {
    return (
      <>
        <SectionHeader title={form.id ? w.reverifyTitle : w.registerTitle} />
        <Card>
          <TextField
            label={w.privateLabel}
            value={form.label}
            onChangeText={(v) => setForm({ ...form, label: v })}
            hint={w.privateHint}
          />
          <AppText variant="caption" style={styles.label}>
            {w.category}
          </AppText>
          <View style={styles.options}>
            {(Object.keys(CATEGORY_LABEL) as PifCategory[]).map((c) => (
              <RadioOption key={c} title={categories[c] ?? CATEGORY_LABEL[c]} selected={form.category === c} onPress={() => setForm({ ...form, category: c })} />
            ))}
          </View>
          <AppText variant="caption" style={styles.label}>
            {w.docChecked}
          </AppText>
          <View style={styles.options}>
            {DOC_TYPES.filter((d) => d.category === null || d.category === form.category).map((d) => (
              <RadioOption key={d.value} title={docName(d.value)} selected={form.docType === d.value} onPress={() => setForm({ ...form, docType: d.value })} />
            ))}
          </View>
          <TextField
            label={form.id ? w.docNumberReverify : w.docNumber}
            value={form.docNumber}
            onChangeText={(v) => setForm({ ...form, docNumber: v })}
            autoCapitalize="characters"
            hint={w.docHint}
          />
          <TextField label={w.kmcWard} value={form.ward} onChangeText={(v) => setForm({ ...form, ward: v })} keyboardType="number-pad" />
          <TextField label={w.areaLabel} value={form.area} onChangeText={(v) => setForm({ ...form, area: v })} />
          <TextField label={w.contactLabel} value={form.contact} onChangeText={(v) => setForm({ ...form, contact: v })} keyboardType="phone-pad" />
          <TextField label={w.members} value={form.members} onChangeText={(v) => setForm({ ...form, members: v })} keyboardType="number-pad" />
          <TextField label={w.notesLabel} value={form.notes} onChangeText={(v) => setForm({ ...form, notes: v })} multiline textAlignVertical="top" />
          {error ? (
            <AppText variant="caption" tone="danger" style={styles.mb8}>
              {error}
            </AppText>
          ) : null}
          <View style={styles.buttonRow}>
            <Button label={w.cancel} variant="secondary" onPress={() => setForm(null)} style={styles.flex} />
            <Button label={w.save} loading={saving} onPress={save} style={styles.flex} />
          </View>
        </Card>
      </>
    );
  }

  return (
    <>
      <Button label={w.register} icon="person-add" fullWidth onPress={() => { setError(null); setForm({ ...emptyForm }); }} style={styles.mt16} />
      <View style={[adminStyles.list, styles.mt16]}>
        {people.length === 0 ? (
          <SoftEmpty text={w.noHouseholds} />
        ) : (
          people.map((p) => {
            const reviewDue = p.next_review_at < today;
            return (
              <Card key={p.id}>
                <View style={adminStyles.head}>
                  <View style={adminStyles.flex}>
                    <AppText variant="subheading">{p.label}</AppText>
                    <AppText variant="caption" tone="muted">
                      {categories[p.category] ?? CATEGORY_LABEL[p.category]} · {w.people(p.members)}
                      {p.ward_id ? t.events.ward(p.ward_id) : ''}
                    </AppText>
                  </View>
                  <AdminStatus status={reviewDue && p.status === 'active' ? 'review due' : p.status} />
                </View>
                <View style={adminStyles.divider} />
                <Field label={w.document} value={`${docName(p.doc_type)} ···${p.doc_last4 ?? ''}`} />
                <Field label={w.nextReview} value={dayMonth(new Date(`${p.next_review_at}T00:00:00`), true)} />
                <Field label={w.thisMonth} value={w.basketsOfTwo(p.delivered_this_month)} />
                {p.area ? <Field label={w.area} value={p.area} /> : null}
                {p.contact_phone ? <Field label={w.phone} value={p.contact_phone} /> : null}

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
                    <Button label={w.cancel} size="sm" variant="ghost" onPress={() => setPlanning(null)} />
                  </View>
                ) : (
                  <View style={adminStyles.actions}>
                    {p.status === 'active' && !reviewDue && p.delivered_this_month < 2 ? (
                      <Button label={w.planBasket} size="sm" icon="basket" onPress={() => setPlanning(p.id)} />
                    ) : null}
                    <Button
                      label={reviewDue ? w.reverify : w.edit}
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
                      <Button label={w.pause} size="sm" variant="ghost" disabled={!!busy} onPress={() => setStatus(p, 'paused')} />
                    ) : (
                      <Button label={w.reactivate} size="sm" variant="ghost" disabled={!!busy} onPress={() => setStatus(p, 'active')} />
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
  const w = useT().adminPif;

  return (
    <>
      <SectionHeader title={w.toDeliver} />
      {planned.length === 0 ? (
        <SoftEmpty text={w.nothingPlanned} />
      ) : (
        <View style={adminStyles.list}>
          {planned.map((d) => (
            <PlannedCard key={d.id} delivery={d} onChanged={onChanged} />
          ))}
        </View>
      )}

      <SectionHeader title={w.doneTitle} />
      {done.length === 0 ? (
        <SoftEmpty text={w.noDone} />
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
                  {dayMonth(new Date(d.delivered_at ?? d.created_at))}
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
  const t = useT();
  const w = t.adminPif;
  const categories = t.payItForward.categories as Record<string, string>;

  const confirm = async () => {
    setBusy('confirm');
    setError(null);
    try {
      await confirmPifDelivery(d.id, code.trim());
      onChanged();
    } catch (e) {
      setError(errorMessage(e, ap().confirmFailed));
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (!(await confirmAction(ap().cancelConfirm(d.basket_name, d.beneficiary_label), ap().cancelDelivery))) return;
    setBusy('cancel');
    try {
      await adminCancelPifDistribution(d.id);
      onChanged();
    } catch (e) {
      notify(errorMessage(e, ap().cancelFailed));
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
            {d.beneficiary_label} · {categories[d.category] ?? CATEGORY_LABEL[d.category]}
            {d.ward_id ? t.events.ward(d.ward_id) : ''}
          </AppText>
        </View>
        <AdminStatus status="planned" />
      </View>
      <View style={adminStyles.divider} />
      <Field label={w.plannedFor} value={dayMonth(new Date(`${d.planned_for}T00:00:00`))} />
      {d.area ? <Field label={w.area} value={d.area} /> : null}
      {d.contact_phone ? <Field label={w.phone} value={d.contact_phone} /> : null}
      <Field label={w.recipientCode} value={d.delivery_code} />
      <View style={styles.mt8}>
        <TextField
          label={w.codeLabel}
          value={code}
          onChangeText={setCode}
          keyboardType="number-pad"
          maxLength={4}
          error={error}
        />
      </View>
      <View style={styles.buttonRow}>
        <Button label={w.cancel} size="sm" variant="ghost" loading={busy === 'cancel'} disabled={!!busy} onPress={cancel} />
        <Button
          label={w.confirmDelivered}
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
