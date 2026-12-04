import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { notify, promptText } from '@/components/admin/adminDialogs';
import { AdminIntro, AdminStatus, Field, SoftEmpty, adminStyles } from '@/components/admin/AdminParts';
import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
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
  whenLabel,
} from '@/services/eventsService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, Stat, TextField, colors, radius, space } from '@/ui';

export default function AdminEvents() {
  if (!FEATURES.communityEvents) return <FeatureUnavailable title="Events admin" fallbackHref="/admin" />;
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
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [formError, setFormError] = useState('');

  const load = useCallback(async (refresh = false) => {
    try {
      refresh ? setRefreshing(true) : setLoading(true);
      setError('');
      setEvents(await adminListEvents());
    } catch (e) {
      setError(errorMessage(e, 'Could not load events.'));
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
    if (typeof times === 'string') return setFormError(times);
    const ward = wholeOrNull(form.ward);
    const capacity = wholeOrNull(form.capacity);
    if (ward === 'bad') return setFormError('Ward must be a number, or empty.');
    if (capacity === 'bad') return setFormError('Capacity must be a number, or empty for no limit.');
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
      notify(form.id ? 'Event updated.' : 'Event published.');
    } catch (e) {
      setFormError(errorMessage(e, 'Could not save the event.'));
    } finally {
      setWorking('');
    }
  };

  const cancel = async (e: CommunityEvent) => {
    const note = await promptText(`Cancel “${e.title}”? Add a short reason for the ${e.going} people going (optional).`);
    if (note === null) return;
    try {
      setWorking(e.id);
      await adminCancelEvent(e.id, note);
      await load(true);
    } catch (err) {
      notify(errorMessage(err, 'Could not cancel the event.'));
    } finally {
      setWorking('');
    }
  };

  const header = <ScreenHeader title="Community events" subtitle="Admin" fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading events…" />
      </Screen>
    );
  }

  if (form) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <AdminIntro eyebrow="Community" title={form.id ? 'Edit event' : 'New event'} subtitle="Free events only. Times are Kolkata time." />
        <Card>
          <TextField label="Title" value={form.title} onChangeText={(t) => set({ title: t })} maxLength={80} placeholder="e.g. Free BP and sugar check" />
          <AppText variant="caption" style={styles.mt8}>
            Type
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
                    {c.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <TextField label="Date (YYYY-MM-DD)" value={form.date} onChangeText={(t) => set({ date: t })} maxLength={10} placeholder="2026-12-13" />
          <View style={styles.pair}>
            <View style={adminStyles.flex}>
              <TextField label="Starts (HH:MM)" value={form.start} onChangeText={(t) => set({ start: t })} maxLength={5} placeholder="07:00" />
            </View>
            <View style={adminStyles.flex}>
              <TextField label="Ends (HH:MM)" value={form.end} onChangeText={(t) => set({ end: t })} maxLength={5} placeholder="09:00" />
            </View>
          </View>
          <TextField label="Venue" value={form.venue} onChangeText={(t) => set({ venue: t })} maxLength={120} placeholder="e.g. Ward 58 office, ground floor" />
          <TextField label="Address (optional)" value={form.address} onChangeText={(t) => set({ address: t })} maxLength={200} />
          <View style={styles.pair}>
            <View style={adminStyles.flex}>
              <TextField label="Ward (optional)" value={form.ward} onChangeText={(t) => set({ ward: t })} keyboardType="number-pad" maxLength={3} />
            </View>
            <View style={adminStyles.flex}>
              <TextField label="Places (optional)" value={form.capacity} onChangeText={(t) => set({ capacity: t })} keyboardType="number-pad" maxLength={5} placeholder="No limit" />
            </View>
          </View>
          <TextField label="Organiser" value={form.organiser} onChangeText={(t) => set({ organiser: t })} maxLength={80} placeholder="e.g. Chalega team with KMC" />
          <TextField
            label="Details (optional)"
            value={form.description}
            onChangeText={(t) => set({ description: t })}
            maxLength={600}
            multiline
            placeholder="What to bring, who it's for"
          />
          {formError ? (
            <AppText variant="caption" tone="danger" style={styles.mt8}>
              {formError}
            </AppText>
          ) : null}
          <View style={adminStyles.actions}>
            <Button label={form.id ? 'Save changes' : 'Publish event'} icon="checkmark" loading={working === 'save'} onPress={save} />
            <Button label="Back" variant="secondary" disabled={working === 'save'} onPress={() => { setForm(null); setFormError(''); }} />
          </View>
        </Card>
      </Screen>
    );
  }

  const now = Date.now();
  const upcoming = events.filter((e) => e.status === 'published' && new Date(e.endsAt).getTime() > now);

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={refreshing} onRefresh={() => load(true)}>
      <AdminIntro eyebrow="Community" title="Community events" subtitle="Publish free health camps, walks, yoga and talks. People see the count going, never names." />
      {error ? (
        <Card>
          <ErrorState title="Couldn’t load events" message={error} onRetry={() => load()} />
        </Card>
      ) : (
        <>
          <View style={adminStyles.statRow}>
            <Stat label="Upcoming" icon="calendar" tone="primary" value={String(upcoming.length)} />
            <Stat label="People going" icon="people" tone="success" value={String(upcoming.reduce((s, e) => s + e.going, 0))} />
          </View>
          <Button label="New event" icon="add" fullWidth onPress={() => setForm({ ...EMPTY })} style={styles.mt16} />
          <View style={[adminStyles.list, styles.mt16]}>
            {events.length === 0 ? (
              <SoftEmpty text="No events yet." />
            ) : (
              events.map((e) => {
                const ended = new Date(e.endsAt).getTime() <= now;
                return (
                  <Card key={e.id}>
                    <View style={adminStyles.head}>
                      <View style={adminStyles.flex}>
                        <AppText variant="subheading">{e.title}</AppText>
                        <AppText variant="caption" tone="muted">
                          {categoryInfo(e.category).label} · {whenLabel(e.startsAt, e.endsAt)}
                        </AppText>
                      </View>
                      <AdminStatus status={ended && e.status === 'published' ? 'completed' : e.status} />
                    </View>
                    <View style={adminStyles.divider} />
                    <Field label="Venue" value={`${e.venue}${e.address ? `, ${e.address}` : ''}`} />
                    <Field label="Ward" value={e.wardId ? String(e.wardId) : 'Not set'} />
                    <Field label="Organiser" value={e.organiser} />
                    <Field label="Going" value={`${e.going}${e.capacity ? ` of ${e.capacity}` : ''}`} />
                    {e.cancelNote ? <Field label="Cancelled because" value={e.cancelNote} /> : null}
                    {e.status === 'published' && !ended ? (
                      <View style={adminStyles.actions}>
                        <Button label="Edit" size="sm" variant="secondary" icon="create-outline" disabled={!!working} onPress={() => setForm(fromEvent(e))} />
                        <Button label="Cancel event" size="sm" variant="danger" disabled={!!working} loading={working === e.id} onPress={() => cancel(e)} />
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
