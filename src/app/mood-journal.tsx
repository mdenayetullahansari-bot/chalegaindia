import React, { useCallback, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { LockGate } from '@/components/LockGate';
import { confirmDestructive, showNotice } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import { useT, type Strings } from '@/lib/i18n';
import { SignedOutError } from '@/services/healthProfileService';
import {
  CARE_DAYS_FOR_SUPPORT,
  FEELINGS,
  Feeling,
  HELPLINE,
  JOURNAL_LIMITS,
  JournalEntry,
  MOODS,
  MOOD_DAYS,
  MOOD_ORDER,
  MoodDay,
  addEntry,
  deleteAllMyJournal,
  deleteEntry,
  feelingCounts,
  journalErrorMessage,
  kolkataDate,
  listMyJournal,
  listMyMoods,
  moodCounts,
  recentCareDays,
  shiftDate,
  updateEntry,
  validateEntry,
} from '@/services/moodJournalService';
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
  TextField,
  colors,
  radius,
  space,
  touch,
} from '@/ui';

/**
 * Mood trend and emotional journal (Milestone 3). The mood trend reads the
 * daily check-in; the journal is kept on this phone only. No scores or
 * diagnosis.
 */

const ENTRIES_SHOWN = 20;

type T = Strings;

/** "Today", "Yesterday" or "Mon, 7 Dec", in the app language. */
const dayLabel = (iso: string, today: string, t: T) => {
  if (iso === today) return t.journal.today;
  if (iso === shiftDate(today, -1)) return t.journal.yesterday;
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${t.dates.weekdaysShort[dow]}, ${d} ${t.dates.monthsShort[m - 1]}`;
};

/** "7 Dec". */
const shortDate = (iso: string, t: T) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${t.dates.monthsShort[m - 1]}`;
};

/** Stored feelings are English keys; show them in the app language. */
const feelingWord = (f: Feeling, t: T) => t.journal.feelings[f] ?? f;

/** A short line that identifies an entry, e.g. in a delete confirmation. */
const entryPreview = (e: JournalEntry, t: T) => {
  const text = e.text.replace(/\s+/g, ' ');
  if (!text) return e.feelings.map((f) => feelingWord(f, t)).join(', ');
  return text.length > 60 ? `${text.slice(0, 60).trimEnd()}…` : text;
};

const MOOD_STYLE: Record<string, { backgroundColor: string; borderColor: string }> = {
  great: { backgroundColor: colors.success, borderColor: colors.success },
  good: { backgroundColor: colors.successSoft, borderColor: colors.success },
  okay: { backgroundColor: colors.surface, borderColor: colors.textMuted },
  care: { backgroundColor: colors.infoSoft, borderColor: colors.info },
};

export default function MoodJournalScreen() {
  const t = useT();
  if (!FEATURES.moodJournal) return <FeatureUnavailable title={t.journal.title} fallbackHref="/explore" />;
  if (FEATURES.appLock) {
    return (
      <LockGate title={t.journal.title} fallbackHref="/explore">
        <MoodJournal />
      </LockGate>
    );
  }
  return <MoodJournal />;
}

