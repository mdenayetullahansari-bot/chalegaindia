/**
 * Admin: local partner rewards. Add a shop's offer, set its points, stock and
 * end date, and see how many codes were given and used.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { notify } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles } from '@/components/admin/AdminParts';
import { getStrings, useT } from '@/lib/i18n';
import {
  adminListPartnerOffers,
  adminSavePartnerOffer,
  type PartnerOffer,
} from '@/services/partnerRewardsService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, Stat, TextField, space } from '@/ui';

const ap = () => getStrings().adminPartnerRewards;

type Form = {
  id: string | null;
  emoji: string;
  title: string;
  description: string;
  partnerName: string;
  partnerArea: string;
  cost: string;
  stock: string;
  validUntil: string;
  terms: string;
  active: boolean;
};

const EMPTY: Form = {
  id: null,
  emoji: '🎁',
  title: '',
  description: '',
  partnerName: '',
  partnerArea: '',
  cost: '',
  stock: '',
  validUntil: '',
  terms: '',
  active: true,
};

const fromOffer = (o: PartnerOffer): Form => ({
  id: o.id,
  emoji: o.emoji,
  title: o.title,
  description: o.description,
  partnerName: o.partnerName,
  partnerArea: o.partnerArea,
  cost: String(o.cost),
  stock: o.stock === null ? '' : String(o.stock),
  validUntil: o.validUntil ?? '',
  terms: o.terms,
  active: o.active,
});

export default function AdminPartnerRewards() {
  const w = useT().adminPartnerRewards;
  const [offers, setOffers] = useState<PartnerOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [formError, setFormError] = useState('');

  const load = useCallback(async (refresh = false) => {
    try {
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError('');
      setOffers(await adminListPartnerOffers());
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

  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));

  const save = async (next: Form) => {
    setFormError('');
    const cost = Number(next.cost.trim());
    if (!Number.isInteger(cost) || cost < 1) return setFormError(ap().costError);
    const stockText = next.stock.trim();
    if (stockText && !/^\d+$/.test(stockText)) return setFormError(ap().stockError);
    const until = next.validUntil.trim();
    if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return setFormError(ap().dateError);
    try {
      setSaving(true);
      await adminSavePartnerOffer(next.id, {
        title: next.title,
        description: next.description,
        partnerName: next.partnerName,
        partnerArea: next.partnerArea,
        cost,
        stock: stockText ? Number(stockText) : null,
        validUntil: until || null,
        terms: next.terms,
        emoji: next.emoji,
        active: next.active,
      });
      setForm(null);
      await load(true);
      notify(next.id ? ap().updated : ap().published);
    } catch (e) {
      setFormError(errorMessage(e, ap().saveFailed));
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
          <TextField label={w.partnerLabel} value={form.partnerName} onChangeText={(v) => set({ partnerName: v })} maxLength={80} placeholder={w.partnerPlaceholder} />
          <TextField label={w.areaLabel} value={form.partnerArea} onChangeText={(v) => set({ partnerArea: v })} maxLength={80} placeholder={w.areaPlaceholder} />
          <TextField label={w.titleLabel} value={form.title} onChangeText={(v) => set({ title: v })} maxLength={80} placeholder={w.titlePlaceholder} />
          <TextField label={w.detailsLabel} value={form.description} onChangeText={(v) => set({ description: v })} maxLength={300} multiline />
          <View style={styles.pair}>
            <View style={adminStyles.flex}>
              <TextField label={w.costLabel} value={form.cost} onChangeText={(v) => set({ cost: v })} keyboardType="number-pad" maxLength={6} placeholder="300" />
            </View>
            <View style={adminStyles.flex}>
              <TextField label={w.stockLabel} value={form.stock} onChangeText={(v) => set({ stock: v })} keyboardType="number-pad" maxLength={5} placeholder={w.noLimit} />
            </View>
          </View>
          <View style={styles.pair}>
            <View style={adminStyles.flex}>
              <TextField label={w.untilLabel} value={form.validUntil} onChangeText={(v) => set({ validUntil: v })} maxLength={10} placeholder="2027-02-21" />
            </View>
            <View style={adminStyles.flex}>
              <TextField label={w.emojiLabel} value={form.emoji} onChangeText={(v) => set({ emoji: v })} maxLength={4} />
            </View>
          </View>
          <TextField label={w.termsLabel} value={form.terms} onChangeText={(v) => set({ terms: v })} maxLength={300} multiline placeholder={w.termsPlaceholder} />
          {formError ? (
            <AppText variant="caption" tone="danger" style={styles.mt8}>
              {formError}
            </AppText>
          ) : null}
          <View style={adminStyles.actions}>
            <Button label={form.id ? w.saveChanges : w.publish} icon="checkmark" loading={saving} onPress={() => save(form)} />
            <Button label={w.back} variant="secondary" disabled={saving} onPress={() => { setForm(null); setFormError(''); }} />
          </View>
        </Card>
      </Screen>
    );
  }

  const live = offers.filter((o) => o.active);

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro eyebrow={w.eyebrow} title={w.title} subtitle={w.introSub} />
      {error ? (
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label={w.liveOffers} icon="gift" tone="points" value={String(live.length)} />
            <Stat label={w.codesUsed} icon="checkmark-done" tone="success" value={String(offers.reduce((n, o) => n + o.used, 0))} />
          </View>
          <Button label={w.newOffer} icon="add" fullWidth onPress={() => setForm({ ...EMPTY })} style={styles.mt16} />
          <View style={[adminStyles.list, styles.mt16]}>
            {offers.length === 0 ? (
              <SoftEmpty text={w.none} />
            ) : (
              offers.map((o) => (
                <Card key={o.id}>
                  <View style={adminStyles.head}>
                    <View style={adminStyles.flex}>
                      <AppText variant="subheading">
                        {o.emoji} {o.title}
                      </AppText>
                      <AppText variant="caption" tone="muted">
                        {o.partnerArea ? `${o.partnerName}, ${o.partnerArea}` : o.partnerName}
                      </AppText>
                    </View>
                    <AdminStatus status={o.active ? 'active' : 'paused'} />
                  </View>
                  <View style={adminStyles.divider} />
                  <Field label={w.costLabel} value={o.cost.toLocaleString('en-IN')} />
                  <Field label={w.codesGiven} value={o.stock === null ? String(o.redeemed) : `${o.redeemed} / ${o.stock}`} />
                  <Field label={w.codesUsed} value={String(o.used)} />
                  <Field label={w.untilLabel} value={o.validUntil ?? w.noEnd} />
                  <View style={adminStyles.actions}>
                    <Button label={w.edit} size="sm" variant="secondary" icon="create-outline" disabled={saving} onPress={() => setForm(fromOffer(o))} />
                    <Button
                      label={o.active ? w.pause : w.resume}
                      size="sm"
                      variant={o.active ? 'danger' : 'primary'}
                      disabled={saving}
                      onPress={() => save({ ...fromOffer(o), active: !o.active })}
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
