import React, { useCallback, useState } from 'react';
import { AppState, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { confirmDestructive, showNotice } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import { useT } from '@/lib/i18n';
import type { Strings } from '@/lib/i18n/en';
import {
  Appointment,
  CARE_LIMITS,
  CHECKUP_INTERVALS,
  CareLists,
  Checkup,
  HOURS_BEFORE,
  addAppointment,
  addCheckup,
  addMonths,
  appointmentStart,
  daysUntil,
  deleteAppointment,
  deleteCheckup,
  listMyCare,
  markCheckupDone,
  parseDayMonthYear,
  syncCareReminders,
  todayIso,
  validateAppointment,
  validateCheckup,
} from '@/lib/healthReminders';
import {
  ReminderPermission,
  getReminderPermission,
  normaliseTime,
  notificationsAvailable,
  requestReminderPermission,
} from '@/lib/medicineReminders';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconBadge,
  LoadingState,
  RadioOption,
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
 * Appointment and check-up reminders, kept on this phone only. The user
 * chooses how often a check-up repeats; the app does not recommend intervals.
 */

const EMPTY: CareLists = { appointments: [], checkups: [] };

/** "2027-01-05" -> "05-01-2027" for the text field. */
const toField = (iso: string) => iso.split('-').reverse().join('-');

type T = Strings;

/** "2027-01-05" -> "5 Jan 2027" in the app language. */
const formatDate = (iso: string, t: T) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${t.dates.monthsShort[m - 1]} ${y}`;
};

/** "20:30" -> "8:30 pm" in the app language. */
const formatTime = (hhmm: string, t: T) => {
  const [h, m] = hhmm.split(':').map(Number);
  return t.dates.time(h, m);
};

export default function HealthRemindersScreen() {
  const t = useT();
  if (!FEATURES.careReminders) return <FeatureUnavailable title={t.care.title} fallbackHref="/explore" />;
  return <HealthReminders />;
}

function HealthReminders() {
  const router = useRouter();
  const t = useT();
  const available = notificationsAvailable();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'signedOut'>('loading');
  const [lists, setLists] = useState<CareLists>(EMPTY);
  const [permission, setPermission] = useState<ReminderPermission>('undetermined');

  const load = useCallback(async () => {
    try {
      const [l, perm] = await Promise.all([listMyCare(), getReminderPermission()]);
      if (l === null) {
        setStatus('signedOut');
        return;
      }
      setLists(l);
      setPermission(perm);
      setStatus('ready');
    } catch (e) {
      console.log('Care reminders load failed:', e);
      setStatus('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') load();
      });
      return () => sub.remove();
    }, [load]),
  );

  const run = async (work: () => Promise<CareLists>, failTitle: string) => {
    try {
      setLists(await work());
    } catch (e) {
      showNotice(failTitle, e instanceof Error ? e.message : t.care.tryAgain);
    }
  };

  const askPermission = async () => {
    const result = await requestReminderPermission();
    setPermission(result);
    if (result === 'granted') await syncCareReminders(lists);
  };

  const removeAppointment = (a: Appointment) =>
    confirmDestructive({
      title: t.care.removeAppointmentTitle,
      message: t.care.removeAppointmentBody(a.title, formatDate(a.date, t)),
      confirmLabel: t.care.remove,
      onConfirm: () => run(() => deleteAppointment(a.id), t.care.notRemoved),
    });

  const removeCheckup = (c: Checkup) =>
    confirmDestructive({
      title: t.care.removeCheckupTitle(c.name),
      message: t.care.removeCheckupBody,
      confirmLabel: t.care.remove,
      onConfirm: () => run(() => deleteCheckup(c.id), t.care.notRemoved),
    });

  const header = <ScreenHeader title={t.care.title} subtitle={t.care.subtitle} fallbackHref="/explore" />;

  if (!available) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="download-outline"
            title={t.care.updateTitle}
            message={t.care.updateBody}
            actionLabel={t.care.goHealth}
            onAction={() => router.replace('/explore')}
          />
        </Card>
      </Screen>
    );
  }

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={t.care.loading} />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title={t.care.signInTitle}
            message={t.care.signInBody}
            actionLabel={t.care.goHealth}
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
          <ErrorState title={t.care.loadError} onRetry={() => { setStatus('loading'); load(); }} />
        </Card>
      </Screen>
    );
  }

  const now = Date.now();
  const upcoming = lists.appointments.filter((a) => appointmentStart(a).getTime() > now);
  const past = lists.appointments.filter((a) => appointmentStart(a).getTime() <= now).reverse();

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} header={header} onRefresh={load}>
        {permission !== 'granted' ? (
          <Card variant="outline">
            <View style={styles.row}>
              <IconBadge name="notifications-off-outline" tone="warning" />
              <View style={styles.flexShrink}>
                <AppText variant="bodyStrong">{t.care.offTitle}</AppText>
                <AppText variant="caption" tone="muted">
                  {permission === 'denied' ? t.care.offDenied : t.care.offAsk}
                </AppText>
              </View>
            </View>
            {permission === 'denied' ? (
              <Button label={t.care.openSettings} size="sm" onPress={() => Linking.openSettings()} style={styles.mt12} />
            ) : (
              <Button label={t.care.allow} size="sm" icon="notifications" onPress={askPermission} style={styles.mt12} />
            )}
          </Card>
        ) : null}

        {/* Appointments */}
        <SectionHeader title={t.care.appointments} />
        {upcoming.length === 0 ? (
          <Card>
            <EmptyState icon="calendar-outline" title={t.care.noUpcomingTitle} message={t.care.noUpcomingBody} />
          </Card>
        ) : (
          <Card padded={false}>
            {upcoming.map((a, i) => (
              <AppointmentRow key={a.id} appointment={a} first={i === 0} onRemove={() => removeAppointment(a)} />
            ))}
          </Card>
        )}
        {past.length > 0 ? (
          <>
            <AppText variant="caption" tone="muted" style={[styles.bold, styles.mt16]}>
              {t.care.past}
            </AppText>
            <Card padded={false} style={styles.mt8}>
              {past.map((a, i) => (
                <AppointmentRow key={a.id} appointment={a} first={i === 0} past onRemove={() => removeAppointment(a)} />
              ))}
            </Card>
          </>
        ) : null}
        {lists.appointments.length < CARE_LIMITS.appointmentsMax ? (
          <AddAppointmentForm onSaved={setLists} />
        ) : (
          <AppText variant="caption" tone="muted" style={styles.mt12}>
            {t.care.appointmentsLimit(CARE_LIMITS.appointmentsMax)}
          </AppText>
        )}

        {/* Check-ups */}
        <SectionHeader title={t.care.checkups} />
        {lists.checkups.length === 0 ? (
          <Card>
            <EmptyState
              icon="repeat-outline"
              title={t.care.noCheckupsTitle}
              message={t.care.noCheckupsBody}
            />
          </Card>
        ) : (
          <Card padded={false}>
            {lists.checkups.map((c, i) => (
              <CheckupRow
                key={c.id}
                checkup={c}
                first={i === 0}
                onDone={() => run(() => markCheckupDone(c.id), t.care.notUpdated)}
                onRemove={() => removeCheckup(c)}
              />
            ))}
          </Card>
        )}
        {lists.checkups.length < CARE_LIMITS.checkupsMax ? <AddCheckupForm onSaved={setLists} /> : null}

        <AppText variant="caption" tone="subtle" style={styles.mt16}>
          {t.care.disclaimer}
        </AppText>
      </Screen>
    </KeyboardAvoidingView>
  );
}

/* Rows ----------------------------------------------------------------- */

function AppointmentRow({
  appointment: a,
  first,
  past = false,
  onRemove,
}: {
  appointment: Appointment;
  first: boolean;
  past?: boolean;
  onRemove: () => void;
}) {
  const t = useT();
  const days = daysUntil(a.date);
  const when = past
    ? formatDate(a.date, t)
    : days === 0
      ? t.care.today
      : days === 1
        ? t.care.tomorrow
        : formatDate(a.date, t);
  const reminders = [
    a.remindDayBefore ? t.care.eveningBefore : null,
    a.remindHoursBefore ? t.care.hoursBefore(a.remindHoursBefore) : null,
  ].filter((x): x is string => x !== null);
  return (
    <View style={[styles.entryRow, !first && styles.divider]}>
      <IconBadge name={past ? 'checkmark-done' : 'calendar'} tone={past ? 'neutral' : 'primary'} />
      <View style={styles.flex}>
        <AppText variant="bodyStrong" tone={past ? 'muted' : undefined}>
          {a.title}
        </AppText>
        <AppText variant="caption" tone="muted">
          {[`${when}, ${formatTime(a.time, t)}`, a.place].filter(Boolean).join(' · ')}
        </AppText>
        {!past ? (
          <AppText variant="caption" tone="subtle">
            {reminders.length ? t.care.reminderList(reminders) : t.care.noReminder}
            {a.showDetails ? '' : t.care.detailsHidden}
          </AppText>
        ) : null}
      </View>
      <RemoveButton label={t.care.removeA11y(a.title)} onPress={onRemove} />
    </View>
  );
}

function CheckupRow({
  checkup: c,
  first,
  onDone,
  onRemove,
}: {
  checkup: Checkup;
  first: boolean;
  onDone: () => void;
  onRemove: () => void;
}) {
  const t = useT();
  const days = daysUntil(c.nextDue);
  const due =
    days < 0
      ? t.care.overdueSince(formatDate(c.nextDue, t))
      : days === 0
        ? t.care.dueToday
        : days === 1
          ? t.care.dueTomorrow
          : t.care.dueOn(formatDate(c.nextDue, t));
  return (
    <View style={[styles.checkupRow, !first && styles.divider]}>
      <View style={styles.rowTop}>
        <IconBadge name="repeat" tone={days <= 0 ? 'warning' : 'info'} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong">{c.name}</AppText>
          <AppText variant="caption" tone={days < 0 ? 'danger' : 'muted'}>
            {due} · {t.care.every(c.everyMonths)}
          </AppText>
          {c.lastDone ? (
            <AppText variant="caption" tone="subtle">
              {t.care.lastDone(formatDate(c.lastDone, t))}
            </AppText>
          ) : null}
        </View>
        <RemoveButton label={t.care.removeA11y(c.name)} onPress={onRemove} />
      </View>
      {days <= 30 ? (
        <Button label={t.care.doneToday} size="sm" variant="secondary" icon="checkmark" onPress={onDone} style={styles.doneButton} />
      ) : null}
    </View>
  );
}

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
    >
      <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
    </Pressable>
  );
}

/* Forms ---------------------------------------------------------------- */

function AddAppointmentForm({ onSaved }: { onSaved: (l: CareLists) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState('');
  const [dateText, setDateText] = useState('');
  const [timeText, setTimeText] = useState('');
  const [remindDayBefore, setRemindDayBefore] = useState(true);
  const [remindHoursBefore, setRemindHoursBefore] = useState<0 | 1 | 2 | 3>(2);
  const [showDetails, setShowDetails] = useState(false);
  // What went wrong, not its text, so the message follows the app language.
  const [failure, setFailure] = useState<{ message?: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const input = {
    title,
    place,
    date: parseDayMonthYear(dateText) ?? '',
    time: normaliseTime(timeText) ?? '',
    remindDayBefore,
    remindHoursBefore,
    showDetails,
  };
  const error = failure ? (failure.message ?? validateAppointment(input, t.care)) : null;

  if (!open) {
    return <Button label={t.care.addAppointment} icon="add" variant="secondary" fullWidth onPress={() => setOpen(true)} style={styles.mt12} />;
  }

  const today = todayIso();
  const quickDates = [
    { label: t.care.tomorrow, iso: addDays(today, 1) },
    { label: t.care.inWeek, iso: addDays(today, 7) },
    { label: t.care.inMonth, iso: addMonths(today, 1) },
  ];

  const save = async () => {
    if (validateAppointment(input, t.care)) {
      setFailure({});
      return;
    }
    setFailure(null);
    setSaving(true);
    try {
      onSaved(await addAppointment(input));
      setOpen(false);
      setTitle('');
      setPlace('');
      setDateText('');
      setTimeText('');
      // Back to the private defaults so the next appointment doesn't inherit them.
      setRemindDayBefore(true);
      setRemindHoursBefore(2);
      setShowDetails(false);
    } catch (e) {
      setFailure({ message: e instanceof Error ? e.message : t.care.tryAgain });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={styles.mt12}>
      <AppText variant="subheading" style={styles.formTitle}>
        {t.care.newAppointment}
      </AppText>
      <TextField
        label={t.care.whoWhat}
        value={title}
        onChangeText={setTitle}
        maxLength={CARE_LIMITS.titleMax}
        placeholder={t.care.whoPlaceholder}
      />
      <TextField label={t.care.where} value={place} onChangeText={setPlace} maxLength={CARE_LIMITS.placeMax} placeholder={t.care.wherePlaceholder} />
      <TextField
        label={t.care.dateLabel}
        value={dateText}
        onChangeText={setDateText}
        placeholder="DD-MM-YYYY"
        keyboardType="numbers-and-punctuation"
        maxLength={10}
      />
      <View style={[styles.chips, styles.chipsAfterField]}>
        {quickDates.map((q) => (
          <Chip key={q.label} label={q.label} selected={parseDayMonthYear(dateText) === q.iso} onPress={() => setDateText(toField(q.iso))} />
        ))}
      </View>
      <TextField
        label={t.care.timeLabel}
        value={timeText}
        onChangeText={setTimeText}
        placeholder="HH:MM"
        keyboardType="numbers-and-punctuation"
        maxLength={5}
      />

      <AppText variant="caption" style={styles.label}>
        {t.care.remindMe}
      </AppText>
      <View style={styles.chips}>
        <Chip label={t.care.eveningChip} selected={remindDayBefore} onPress={() => setRemindDayBefore((v) => !v)} />
      </View>
      <View style={[styles.chips, styles.mt8]}>
        {HOURS_BEFORE.map((h) => (
          <Chip
            key={h}
            label={h === 0 ? t.care.notOnDay : t.care.hoursBefore(h)}
            selected={remindHoursBefore === h}
            onPress={() => setRemindHoursBefore(h)}
          />
        ))}
      </View>

      <AppText variant="caption" style={[styles.label, styles.mt16]}>
        {t.care.inNotification}
      </AppText>
      <RadioOption
        title={t.care.hideDetailsTitle}
        description={`“${t.care.notifTomorrow(null, t.dates.time(10, 30))}”`}
        icon="eye-off-outline"
        selected={!showDetails}
        onPress={() => setShowDetails(false)}
      />
      <View style={styles.mt8} />
      <RadioOption
        title={t.care.showDetailsTitle}
        description={`“${t.care.notifTomorrow(t.care.notifWhat(title.trim() || t.care.exampleWho, place.trim()), t.dates.time(10, 30))}”`}
        icon="eye-outline"
        selected={showDetails}
        onPress={() => setShowDetails(true)}
      />

      {error ? (
        <AppText variant="caption" tone="danger" style={styles.mt12}>
          {error}
        </AppText>
      ) : null}
      <View style={[styles.formButtons, styles.mt16]}>
        <Button label={t.care.cancel} variant="ghost" onPress={() => { setOpen(false); setShowDetails(false); }} />
        <Button label={t.care.saveAppointment} icon="checkmark" loading={saving} onPress={save} />
      </View>
    </Card>
  );
}

function AddCheckupForm({ onSaved }: { onSaved: (l: CareLists) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [everyMonths, setEveryMonths] = useState<number | null>(null);
  const [dateText, setDateText] = useState('');
  const [showName, setShowName] = useState(false);
  // What went wrong, not its text, so the message follows the app language.
  const [failure, setFailure] = useState<{ message?: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const input = { name, everyMonths: everyMonths ?? 0, nextDue: parseDayMonthYear(dateText) ?? '', showName };
  const error = failure ? (failure.message ?? validateCheckup(input, t.care)) : null;

  if (!open) {
    return <Button label={t.care.addCheckup} icon="add" variant="secondary" fullWidth onPress={() => setOpen(true)} style={styles.mt12} />;
  }

  const today = todayIso();

  const save = async () => {
    if (validateCheckup(input, t.care)) {
      setFailure({});
      return;
    }
    setFailure(null);
    setSaving(true);
    try {
      onSaved(await addCheckup(input));
      setOpen(false);
      setName('');
      setEveryMonths(null);
      setDateText('');
      setShowName(false);
    } catch (e) {
      setFailure({ message: e instanceof Error ? e.message : t.care.tryAgain });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={styles.mt12}>
      <AppText variant="subheading" style={styles.formTitle}>
        {t.care.newCheckup}
      </AppText>
      <View style={[styles.chips, styles.mb12]}>
        {t.care.checkupPresets.map((p) => (
          <Chip key={p} label={p} selected={name === p} onPress={() => setName(p)} />
        ))}
      </View>
      <TextField label={t.care.nameLabel} value={name} onChangeText={setName} maxLength={CARE_LIMITS.titleMax} placeholder={t.care.namePlaceholder} />

      <AppText variant="caption" style={styles.label}>
        {t.care.everyLabel}
      </AppText>
      <View style={styles.chips}>
        {CHECKUP_INTERVALS.map((m) => (
          <Chip key={m} label={t.care.months(m)} selected={everyMonths === m} onPress={() => setEveryMonths(m)} />
        ))}
      </View>
      <AppText variant="caption" tone="muted" style={styles.mt8}>
        {t.care.askDoctor}
      </AppText>

      <View style={styles.mt16}>
        <TextField
          label={t.care.nextDueLabel}
          value={dateText}
          onChangeText={setDateText}
          placeholder="DD-MM-YYYY"
          keyboardType="numbers-and-punctuation"
          maxLength={10}
          hint={t.care.nextDueHint}
        />
      </View>
      <View style={[styles.chips, styles.chipsAfterField]}>
        <Chip label={t.care.today} selected={parseDayMonthYear(dateText) === today} onPress={() => setDateText(toField(today))} />
        {everyMonths ? (
          <Chip
            label={t.care.inInterval(everyMonths)}
            selected={parseDayMonthYear(dateText) === addMonths(today, everyMonths)}
            onPress={() => setDateText(toField(addMonths(today, everyMonths)))}
          />
        ) : null}
      </View>

      <AppText variant="caption" style={[styles.label, styles.mt12]}>
        {t.care.inNotification}
      </AppText>
      <RadioOption
        title={t.care.hideNameTitle}
        description={`“${t.care.checkupHiddenShort}”`}
        icon="eye-off-outline"
        selected={!showName}
        onPress={() => setShowName(false)}
      />
      <View style={styles.mt8} />
      <RadioOption
        title={t.care.showNameTitle}
        description={`“${t.care.notifCheckupNamed(name.trim() || t.care.exampleCheckup)}”`}
        icon="eye-outline"
        selected={showName}
        onPress={() => setShowName(true)}
      />

      {error ? (
        <AppText variant="caption" tone="danger" style={styles.mt12}>
          {error}
        </AppText>
      ) : null}
      <View style={[styles.formButtons, styles.mt16]}>
        <Button label={t.care.cancel} variant="ghost" onPress={() => { setOpen(false); setShowName(false); }} />
        <Button label={t.care.saveCheckup} icon="checkmark" loading={saving} onPress={save} />
      </View>
    </Card>
  );
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      {selected ? <Ionicons name="checkmark" size={16} color={colors.primary} /> : null}
      <AppText variant="caption" tone={selected ? 'primary' : 'muted'} style={styles.bold}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  bold: { fontWeight: '700' },
  label: { fontWeight: '700', color: colors.text, marginBottom: space.xs + 2 },
  formTitle: { marginBottom: space.md },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  mb12: { marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chipsAfterField: { marginTop: -space.sm, marginBottom: space.lg },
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
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: touch.min },
  checkupRow: { paddingHorizontal: space.lg, paddingVertical: space.md },
  doneButton: { alignSelf: 'flex-start', marginTop: space.sm, marginLeft: 56 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { opacity: 0.7 },
  iconButton: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  formButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
});
