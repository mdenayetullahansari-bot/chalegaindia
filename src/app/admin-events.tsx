import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { notify, promptText } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles } from '@/components/admin/AdminParts';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { getStrings, useT } from '@/lib/i18n';
import {
  CommunityEvent,
  EVENT_CATEGORIES,
  EventCategory,
  adminCancelEvent,
  adminListEvents,
  adminSaveEvent,
  categoryInfo,
  kolkataParts,
  toInstants,
} from '@/services/eventsService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, Stat, TextField, colors, radius, space } from '@/ui';

/** Text for messages from handlers, read when they show. */
const ae = () => getStrings().adminEvents;

/** "Sat, 6 Dec · 7:00 am – 8:30 am", in Kolkata time, in the app's language. */
function whenText(startsAt: string, endsAt: string): string {
  const { dates } = getStrings();
  const s = kolkataParts(startsAt);
  const [y, m, d] = s.date.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const time = (iso: string) => {
    const [h, min] = kolkataParts(iso).time.split(':').map(Number);
    return dates.time(h % 24, min);
  };
  return `${dates.weekdaysShort[weekday]}, ${d} ${dates.monthsShort[m - 1]} · ${time(startsAt)} – ${time(endsAt)}`;
}

export default function AdminEvents() {
  const t = useT();
  if (!FEATURES.communityEvents) return <FeatureUnavailable title={t.adminEvents.unavailableTitle} fallbackHref="/admin" />;
  return <AdminEventsPanel />;
}

type Form = {
  id: string | null;
  title: string;
  category: EventCategory;
  date: string;
  start: string;
  end: string;
  venue: string;
  address: string;
  ward: string;
  organiser: string;
  capacity: string;
  description: string;
};

const EMPTY: Form = {
  id: null,
  title: '',
  category: 'health_camp',
  date: '',
  start: '',
  end: '',
  venue: '',
  address: '',
  ward: '',
  organiser: '',
  capacity: '',
  description: '',
};

const fromEvent = (e: CommunityEvent): Form => {
  const s = kolkataParts(e.startsAt);
  return {
    id: e.id,
    title: e.title,
    category: e.category,
    date: s.date,
    start: s.time,
    end: kolkataParts(e.endsAt).time,
    venue: e.venue,
    address: e.address,
    ward: e.wardId ? String(e.wardId) : '',
    organiser: e.organiser,
    capacity: e.capacity ? String(e.capacity) : '',
    description: e.description,
  };
};

const wholeOrNull = (s: string): number | null | 'bad' => {
  const t = s.trim();
  if (!t) return null;
  return /^\d+$/.test(t) ? Number(t) : 'bad';
};