function MoodJournal() {
  const router = useRouter();
  const t = useT();
  const w = t.journal;
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'signedOut'>('loading');
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  // null: the check-in moods couldn't be loaded (offline); the journal still works.
  const [moods, setMoods] = useState<MoodDay[] | null>([]);
  const [today, setToday] = useState(kolkataDate());
  const [editing, setEditing] = useState<JournalEntry | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const formY = useRef(0);

  const startEdit = (e: JournalEntry) => {
    setEditing(e);
    scrollRef.current?.scrollTo({ y: Math.max(0, formY.current - space.md), animated: true });
  };

  const load = useCallback(async () => {
    setToday(kolkataDate());
    try {
      setEntries(await listMyJournal());
      setStatus('ready');
    } catch (error) {
      if (error instanceof SignedOutError) {
        setStatus('signedOut');
        return;
      }
      console.log('Journal load error:', error);
      setStatus('error');
      return;
    }
    try {
      setMoods(await listMyMoods());
    } catch (error) {
      console.log('Mood trend unavailable:', error);
      setMoods(null);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const feelings30 = useMemo(() => feelingCounts(entries, 30, today), [entries, today]);
  const careDays = moods ? recentCareDays(moods, today) : 0;

  const remove = (e: JournalEntry) =>
    confirmDestructive({
      title: w.deleteEntryTitle,
      message: w.deleteEntryBody(dayLabel(e.date, today, t), entryPreview(e, t)),
      onConfirm: async () => {
        try {
          setEntries(await deleteEntry(e.id));
          if (editing?.id === e.id) setEditing(null);
        } catch (error) {
          showNotice(w.notDeleted, journalErrorMessage(error));
        }
      },
    });

  const removeAll = () =>
    confirmDestructive({
      title: w.deleteAllTitle,
      message: w.deleteAllBody,
      confirmLabel: w.deleteAll,
      onConfirm: async () => {
        try {
          await deleteAllMyJournal();
          setEntries([]);
          setEditing(null);
          setFormVersion((v) => v + 1);
        } catch (error) {
          showNotice(w.notDeleted, journalErrorMessage(error));
        }
      },
    });

  const header = <ScreenHeader title={w.title} subtitle={w.headerSub} fallbackHref="/explore" />;

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title={w.signInTitle}
            message={w.signInBody}
            actionLabel={w.goHealth}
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
          <ErrorState title={w.errorTitle} onRetry={() => { setStatus('loading'); load(); }} />
        </Card>
      </Screen>
    );
  }

  const shown = showAll ? entries : entries.slice(0, ENTRIES_SHOWN);

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} header={header} onRefresh={load} scrollRef={scrollRef}>
        {careDays >= CARE_DAYS_FOR_SUPPORT ? <SupportCard careDays={careDays} /> : null}

        {/* Mood trend */}
        <SectionHeader title={w.moodSection} />
        <MoodTrend moods={moods} today={today} onCheckIn={() => router.push('/daily-health-checkin')} />

        {/* Journal */}
        <View onLayout={(ev) => (formY.current = ev.nativeEvent.layout.y)} />
        <SectionHeader title={editing ? w.editSection : w.writeSection} />
        <EntryForm
          key={editing ? `edit-${editing.id}` : `new-${formVersion}`}
          editing={editing}
          today={today}
          onCancelEdit={() => setEditing(null)}
          onSaved={(next) => {
            setEntries(next);
            setEditing(null);
            setFormVersion((v) => v + 1);
          }}
        />

        {feelings30.length > 0 ? (
          <>
            <SectionHeader title={w.feelingsSection} />
            <Card>
              {feelings30.slice(0, 6).map(({ feeling, count }) => (
                <View key={feeling} style={styles.feelingRow}>
                  <AppText variant="body" style={styles.feelingName}>
                    {feelingWord(feeling, t)}
                  </AppText>
                  <View style={styles.feelingTrack}>
                    <View style={[styles.feelingBar, { flex: count / feelings30[0].count }]} />
                    <View style={{ flex: 1 - count / feelings30[0].count }} />
                  </View>
                  <AppText variant="caption" tone="muted" style={styles.feelingCount}>
                    {count}
                  </AppText>
                </View>
              ))}
              <AppText variant="caption" tone="subtle" style={styles.mt8}>
                {w.feelingsNote}
              </AppText>
            </Card>
          </>
        ) : null}

        <SectionHeader title={w.entriesSection} />
        {entries.length === 0 ? (
          <Card>
            <EmptyState icon="book-outline" title={w.emptyTitle} message={w.emptyBody} />
          </Card>
        ) : (
          <>
            <Card padded={false}>
              {shown.map((e, i) => (
                <Pressable
                  key={e.id}
                  onPress={() => startEdit(e)}
                  accessibilityRole="button"
                  accessibilityHint={w.changeHint}
                  style={({ pressed }) => [styles.entryRow, i > 0 && styles.divider, pressed && styles.pressed]}
                >
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong">{dayLabel(e.date, today, t)}</AppText>
                    {e.feelings.length ? (
                      <AppText variant="caption" tone="primary" style={styles.bold}>
                        {e.feelings.map((f) => feelingWord(f, t)).join(' · ')}
                      </AppText>
                    ) : null}
                    {e.text ? (
                      <AppText variant="body" tone="muted" numberOfLines={4} style={styles.mt4}>
                        {e.text}
                      </AppText>
                    ) : null}
                  </View>
                  <Pressable
                    onPress={() => remove(e)}
                    accessibilityRole="button"
                    accessibilityLabel={w.deleteEntryA11y(dayLabel(e.date, today, t))}
                    hitSlop={4}
                    style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                  >
                    <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
                  </Pressable>
                </Pressable>
              ))}
            </Card>
            {entries.length > ENTRIES_SHOWN && !showAll ? (
              <Button
                label={w.showAll(entries.length)}
                variant="ghost"
                size="sm"
                onPress={() => setShowAll(true)}
                style={styles.mt8}
              />
            ) : null}
            <AppText variant="caption" tone="subtle" style={styles.mt8}>
              {w.tapToChange}
            </AppText>
          </>
        )}

        <HelplineCard style={styles.mt16} />

        <AppText variant="caption" tone="subtle" style={styles.mt16}>
          {w.privacyNote}
        </AppText>
        {entries.length > 0 ? (
          <Button label={w.deleteJournal} variant="ghost" size="sm" icon="trash-outline" onPress={removeAll} style={styles.mt8} />
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

/* Mood trend ------------------------------------------------------------- */

function MoodTrend({ moods, today, onCheckIn }: { moods: MoodDay[] | null; today: string; onCheckIn: () => void }) {
  const t = useT();
  const w = t.journal;
  if (moods === null) {
    return (
      <Card>
        <AppText variant="caption" tone="muted">
          {w.moodsError}
        </AppText>
      </Card>
    );
  }
  const byDay = new Map(moods.map((m) => [m.date, m.mood]));
  const days = Array.from({ length: MOOD_DAYS }, (_, i) => shiftDate(today, i - (MOOD_DAYS - 1)));
  const counts = moodCounts(moods);
  const description =
    moods.length === 0
      ? w.noCheckIns
      : w.moodSummary(MOOD_ORDER.filter((m) => counts[m]).map((m) => `${w.moods[m]} ${counts[m]}`).join(', '));
  return (
    <Card>
      <View style={styles.grid} accessible accessibilityLabel={description}>
        {[days.slice(0, 15), days.slice(15)].map((week, r) => (
          <View key={r} style={styles.gridRow}>
            {week.map((d) => {
              const m = byDay.get(d);
              return <View key={d} style={[styles.cell, m ? MOOD_STYLE[m] : styles.cellEmpty, d === today && styles.cellToday]} />;
            })}
          </View>
        ))}
      </View>
      <View style={styles.gridDates}>
        <AppText variant="caption" tone="subtle">
          {shortDate(days[0], t)}
        </AppText>
        <AppText variant="caption" tone="subtle">
          {w.today}
        </AppText>
      </View>
      <View style={[styles.legend, styles.mt12]}>
        {MOOD_ORDER.map((m) => (
          <View key={m} style={styles.legendItem}>
            <View style={[styles.legendSwatch, MOOD_STYLE[m]]} />
            <AppText variant="caption" tone="muted">
              {MOODS[m].emoji} {w.moods[m]}: {w.moodDays(counts[m])}
            </AppText>
          </View>
        ))}
      </View>
      {moods.length === 0 || !byDay.has(today) ? (
        <Button
          label={moods.length === 0 ? w.doCheckIn : w.addMood}
          variant="secondary"
          size="sm"
          icon="happy-outline"
          onPress={onCheckIn}
          style={styles.mt12}
        />
      ) : null}
      <AppText variant="caption" tone="subtle" style={styles.mt8}>
        {w.trendNote}
      </AppText>
    </Card>
  );
}

/* Support ---------------------------------------------------------------- */

function SupportCard({ careDays }: { careDays: number }) {
  const w = useT().journal;
  return (
    <Card variant="outline" style={styles.supportCard}>
      <AppText variant="bodyStrong">{w.supportTitle(careDays)}</AppText>
      <AppText variant="body" tone="muted" style={styles.mt8}>
        {w.supportBody(HELPLINE.name)}
      </AppText>
      <Button
        label={w.callHelpline(HELPLINE.name, HELPLINE.number)}
        icon="call-outline"
        onPress={() => Linking.openURL(`tel:${HELPLINE.number}`)}
        style={styles.mt12}
      />
    </Card>
  );
}

function HelplineCard({ style }: { style?: object }) {
  const w = useT().journal;
  return (
    <Card variant="muted" style={style}>
      <AppText variant="bodyStrong">{w.helplineTitle}</AppText>
      <AppText variant="caption" tone="muted" style={styles.mt4}>
        {w.helplineBody(HELPLINE.name, HELPLINE.number, HELPLINE.altNumber)}
      </AppText>
      <View style={[styles.row, styles.mt8]}>
        <Pressable onPress={() => Linking.openURL(`tel:${HELPLINE.number}`)} accessibilityRole="link" style={styles.linkTap}>
          <AppText variant="caption" tone="primary" style={styles.bold}>
            {w.callNumber(HELPLINE.number)}
          </AppText>
        </Pressable>
        <Pressable onPress={() => Linking.openURL(HELPLINE.url)} accessibilityRole="link" style={styles.linkTap}>
          <AppText variant="caption" tone="primary">
            {w.about(HELPLINE.name)}
          </AppText>
        </Pressable>
      </View>
    </Card>
  );
}

/* Form ------------------------------------------------------------------- */

function EntryForm({
  editing,
  today,
  onCancelEdit,
  onSaved,
}: {
  editing: JournalEntry | null;
  today: string;
  onCancelEdit: () => void;
  onSaved: (entries: JournalEntry[]) => void;
}) {
  const t = useT();
  const w = t.journal;
  const [feelings, setFeelings] = useState<Feeling[]>(editing?.feelings ?? []);
  const [text, setText] = useState(editing?.text ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const toggle = (f: Feeling) => {
    setError(null);
    setFeelings((prev) => {
      if (prev.includes(f)) return prev.filter((x) => x !== f);
      if (prev.length >= JOURNAL_LIMITS.feelingsMax) {
        setError(w.errTooMany(JOURNAL_LIMITS.feelingsMax));
        return prev;
      }
      return [...prev, f];
    });
  };

  const save = async () => {
    const problem = validateEntry({ feelings, text });
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      onSaved(editing ? await updateEntry(editing.id, { feelings, text }) : await addEntry({ feelings, text }));
    } catch (e) {
      setError(journalErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <AppText variant="caption" style={styles.label}>
        {editing ? w.howFeelingEdit(dayLabel(editing.date, today, t)) : w.howFeeling(JOURNAL_LIMITS.feelingsMax)}
      </AppText>
      <View style={[styles.chips, styles.mb12]}>
        {FEELINGS.map((f) => (
          <Chip key={f} label={feelingWord(f, t)} selected={feelings.includes(f)} onPress={() => toggle(f)} />
        ))}
      </View>
      <TextField
        label={w.onMind}
        value={text}
        onChangeText={(v) => {
          setText(v);
          setError(null);
        }}
        placeholder={w.placeholder}
        multiline
        maxLength={JOURNAL_LIMITS.textMax}
        style={styles.textArea}
        textAlignVertical="top"
      />
      <AppText variant="caption" tone="subtle" style={styles.counter}>
        {text.length}/{JOURNAL_LIMITS.textMax}
      </AppText>
      {error ? (
        <AppText variant="caption" tone="danger" style={styles.mt8}>
          {error}
        </AppText>
      ) : null}
      <View style={[styles.formButtons, styles.mt12]}>
        {editing ? <Button label={w.cancel} variant="ghost" onPress={onCancelEdit} /> : null}
        <Button label={editing ? w.saveChanges : w.saveEntry} icon="checkmark" loading={saving} onPress={save} />
      </View>
    </Card>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      {selected ? <Ionicons name="checkmark" size={14} color={colors.primary} /> : null}
      <AppText variant="caption" tone={selected ? 'primary' : 'muted'} style={styles.bold}>
        {label}
      </AppText>
    </Pressable>
  );
}

const CELL_GAP = 4;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  label: { fontWeight: '700', color: colors.text, marginBottom: space.xs + 2 },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  mb12: { marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  linkTap: { minHeight: touch.min, justifyContent: 'center' },
  supportCard: { borderColor: colors.info, marginBottom: space.sm },
  grid: { gap: CELL_GAP },
  gridRow: { flexDirection: 'row', gap: CELL_GAP },
  cell: { flex: 1, aspectRatio: 1, borderRadius: radius.sm, borderWidth: 1 },
  cellEmpty: { backgroundColor: 'transparent', borderColor: colors.border },
  cellToday: { borderWidth: 2 },
  gridDates: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xs },
  legend: { gap: space.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  legendSwatch: { width: 14, height: 14, borderRadius: 3, borderWidth: 1 },
  feelingRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.xs },
  feelingName: { width: 104 },
  feelingTrack: { flex: 1, flexDirection: 'row', height: 10, borderRadius: radius.pill, backgroundColor: colors.border, overflow: 'hidden' },
  feelingBar: { backgroundColor: colors.primary, borderRadius: radius.pill },
  feelingCount: { width: 24, textAlign: 'right', fontVariant: ['tabular-nums'] },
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
  textArea: { minHeight: 110 },
  counter: { textAlign: 'right', marginTop: -space.sm },
  formButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
  entryRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingLeft: space.lg, paddingVertical: space.md, minHeight: touch.min },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { opacity: 0.7 },
  iconButton: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
});
