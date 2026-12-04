import React, { useCallback, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { confirmDestructive, showNotice } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import { SignedOutError } from '@/services/healthProfileService';
import {
  SLEEP_GUIDELINE,
  SleepEntry,
  SleepNight,
  deleteAllMySleep,
  deleteNight,
  formatDuration,
  kolkataClock,
  kolkataDate,
  listMySleep,
  minutesBetween,
  nightInstants,
  saveNight,
  shiftDate,
  sleepErrorMessage,
  summarise,
  validateNight,
} from '@/services/sleepLogService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  Stat,
  TextField,
  colors,
  radius,
  space,
  touch,
} from '@/ui';

/**
 * Sleep log and history (Milestone 3), kept on this phone only. One entry
 * per night: bedtime and wake-up time. Sleep quality comes from the daily
 * check-in. No scores or targets; the history shows the adult guideline with
 * its source.
 */

const CHART_NIGHTS = 14;
const CHART_HEIGHT = 120;
const CHART_MAX_HOURS = 12;
const DAYS_BACK = 7;

const QUALITY: Record<string, { label: string; tone: 'success' | 'muted' | 'warning' }> = {
  good: { label: 'Slept well', tone: 'success' },
  okay: { label: 'Slept okay', tone: 'muted' },
  'not-enough': { label: 'Not enough sleep', tone: 'warning' },
};

const dayLabel = (iso: string, today: string) => {
  if (iso === today) return 'Last night';
  if (iso === shiftDate(today, -1)) return 'Night before';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
};

const shortDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
};

const clock12 = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};

export default function SleepScreen() {
  if (!FEATURES.sleepLog) return <FeatureUnavailable title="Sleep" fallbackHref="/explore" />;
  return <Sleep />;
}

