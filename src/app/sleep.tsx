import React, { useCallback, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { confirmDestructive, showNotice } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import { useT } from '@/lib/i18n';
import type { Strings } from '@/lib/i18n/en';
import { SignedOutError } from '@/services/healthProfileService';
import {
  SLEEP_GUIDELINE,
  SleepEntry,
  SleepNight,
  deleteAllMySleep,
  deleteNight,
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

type T = Strings;

/** The check-in's stored sleep answer (English key) in the app language, or null. */
const qualityLabel = (q: string | null, t: T) => (q ? (t.sleep.quality[q] ?? null) : null);

/** "Mon, 7 Dec", or "Last night" / "Night before". */
const dayLabel = (iso: string, today: string, t: T) => {
  if (iso === today) return t.sleep.lastNight;
  if (iso === shiftDate(today, -1)) return t.sleep.nightBefore;
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${t.dates.weekdaysShort[dow]}, ${d} ${t.dates.monthsShort[m - 1]}`;
};

/** "7 Dec". */
const shortDate = (iso: string, t: T) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${t.dates.monthsShort[m - 1]}`;
};

/** "23:05" -> "11:05 pm". */
const clock12 = (hhmm: string, t: T) => {
  const [h, m] = hhmm.split(':').map(Number);
  return t.dates.time(h, m);
};

/** 452 -> "7 h 32 min". */
const duration = (minutes: number, t: T) => t.planAdvice.duration(Math.floor(minutes / 60), minutes % 60);

export default function SleepScreen() {
  const t = useT();
  if (!FEATURES.sleepLog) return <FeatureUnavailable title={t.sleep.title} fallbackHref="/explore" />;
  return <Sleep />;
}

function Sleep() {
  const router = useRouter();
  const t = useT();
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
      title: t.sleep.deleteNightTitle,
      message: t.sleep.deleteNightBody(dayLabel(n.woke_on, today, t), duration(n.minutes, t)),
      onConfirm: async () => {
        setDeletingId(n.id);
        try {
          await deleteNight(n.id);
          setNights((prev) => prev.filter((x) => x.id !== n.id));
          if (editing?.id === n.id) setEditing(null);
        } catch (error) {
          showNotice(t.sleep.notDeleted, sleepErrorMessage(error, t.sleep));
        } finally {
          setDeletingId(null);
        }
      },
    });
  };

  const removeAll = () =>
    confirmDestructive({
      title: t.sleep.deleteAllTitle,
      message: t.sleep.deleteAllBody,
      confirmLabel: t.sleep.deleteAll,
      onConfirm: async () => {
        try {
          await deleteAllMySleep();
          setNights([]);
          setEditing(null);
          setFormVersion((v) => v + 1);
        } catch (error) {
          showNotice(t.sleep.notDeleted, sleepErrorMessage(error, t.sleep));
        }
      },
    });

  const header = <ScreenHeader title={t.sleep.title} subtitle={t.sleep.subtitle} fallbackHref="/explore" />;

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={t.sleep.loading} />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title={t.sleep.signInTitle}
            message={t.sleep.signInBody}
            actionLabel={t.sleep.goHealth}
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
          <ErrorState title={t.sleep.loadError} onRetry={() => { setStatus('loading'); load(); }} />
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
            {t.sleep.lastNight}
          </AppText>
          {lastNight ? (
            <>
              <AppText variant="metric" tone="onDark" style={[styles.tabular, styles.mt8]}>
                {duration(lastNight.minutes, t)}
              </AppText>
              <AppText variant="caption" tone="onDarkMuted" style={styles.mt8}>
                {t.sleep.bedToWake(clock12(kolkataClock(lastNight.bedtime), t), clock12(kolkataClock(lastNight.wake_time), t))}
                {qualityLabel(lastNight.quality, t) ? ` · ${t.sleep.checkinTag(qualityLabel(lastNight.quality, t)!)}` : ''}
              </AppText>
            </>
          ) : (
            <AppText variant="bodyStrong" tone="onDark" style={styles.mt8}>
              {t.sleep.notLogged}
            </AppText>
          )}
        </Card>

        {/* Log a night */}
        <View onLayout={(ev) => (formY.current = ev.nativeEvent.layout.y)} />
        <SectionHeader title={editing ? t.sleep.changeNight : t.sleep.logNight} />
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
        <SectionHeader title={t.sleep.last14} />
        {nights.length === 0 ? (
          <Card>
            <EmptyState icon="moon-outline" title={t.sleep.emptyTitle} message={t.sleep.emptyBody} />
          </Card>
        ) : (
          <>
            <SleepChart nights={nights} today={today} />
            <View style={[styles.statRow, styles.mt12]}>
              <Stat
                label={t.sleep.average7}
                value={week.averageMinutes === null ? '–' : duration(week.averageMinutes, t)}
                icon="moon"
                tone="info"
              />
              <Stat
                label={t.sleep.sevenPlus}
                value={week.nights ? t.sleep.countOf(week.sevenPlus, week.nights) : '–'}
                icon="checkmark-circle"
                tone="success"
              />
            </View>
            {month.nights >= 3 ? (
              <Card variant="muted" style={styles.mt12}>
                <AppText variant="caption" tone="muted">
                  {t.sleep.monthSummary(
                    month.nights,
                    duration(month.averageMinutes ?? 0, t),
                    clock12(month.typicalBedtime ?? '00:00', t),
                    clock12(month.typicalWake ?? '00:00', t),
                  )}
                </AppText>
              </Card>
            ) : null}

            <SectionHeader title={t.sleep.nights} />
            <Card padded={false}>
              {nights.map((n, i) => (
                <Pressable
                  key={n.id}
                  onPress={() => startEdit(n)}
                  accessibilityRole="button"
                  accessibilityHint={t.sleep.changeHint}
                  style={({ pressed }) => [styles.nightRow, i > 0 && styles.divider, pressed && styles.pressed]}
                >
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong">{dayLabel(n.woke_on, today, t)}</AppText>
                    <AppText variant="caption" tone="muted">
                      {t.sleep.bedToWake(clock12(kolkataClock(n.bedtime), t), clock12(kolkataClock(n.wake_time), t))}
                      {qualityLabel(n.quality, t) ? ` · ${qualityLabel(n.quality, t)}` : ''}
                    </AppText>
                  </View>
                  <AppText variant="bodyStrong" style={styles.tabular}>
                    {duration(n.minutes, t)}
                  </AppText>
                  <Pressable
                    onPress={() => remove(n)}
                    disabled={deletingId !== null}
                    accessibilityRole="button"
                    accessibilityLabel={t.sleep.deleteA11y(dayLabel(n.woke_on, today, t))}
                    hitSlop={4}
                    style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                  >
                    <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
                  </Pressable>
                </Pressable>
              ))}
            </Card>
            <AppText variant="caption" tone="subtle" style={styles.mt8}>
              {t.sleep.tapHint}
            </AppText>
          </>
        )}

        {/* Guideline */}
        <Card variant="outline" style={styles.mt16}>
          <AppText variant="caption" tone="muted">
            {t.sleep.guideline} {t.sleep.guidelineNote}
          </AppText>
          <Pressable onPress={() => Linking.openURL(SLEEP_GUIDELINE.url)} accessibilityRole="link" style={styles.mt8}>
            <AppText variant="caption" tone="primary">
              {t.sleep.source}
            </AppText>
          </Pressable>
        </Card>

        <AppText variant="caption" tone="subtle" style={styles.mt16}>
          {t.sleep.privacy}
        </AppText>
        {nights.length > 0 ? (
          <Button label={t.sleep.deleteLog} variant="ghost" size="sm" icon="trash-outline" onPress={removeAll} style={styles.mt8} />
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

/* Chart ---------------------------------------------------------------- */

function SleepChart({ nights, today }: { nights: SleepNight[]; today: string }) {
  const t = useT();
  const byDay = new Map(nights.map((n) => [n.woke_on, n]));
  const days = Array.from({ length: CHART_NIGHTS }, (_, i) => shiftDate(today, i - (CHART_NIGHTS - 1)));
  const maxHours = Math.max(CHART_MAX_HOURS, ...nights.map((n) => Math.ceil(n.minutes / 60)));
  const guide = (7 / maxHours) * CHART_HEIGHT;
  return (
    <Card>
      <View style={styles.chartArea} accessible accessibilityLabel={chartDescription(days, byDay, t)}>
        <View style={[styles.guide, { bottom: guide }]} pointerEvents="none">
          <AppText variant="caption" tone="subtle" style={styles.guideLabel}>
            {t.sleep.chartGuide}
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
          {shortDate(days[0], t)}
        </AppText>
        <AppText variant="caption" tone="subtle">
          {t.sleep.today}
        </AppText>
      </View>
      <AppText variant="caption" tone="subtle" style={styles.mt8}>
        {t.sleep.chartCaption}
      </AppText>
    </Card>
  );
}

function chartDescription(days: string[], byDay: Map<string, SleepNight>, t: T): string {
  const logged = days.filter((d) => byDay.has(d));
  if (logged.length === 0) return t.sleep.chartEmpty;
  return t.sleep.chartA11y(logged.map((d) => `${shortDate(d, t)} ${duration(byDay.get(d)!.minutes, t)}`).join(', '));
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
  const t = useT();
  const logged = new Set(nights.map((n) => n.woke_on));
  const firstFree = Array.from({ length: DAYS_BACK }, (_, i) => shiftDate(today, -i)).find((d) => !logged.has(d)) ?? today;
  // Start from the most recent night's times: most people keep similar hours.
  const template = editing ?? nights[0] ?? null;
  const [wokeOn, setWokeOn] = useState(editing?.woke_on ?? firstFree);
  const [bed, setBed] = useState(template ? kolkataClock(template.bedtime) : '23:00');
  const [wake, setWake] = useState(template ? kolkataClock(template.wake_time) : '07:00');
  // What went wrong, not its text, so the message follows the app language.
  const [failure, setFailure] = useState<{ error?: unknown } | null>(null);
  const [saving, setSaving] = useState(false);
  const error = failure
    ? failure.error === undefined
      ? validateNight(wokeOn, bed, wake, t.sleep)
      : sleepErrorMessage(failure.error, t.sleep)
    : null;

  const replacing = !editing && logged.has(wokeOn);
  const preview = (() => {
    if (validateNight(wokeOn, bed, wake, t.sleep)) return null;
    const times = nightInstants(wokeOn, bed, wake)!;
    return minutesBetween(times.bedtime, times.wake_time);
  })();

  const save = async () => {
    const problem = validateNight(wokeOn, bed, wake, t.sleep);
    if (problem) {
      setFailure({});
      return;
    }
    setFailure(null);
    setSaving(true);
    try {
      onSaved(await saveNight(wokeOn, bed, wake));
    } catch (e) {
      setFailure({ error: e });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      {editing ? (
        <AppText variant="bodyStrong" style={styles.mb12}>
          {dayLabel(editing.woke_on, today, t)}
        </AppText>
      ) : (
        <>
          <AppText variant="caption" style={styles.label}>
            {t.sleep.whichNight}
          </AppText>
          <View style={[styles.chips, styles.mb12]}>
            {Array.from({ length: DAYS_BACK }, (_, i) => shiftDate(today, -i)).map((d) => (
              <Chip key={d} label={dayLabel(d, today, t)} selected={wokeOn === d} done={logged.has(d)} onPress={() => setWokeOn(d)} />
            ))}
          </View>
        </>
      )}
      <View style={styles.timeRow}>
        <View style={styles.flex}>
          <TextField
            label={t.sleep.wentToBed}
            value={bed}
            onChangeText={(v) => {
              setBed(v);
              setFailure(null);
            }}
            placeholder="HH:MM"
            keyboardType="numbers-and-punctuation"
            maxLength={5}
          />
        </View>
        <View style={styles.flex}>
          <TextField
            label={t.sleep.wokeUp}
            value={wake}
            onChangeText={(v) => {
              setWake(v);
              setFailure(null);
            }}
            placeholder="HH:MM"
            keyboardType="numbers-and-punctuation"
            maxLength={5}
          />
        </View>
      </View>
      <AppText variant="caption" tone="muted">
        {t.sleep.hint24}
        {preview !== null ? t.sleep.thatIs(duration(preview, t)) : ''}
        {replacing ? t.sleep.replaces : ''}
      </AppText>
      {error ? (
        <AppText variant="caption" tone="danger" style={styles.mt8}>
          {error}
        </AppText>
      ) : null}
      <View style={[styles.formButtons, styles.mt16]}>
        {editing ? <Button label={t.sleep.cancel} variant="ghost" onPress={onCancelEdit} /> : null}
        <Button label={editing || replacing ? t.sleep.saveChanges : t.sleep.saveNight} icon="checkmark" loading={saving} onPress={save} />
      </View>
    </Card>
  );
}

function Chip({ label, selected, done, onPress }: { label: string; selected: boolean; done: boolean; onPress: () => void }) {
  const t = useT();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityHint={done ? t.sleep.alreadyLogged : undefined}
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
