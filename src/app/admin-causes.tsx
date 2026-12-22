/**
 * Admin: Walk for a cause. Add a sponsor's campaign (rate per km, budget,
 * dates) and read the kilometres and amount raised to report to the sponsor.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { notify } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles } from '@/components/admin/AdminParts';
import { getStrings, useT } from '@/lib/i18n';
import { adminSaveCause, listCauses, rupees, type CauseCampaign } from '@/services/causeService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, TextField, space } from '@/ui';

const ac = () => getStrings().adminCauses;

type Form = {
  id: string | null;
  title: string;
  description: string;
  emoji: string;
  causePartner: string;
  sponsorName: string;
  rate: string;
  budget: string;
  startsOn: string;
  endsOn: string;
  active: boolean;
};

const EMPTY: Form = {
  id: null,
  title: '',
  description: '',
  emoji: '💚',
  causePartner: '',
  sponsorName: '',
  rate: '10',
  budget: '',
  startsOn: '',
  endsOn: '',
  active: true,
};

const fromCause = (c: CauseCampaign): Form => ({
  id: c.id,
  title: c.title,
  description: c.description,
  emoji: c.emoji,
  causePartner: c.causePartner,
  sponsorName: c.sponsorName,
  rate: String(c.rupeesPerKm),
  budget: String(c.budgetRupees),
  startsOn: c.startsOn,
  endsOn: c.endsOn,
  active: c.active,
});

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export default function AdminCauses() {
  const w = useT().adminCauses;
  const [causes, setCauses] = useState<CauseCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      setCauses(await listCauses(true));
    } catch (e) {
      setError(errorMessage(e, ac().loadFailed));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));

  const save = async (next: Form) => {
    setFormError('');
    const rate = Number(next.rate.trim());
    const budget = Number(next.budget.trim());
    if (!Number.isFinite(rate) || rate <= 0 || rate > 1000) return setFormError(ac().rateError);
    if (!Number.isInteger(budget) || budget <= 0) return setFormError(ac().budgetError);
    if (!isDate(next.startsOn.trim()) || !isDate(next.endsOn.trim()) || next.endsOn.trim() < next.startsOn.trim()) {
      return setFormError(ac().dateError);
    }
    try {
      setSaving(true);
      await adminSaveCause(next.id, {
        title: next.title,
        description: next.description,
        emoji: next.emoji,
        causePartner: next.causePartner,
        sponsorName: next.sponsorName,
        rupeesPerKm: rate,
        budgetRupees: budget,
        startsOn: next.startsOn.trim(),
        endsOn: next.endsOn.trim(),
        active: next.active,
      });
      setForm(null);
      await load();
      notify(ac().saved);
    } catch (e) {
      setFormError(errorMessage(e, ac().saveFailed));
    } finally {
      setSaving(false);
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

  if (form) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <AdminIntro eyebrow={w.eyebrow} title={form.id ? w.editTitle : w.newTitle} subtitle={w.formSub} />
        <Card>
          <TextField label={w.titleLabel} value={form.title} onChangeText={(v) => set({ title: v })} maxLength={80} placeholder="Free eye checks for elders" />
          <TextField label={w.partnerLabel} value={form.causePartner} onChangeText={(v) => set({ causePartner: v })} maxLength={80} placeholder={w.partnerPlaceholder} />
          <TextField label={w.sponsorLabel} value={form.sponsorName} onChangeText={(v) => set({ sponsorName: v })} maxLength={80} />
          <TextField label={w.detailsLabel} value={form.description} onChangeText={(v) => set({ description: v })} maxLength={400} multiline />
          <View style={styles.pair}>
            <View style={adminStyles.flex}>
              <TextField label={w.rateLabel} value={form.rate} onChangeText={(v) => set({ rate: v })} keyboardType="decimal-pad" maxLength={7} />
            </View>
            <View style={adminStyles.flex}>
              <TextField label={w.budgetLabel} value={form.budget} onChangeText={(v) => set({ budget: v })} keyboardType="number-pad" maxLength={9} placeholder="50000" />
            </View>
          </View>
          <View style={styles.pair}>
            <View style={adminStyles.flex}>
              <TextField label={w.startsLabel} value={form.startsOn} onChangeText={(v) => set({ startsOn: v })} maxLength={10} placeholder="2027-01-24" />
            </View>
            <View style={adminStyles.flex}>
              <TextField label={w.endsLabel} value={form.endsOn} onChangeText={(v) => set({ endsOn: v })} maxLength={10} placeholder="2027-02-21" />
            </View>
          </View>
          <TextField label={w.emojiLabel} value={form.emoji} onChangeText={(v) => set({ emoji: v })} maxLength={4} />
          {formError ? (
            <AppText variant="caption" tone="danger" style={styles.mt8}>
              {formError}
            </AppText>
          ) : null}
          <View style={adminStyles.actions}>
            <Button label={w.save} icon="checkmark" loading={saving} onPress={() => save(form)} />
            <Button label={w.back} variant="secondary" disabled={saving} onPress={() => { setForm(null); setFormError(''); }} />
          </View>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <AdminIntro eyebrow={w.eyebrow} title={w.title} subtitle={w.introSub} />
      {error ? (
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={load} />
        </Card>
      ) : (
        <>
          <Button label={w.newCause} icon="add" fullWidth onPress={() => setForm({ ...EMPTY })} />
          <View style={[adminStyles.list, styles.mt16]}>
            {causes.length === 0 ? (
              <SoftEmpty text={w.none} />
            ) : (
              causes.map((c) => (
                <Card key={c.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">
                        {c.emoji} {c.title}
                      </AppText>
                      <AppText variant="caption" tone="muted">
                        {c.sponsorName} → {c.causePartner}
                      </AppText>
                    </View>
                    <AdminStatus status={c.active ? 'active' : 'paused'} />
                  </View>
                  <View style={adminStyles.divider} />
                  <Field label={w.raisedLabel} value={`${rupees(c.raisedRupees)} / ${rupees(c.budgetRupees)}`} />
                  <Field label={w.kmLabel} value={c.totalKm.toLocaleString('en-IN')} />
                  <Field label={w.supportersLabel} value={String(c.supporters)} />
                  <Field label={w.datesLabel} value={`${c.startsOn} – ${c.endsOn}`} />
                  <View style={adminStyles.actions}>
                    <Button label={w.edit} size="sm" variant="secondary" icon="create-outline" disabled={saving} onPress={() => setForm(fromCause(c))} />
                    <Button
                      label={c.active ? w.pause : w.resume}
                      size="sm"
                      variant={c.active ? 'danger' : 'primary'}
                      disabled={saving}
                      onPress={() => save({ ...fromCause(c), active: !c.active })}
                    />
                  </View>
                </Card>
              ))
            )}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  mt8: { marginTop: space.sm },
  mt16: { marginTop: space.lg },
  pair: { flexDirection: 'row', gap: space.md },
});