function Sleep() {
  const router = useRouter();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'signedOut'>('loading');
  const [nights, setNights] = useState<SleepNight[]>([]);
  const [today, setToday] = useState(kolkataDate());
  const [editing, setEditing] = useState<SleepNight | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  // Bumped after each save so the form starts again on the next free night.
  const [formVersion, setFormVersion] = useState(0);
  const scrollRef = useRef<ScrollView>(null);
  const formY = useRef(0);

  const startEdit = (n: SleepNight) => {
    setEditing(n);
    scrollRef.current?.scrollTo({ y: Math.max(0, formY.current - space.md), animated: true });
  };

  const load = useCallback(async () => {
    setToday(kolkataDate());
    try {
      setNights(await listMySleep());
      setStatus('ready');
    } catch (error) {
      if (error instanceof SignedOutError) {
        setStatus('signedOut');
        return;
      }
      console.log('Sleep load error:', error);
      setStatus('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const week = useMemo(() => summarise(nights, 7), [nights]);
  const month = useMemo(() => summarise(nights, 30), [nights]);

  const remove = (n: SleepNight) => {
    if (deletingId !== null) return;
    confirmDestructive({
      title: 'Delete this night?',
      message: `${dayLabel(n.woke_on, today)}: ${formatDuration(n.minutes)}. This can’t be undone.`,
      onConfirm: async () => {
        setDeletingId(n.id);
        try {
          await deleteNight(n.id);
          setNights((prev) => prev.filter((x) => x.id !== n.id));
          if (editing?.id === n.id) setEditing(null);
        } catch (error) {
          showNotice('Not deleted', sleepErrorMessage(error));
        } finally {
          setDeletingId(null);
        }
      },
    });
  };

  const removeAll = () =>
    confirmDestructive({
      title: 'Delete your whole sleep log?',
      message: 'Every night you logged on this phone will be removed. This can’t be undone.',
      confirmLabel: 'Delete all',
      onConfirm: async () => {
        try {
          await deleteAllMySleep();
          setNights([]);
          setEditing(null);
          setFormVersion((v) => v + 1);
        } catch (error) {
          showNotice('Not deleted', sleepErrorMessage(error));
        }
      },
    });

  const header = <ScreenHeader title="Sleep" subtitle="Log and history" fallbackHref="/explore" />;

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your sleep log…" />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title="Sign in to use the sleep log"
            message="Your sleep log is kept on this phone for your account only."
            actionLabel="Go to Health"
            onAction={() => router.replace('/explore')}
          />
        </Card>
      </Screen>
    );
  }

  if (status === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title="We couldn’t load your sleep log" onRetry={() => { setStatus('loading'); load(); }} />
        </Card>
      </Screen>
    );
  }

  const lastNight = nights.find((n) => n.woke_on === today) ?? null;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} header={header} onRefresh={load} scrollRef={scrollRef}>
        {/* Last night */}
        <Card variant="hero">
          <AppText variant="overline" tone="onDarkMuted">
            Last night
          </AppText>
          {lastNight ? (
            <>
              <AppText variant="metric" tone="onDark" style={[styles.tabular, styles.mt8]}>
                {formatDuration(lastNight.minutes)}
              </AppText>
              <AppText variant="caption" tone="onDarkMuted" style={styles.mt8}>
                {clock12(kolkataClock(lastNight.bedtime))} to {clock12(kolkataClock(lastNight.wake_time))}
                {lastNight.quality && QUALITY[lastNight.quality] ? ` · ${QUALITY[lastNight.quality].label} (check-in)` : ''}
              </AppText>
            </>
          ) : (
            <AppText variant="bodyStrong" tone="onDark" style={styles.mt8}>
              Not logged yet
            </AppText>
          )}
        </Card>

        {/* Log a night */}
        <View onLayout={(ev) => (formY.current = ev.nativeEvent.layout.y)} />
        <SectionHeader title={editing ? 'Change a night' : 'Log a night'} />
        <NightForm
          key={editing ? `edit-${editing.id}` : `new-${formVersion}`}
          today={today}
          nights={nights}
          editing={editing}
          onCancelEdit={() => setEditing(null)}
          onSaved={(entry) => {
            // Saved on the phone already: show it now, then refresh the
            // check-in answers in the background (that part needs the network).
            setNights((prev) => {
              const quality = prev.find((n) => n.woke_on === entry.woke_on)?.quality ?? null;
              const night: SleepNight = { ...entry, minutes: minutesBetween(entry.bedtime, entry.wake_time), quality };
              return [...prev.filter((n) => n.woke_on !== entry.woke_on), night].sort((a, b) =>
                b.woke_on.localeCompare(a.woke_on),
              );
            });
            setEditing(null);
            setFormVersion((v) => v + 1);
            void load();
          }}
        />

        {/* History */}
        <SectionHeader title="Last 14 nights" />
        {nights.length === 0 ? (
          <Card>
            <EmptyState icon="moon-outline" title="No nights logged yet" message="Log when you went to bed and woke up." />
          </Card>
        ) : (
          <>
            <SleepChart nights={nights} today={today} />
            <View style={[styles.statRow, styles.mt12]}>
              <Stat
                label="7-night average"
                value={week.averageMinutes === null ? '–' : formatDuration(week.averageMinutes)}
                icon="moon"
                tone="info"
              />
              <Stat
                label="7 h or more"
                value={week.nights ? `${week.sevenPlus} of ${week.nights}` : '–'}
                icon="checkmark-circle"
                tone="success"
              />
            </View>
            {month.nights >= 3 ? (
              <Card variant="muted" style={styles.mt12}>
                <AppText variant="caption" tone="muted">
                  Last 30 days: {month.nights} nights logged, average {formatDuration(month.averageMinutes ?? 0)}. Usual
                  bedtime about {clock12(month.typicalBedtime ?? '00:00')}, usual wake-up about{' '}
                  {clock12(month.typicalWake ?? '00:00')}.
                </AppText>
              </Card>
            ) : null}

            <SectionHeader title="Nights" />
            <Card padded={false}>
              {nights.map((n, i) => (
                <Pressable
                  key={n.id}
                  onPress={() => startEdit(n)}
                  accessibilityRole="button"
                  accessibilityHint="Change this night"
                  style={({ pressed }) => [styles.nightRow, i > 0 && styles.divider, pressed && styles.pressed]}
                >
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong">{dayLabel(n.woke_on, today)}</AppText>
                    <AppText variant="caption" tone="muted">
                      {clock12(kolkataClock(n.bedtime))} to {clock12(kolkataClock(n.wake_time))}
                      {n.quality && QUALITY[n.quality] ? ` · ${QUALITY[n.quality].label}` : ''}
                    </AppText>
                  </View>
                  <AppText variant="bodyStrong" style={styles.tabular}>
                    {formatDuration(n.minutes)}
                  </AppText>
                  <Pressable
                    onPress={() => remove(n)}
                    disabled={deletingId !== null}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${dayLabel(n.woke_on, today)}`}
                    hitSlop={4}
                    style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                  >
                    <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
                  </Pressable>
                </Pressable>
              ))}
            </Card>
            <AppText variant="caption" tone="subtle" style={styles.mt8}>
              Tap a night to change it.
            </AppText>
          </>
        )}

        {/* Guideline */}
        <Card variant="outline" style={styles.mt16}>
          <AppText variant="caption" tone="muted">
            {SLEEP_GUIDELINE.text} Needs vary from person to person; talk to a doctor if you often sleep badly or feel
            very tired in the day.
          </AppText>
          <Pressable onPress={() => Linking.openURL(SLEEP_GUIDELINE.url)} accessibilityRole="link" style={styles.mt8}>
            <AppText variant="caption" tone="primary">
              Source: AASM and Sleep Research Society, 2015
            </AppText>
          </Pressable>
        </Card>

        <AppText variant="caption" tone="subtle" style={styles.mt16}>
          Your sleep log is kept on this phone for your account. It is not uploaded or backed up, and it won’t move to
          a new phone.
        </AppText>
        {nights.length > 0 ? (
          <Button label="Delete my sleep log" variant="ghost" size="sm" icon="trash-outline" onPress={removeAll} style={styles.mt8} />
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

/* Chart ---------------------------------------------------------------- */

function SleepChart({ nights, today }: { nights: SleepNight[]; today: string }) {
  const byDay = new Map(nights.map((n) => [n.woke_on, n]));
  const days = Array.from({ length: CHART_NIGHTS }, (_, i) => shiftDate(today, i - (CHART_NIGHTS - 1)));
  const maxHours = Math.max(CHART_MAX_HOURS, ...nights.map((n) => Math.ceil(n.minutes / 60)));
  const guide = (7 / maxHours) * CHART_HEIGHT;
  return (
    <Card>
      <View style={styles.chartArea} accessible accessibilityLabel={chartDescription(days, byDay)}>
        <View style={[styles.guide, { bottom: guide }]} pointerEvents="none">
          <AppText variant="caption" tone="subtle" style={styles.guideLabel}>
            7 h
          </AppText>
        </View>
        {days.map((d) => {
          const n = byDay.get(d);
          const h = n ? Math.max(4, (n.minutes / 60 / maxHours) * CHART_HEIGHT) : 0;
          return (
            <View key={d} style={styles.barSlot}>
              {n ? (
                <View style={[styles.bar, { height: h }, n.minutes >= 7 * 60 ? styles.barFull : styles.barShort]} />
              ) : (
                <View style={styles.barEmpty} />
              )}
            </View>
          );
        })}
      </View>
      <View style={styles.chartDates}>
        <AppText variant="caption" tone="subtle">
          {shortDate(days[0])}
        </AppText>
        <AppText variant="caption" tone="subtle">
          Today
        </AppText>
      </View>
      <AppText variant="caption" tone="subtle" style={styles.mt8}>
        Hours slept each night. A dot means no entry.
      </AppText>
    </Card>
  );
}

function chartDescription(days: string[], byDay: Map<string, SleepNight>): string {
  const logged = days.filter((d) => byDay.has(d));
  if (logged.length === 0) return 'No nights logged in the last 14 days.';
  return `Hours slept, last 14 days: ${logged.map((d) => `${shortDate(d)} ${formatDuration(byDay.get(d)!.minutes)}`).join(', ')}.`;
}

/* Form ----------------------------------------------------------------- */

function NightForm({
  today,
  nights,
  editing,
  onCancelEdit,
  onSaved,
}: {
  today: string;
  nights: SleepNight[];
  editing: SleepNight | null;
  onCancelEdit: () => void;
  onSaved: (entry: SleepEntry) => void;
}) {
  const logged = new Set(nights.map((n) => n.woke_on));
  const firstFree = Array.from({ length: DAYS_BACK }, (_, i) => shiftDate(today, -i)).find((d) => !logged.has(d)) ?? today;
  // Start from the most recent night's times: most people keep similar hours.
  const template = editing ?? nights[0] ?? null;
  const [wokeOn, setWokeOn] = useState(editing?.woke_on ?? firstFree);
  const [bed, setBed] = useState(template ? kolkataClock(template.bedtime) : '23:00');
  const [wake, setWake] = useState(template ? kolkataClock(template.wake_time) : '07:00');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const replacing = !editing && logged.has(wokeOn);
  const preview = (() => {
    if (validateNight(wokeOn, bed, wake)) return null;
    const t = nightInstants(wokeOn, bed, wake)!;
    return minutesBetween(t.bedtime, t.wake_time);
  })();

  const save = async () => {
    const problem = validateNight(wokeOn, bed, wake);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      onSaved(await saveNight(wokeOn, bed, wake));
    } catch (e) {
      setError(sleepErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      {editing ? (
        <AppText variant="bodyStrong" style={styles.mb12}>
          {dayLabel(editing.woke_on, today)}
        </AppText>
      ) : (
        <>
          <AppText variant="caption" style={styles.label}>
            Which night
          </AppText>
          <View style={[styles.chips, styles.mb12]}>
            {Array.from({ length: DAYS_BACK }, (_, i) => shiftDate(today, -i)).map((d) => (
              <Chip key={d} label={dayLabel(d, today)} selected={wokeOn === d} done={logged.has(d)} onPress={() => setWokeOn(d)} />
            ))}
          </View>
        </>
      )}
      <View style={styles.timeRow}>
        <View style={styles.flex}>
          <TextField
            label="Went to bed"
            value={bed}
            onChangeText={(v) => {
              setBed(v);
              setError(null);
            }}
            placeholder="HH:MM"
            keyboardType="numbers-and-punctuation"
            maxLength={5}
          />
        </View>
        <View style={styles.flex}>
          <TextField
            label="Woke up"
            value={wake}
            onChangeText={(v) => {
              setWake(v);
              setError(null);
            }}
            placeholder="HH:MM"
            keyboardType="numbers-and-punctuation"
            maxLength={5}
          />
        </View>
      </View>
      <AppText variant="caption" tone="muted">
        24-hour times.{preview !== null ? ` That’s ${formatDuration(preview)}.` : ''}
        {replacing ? ' This replaces the entry you already have for that night.' : ''}
      </AppText>
      {error ? (
        <AppText variant="caption" tone="danger" style={styles.mt8}>
          {error}
        </AppText>
      ) : null}
      <View style={[styles.formButtons, styles.mt16]}>
        {editing ? <Button label="Cancel" variant="ghost" onPress={onCancelEdit} /> : null}
        <Button label={editing || replacing ? 'Save changes' : 'Save night'} icon="checkmark" loading={saving} onPress={save} />
      </View>
    </Card>
  );
}

function Chip({ label, selected, done, onPress }: { label: string; selected: boolean; done: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityHint={done ? 'Already logged' : undefined}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      {done ? <Ionicons name="checkmark-circle" size={16} color={selected ? colors.primary : colors.textMuted} /> : null}
      <AppText variant="caption" tone={selected ? 'primary' : 'muted'} style={styles.bold}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  label: { fontWeight: '700', color: colors.text, marginBottom: space.xs + 2 },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  mb12: { marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  statRow: { flexDirection: 'row', gap: space.sm },
  timeRow: { flexDirection: 'row', gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: touch.min,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  formButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
  chartArea: { height: CHART_HEIGHT, flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  barSlot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  bar: { width: '100%', borderTopLeftRadius: radius.sm, borderTopRightRadius: radius.sm },
  barFull: { backgroundColor: colors.primary },
  barShort: { backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.primary },
  barEmpty: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.border },
  guide: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: colors.textMuted },
  guideLabel: { position: 'absolute', left: 0, top: -18 },
  chartDates: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xs },
  nightRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.lg, paddingVertical: space.md, minHeight: touch.min },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { opacity: 0.7 },
  iconButton: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
});