function AdminEventsPanel() {
  const tr = useT();
  const w = tr.adminEvents;
  const categories = tr.events.categories as Record<string, string>;
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [formError, setFormError] = useState('');

  const load = useCallback(async (refresh = false) => {
    try {
      if (refresh) setRefreshing(true);
      else setLoading(true);
      setError('');
      setEvents(await adminListEvents());
    } catch (e) {
      setError(errorMessage(e, ae().loadFailed));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));

  const save = async () => {
    if (!form) return;
    setFormError('');
    const times = toInstants(form.date.trim(), form.start.trim(), form.end.trim());
    if (typeof times === 'string') return setFormError(ae().timeErrors[times] ?? times);
    const ward = wholeOrNull(form.ward);
    const capacity = wholeOrNull(form.capacity);
    if (ward === 'bad') return setFormError(ae().wardNumber);
    if (capacity === 'bad') return setFormError(ae().capacityNumber);
    try {
      setWorking('save');
      await adminSaveEvent(form.id, {
        title: form.title,
        description: form.description,
        category: form.category,
        startsAt: times.startsAt,
        endsAt: times.endsAt,
        venue: form.venue,
        address: form.address,
        wardId: ward,
        organiser: form.organiser,
        capacity,
      });
      setForm(null);
      await load(true);
      notify(form.id ? ae().updated : ae().published);
    } catch (e) {
      setFormError(errorMessage(e, ae().saveFailed));
    } finally {
      setWorking('');
    }
  };

  const cancel = async (e: CommunityEvent) => {
    const note = await promptText(ae().cancelPrompt(e.title, e.going));
    if (note === null) return;
    try {
      setWorking(e.id);
      await adminCancelEvent(e.id, note);
      await load(true);
    } catch (err) {
      notify(errorMessage(err, ae().cancelFailed));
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
        <AdminIntro eyebrow={w.eyebrow} title={form.id ? w.editTitle : w.newTitle} subtitle={w.formSub} />
        <Card>
          <TextField label={w.titleLabel} value={form.title} onChangeText={(t) => set({ title: t })} maxLength={80} placeholder={w.titlePlaceholder} />
          <AppText variant="caption" style={styles.mt8}>
            {w.type}
          </AppText>
          <View style={styles.chips}>
            {EVENT_CATEGORIES.map((c) => {
              const on = form.category === c.key;
              return (
                <Pressable
                  key={c.key}
                  onPress={() => set({ category: c.key })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <AppText variant="caption" tone={on ? 'primary' : 'muted'}>
                    {categories[c.key] ?? c.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <TextField label={w.dateLabel} value={form.date} onChangeText={(t) => set({ date: t })} maxLength={10} placeholder="2026-12-13" />
          <View style={styles.pair}>
            <View style={adminStyles.flex}>
              <TextField label={w.startsLabel} value={form.start} onChangeText={(t) => set({ start: t })} maxLength={5} placeholder="07:00" />
            </View>
            <View style={adminStyles.flex}>
              <TextField label={w.endsLabel} value={form.end} onChangeText={(t) => set({ end: t })} maxLength={5} placeholder="09:00" />
            </View>
          </View>
          <TextField label={w.venue} value={form.venue} onChangeText={(t) => set({ venue: t })} maxLength={120} placeholder={w.venuePlaceholder} />
          <TextField label={w.addressLabel} value={form.address} onChangeText={(t) => set({ address: t })} maxLength={200} />
          <View style={styles.pair}>
            <View style={adminStyles.flex}>
              <TextField label={w.wardLabel} value={form.ward} onChangeText={(t) => set({ ward: t })} keyboardType="number-pad" maxLength={3} />
            </View>
            <View style={adminStyles.flex}>
              <TextField label={w.placesLabel} value={form.capacity} onChangeText={(t) => set({ capacity: t })} keyboardType="number-pad" maxLength={5} placeholder={w.noLimit} />
            </View>
          </View>
          <TextField label={w.organiser} value={form.organiser} onChangeText={(t) => set({ organiser: t })} maxLength={80} placeholder={w.organiserPlaceholder} />
          <TextField
            label={w.detailsLabel}
            value={form.description}
            onChangeText={(t) => set({ description: t })}
            maxLength={600}
            multiline
            placeholder={w.detailsPlaceholder}
          />
          {formError ? (
            <AppText variant="caption" tone="danger" style={styles.mt8}>
              {formError}
            </AppText>
          ) : null}
          <View style={adminStyles.actions}>
            <Button label={form.id ? w.saveChanges : w.publish} icon="checkmark" loading={working === 'save'} onPress={save} />
            <Button label={w.back} variant="secondary" disabled={working === 'save'} onPress={() => { setForm(null); setFormError(''); }} />
          </View>
        </Card>
      </Screen>
    );
  }

  const now = Date.now();
  const upcoming = events.filter((e) => e.status === 'published' && new Date(e.endsAt).getTime() > now);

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
            <Stat label={w.upcoming} icon="calendar" tone="primary" value={String(upcoming.length)} />
            <Stat label={w.peopleGoing} icon="people" tone="success" value={String(upcoming.reduce((s, e) => s + e.going, 0))} />
          </View>
          <Button label={w.newEvent} icon="add" fullWidth onPress={() => setForm({ ...EMPTY })} style={styles.mt16} />
          <View style={[adminStyles.list, styles.mt16]}>
            {events.length === 0 ? (
              <SoftEmpty text={w.none} />
            ) : (
              events.map((e) => {
                const ended = new Date(e.endsAt).getTime() <= now;
                return (
                  <Card key={e.id}>
                    <View style={adminStyles.head}>
                      <View style={adminStyles.flex}>
                        <AppText variant="subheading">{e.title}</AppText>
                        <AppText variant="caption" tone="muted">
                          {categories[e.category] ?? categoryInfo(e.category).label} · {whenText(e.startsAt, e.endsAt)}
                        </AppText>
                      </View>
                      <AdminStatus status={ended && e.status === 'published' ? 'completed' : e.status} />
                    </View>
                    <View style={adminStyles.divider} />
                    <Field label={w.venue} value={`${e.venue}${e.address ? `, ${e.address}` : ''}`} />
                    <Field label={w.ward} value={e.wardId ? String(e.wardId) : w.notSet} />
                    <Field label={w.organiser} value={e.organiser} />
                    <Field label={w.going} value={w.goingOf(e.going, e.capacity)} />
                    {e.cancelNote ? <Field label={w.cancelledBecause} value={e.cancelNote} /> : null}
                    {e.status === 'published' && !ended ? (
                      <View style={adminStyles.actions}>
                        <Button label={w.edit} size="sm" variant="secondary" icon="create-outline" disabled={!!working} onPress={() => setForm(fromEvent(e))} />
                        <Button label={w.cancelEvent} size="sm" variant="danger" disabled={!!working} loading={working === e.id} onPress={() => cancel(e)} />
                      </View>
                    ) : null}
                  </Card>
                );
              })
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs, marginBottom: space.md },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
});
