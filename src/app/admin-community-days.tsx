/**
 * Admin: Community Days. Add or change a date, see how many people claimed
 * the bonus, and send one reminder to every phone with notifications on.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirmAction, notify } from '@/components/admin/adminDialogs';
import { AdminIntro, Field, SoftEmpty } from '@/components/admin/AdminParts';
import { getStrings, useT } from '@/lib/i18n';
import {
  adminDeleteCommunityDay,
  adminListCommunityDays,
  adminSaveCommunityDay,
  adminSendCommunityDayReminder,
  shortDate,
  type AdminCommunityDay,
} from '@/services/communityDayService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, StatusPill, TextField, space } from '@/ui';

const acd = () => getStrings().adminCommunityDays;

type Form = { day: string; title: string; meetTime: string; meetNote: string; isNew: boolean };
const EMPTY: Form = { day: '', title: '', meetTime: '7:00 AM', meetNote: 'Meet at the main gate of every maidan.', isNew: true };

export default function AdminCommunityDays() {
  const w = useT().adminCommunityDays;
  const [rows, setRows] = useState<AdminCommunityDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [formError, setFormError] = useState('');
  const [working, setWorking] = useState('');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      setRows(await adminListCommunityDays());
    } catch (e) {
      setError(errorMessage(e, acd().loadFailed));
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
    const day = next.day.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return setFormError(acd().dateError);
    if (next.title.trim().length < 3) return setFormError(acd().titleError);
    try {
      setWorking('save');
      await adminSaveCommunityDay({ day, title: next.title.trim(), meetTime: next.meetTime.trim(), meetNote: next.meetNote.trim() });
      setForm(null);
      await load();
      notify(acd().saved);
    } catch (e) {
      setFormError(errorMessage(e, acd().saveFailed));
    } finally {
      setWorking('');
    }
  };

  const remind = async (row: AdminCommunityDay) => {
    if (!(await confirmAction(acd().remindConfirm(row.title), acd().remind))) return;
    try {
      setWorking(row.day);
      const sent = await adminSendCommunityDayReminder(row.day);
      await load();
      notify(acd().reminded(sent));
    } catch (e) {
      notify(errorMessage(e, acd().failed));
    } finally {
      setWorking('');
    }
  };

  const remove = async (row: AdminCommunityDay) => {
    if (!(await confirmAction(acd().deleteConfirm(row.title), acd().delete))) return;
    try {
      setWorking(row.day);
      await adminDeleteCommunityDay(row.day);
      await load();
    } catch (e) {
      notify(errorMessage(e, acd().failed));
    } finally {
      setWorking('');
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
        <AdminIntro eyebrow={w.eyebrow} title={form.isNew ? w.newTitle : w.editTitle} subtitle={w.formSub} />
        <Card>
          <TextField
            label={w.dayLabel}
            value={form.day}
            onChangeText={(v) => set({ day: v })}
            placeholder="2027-03-28"
            editable={form.isNew}
            hint={w.dayHint}
          />
          <TextField label={w.titleLabel} value={form.title} onChangeText={(v) => set({ title: v })} maxLength={80} placeholder="March Community Day" />
          <TextField label={w.timeLabel} value={form.meetTime} onChangeText={(v) => set({ meetTime: v })} maxLength={40} />
          <TextField label={w.noteLabel} value={form.meetNote} onChangeText={(v) => set({ meetNote: v })} maxLength={300} multiline />
          {formError ? <AppText tone="danger">{formError}</AppText> : null}
          <View style={styles.actions}>
            <Button label={w.save} loading={working === 'save'} onPress={() => save(form)} />
            <Button label={w.cancel} variant="ghost" onPress={() => setForm(null)} />
          </View>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <AdminIntro eyebrow={w.eyebrow} title={w.title} subtitle={w.intro} />
      <Button label={w.add} icon="add-circle" onPress={() => setForm(EMPTY)} />
      <View style={styles.mt}>
        {error ? (
          <Card>
            <ErrorState title={w.loadFailed} message={error} onRetry={load} />
          </Card>
        ) : rows.length === 0 ? (
          <SoftEmpty text={w.empty} />
        ) : (
          rows.map((r) => (
            <Card key={r.day} style={styles.card}>
              <View style={styles.between}>
                <AppText variant="bodyStrong">{r.title}</AppText>
                <StatusPill label={w.claims(r.claims)} tone={r.claims > 0 ? 'success' : 'neutral'} />
              </View>
              <Field label={w.dayLabel} value={`${shortDate(r.day)} (${r.day})`} icon="calendar" />
              <Field label={w.timeLabel} value={r.meetTime} icon="time" />
              {r.meetNote ? (
                <AppText variant="caption" tone="muted">
                  {r.meetNote}
                </AppText>
              ) : null}
              <AppText variant="caption" tone="muted">
                {r.remindedAt ? w.remindedAt(new Date(r.remindedAt).toLocaleString('en-IN')) : w.notReminded}
              </AppText>
              <View style={styles.actions}>
                <Button
                  label={w.edit}
                  size="sm"
                  variant="secondary"
                  disabled={!!working}
                  onPress={() => setForm({ day: r.day, title: r.title, meetTime: r.meetTime, meetNote: r.meetNote, isNew: false })}
                />
                {!r.remindedAt ? (
                  <Button label={w.remind} size="sm" icon="notifications" loading={working === r.day} disabled={!!working} onPress={() => remind(r)} />
                ) : null}
                <Button label={w.delete} size="sm" variant="ghost" disabled={!!working} onPress={() => remove(r)} />
              </View>
            </Card>
          ))
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  mt: { marginTop: space.lg },
  card: { gap: space.sm, marginBottom: space.md },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
});
