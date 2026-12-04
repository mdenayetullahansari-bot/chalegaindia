import React, { useCallback, useState } from 'react';
import { AppState, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { confirmDestructive, showNotice } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import {
  Appointment,
  CARE_LIMITS,
  CHECKUP_INTERVALS,
  CHECKUP_PRESETS,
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
  formatDate,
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
  formatTime,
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

export default function HealthRemindersScreen() {
  if (!FEATURES.careReminders) return <FeatureUnavailable title="Appointments & check-ups" fallbackHref="/explore" />;
  return <HealthReminders />;
}

function HealthReminders() {
  const router = useRouter();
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
      showNotice(failTitle, e instanceof Error ? e.message : 'Please try again.');
    }
  };

  const askPermission = async () => {
    const result = await requestReminderPermission();
    setPermission(result);
    if (result === 'granted') await syncCareReminders(lists);
  };

  const removeAppointment = (a: Appointment) =>
    confirmDestructive({
      title: 'Remove this appointment?',
      message: `${a.title}, ${formatDate(a.date)}. Its reminders stop too.`,
      confirmLabel: 'Remove',
      onConfirm: () => run(() => deleteAppointment(a.id), 'Could not remove'),
    });

  const removeCheckup = (c: Checkup) =>
    confirmDestructive({
      title: `Remove ${c.name}?`,
      message: 'Its reminder stops too.',
      confirmLabel: 'Remove',
      onConfirm: () => run(() => deleteCheckup(c.id), 'Could not remove'),
    });

  const header = <ScreenHeader title="Appointments & check-ups" subtitle="Reminders" fallbackHref="/explore" />;

  if (!available) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="download-outline"
            title="Update the app to use reminders"
            message="Appointment and check-up reminders need the latest version of Chalega Kolkata."
            actionLabel="Go to Health"
            onAction={() => router.replace('/explore')}
          />
        </Card>
      </Screen>
    );
  }

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your reminders…" />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title="Sign in to use reminders"
            message="Your appointments and check-ups are kept on this phone for your account only."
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
          <ErrorState title="We couldn’t load your reminders" onRetry={() => { setStatus('loading'); load(); }} />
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
                <AppText variant="bodyStrong">Reminders are off</AppText>
                <AppText variant="caption" tone="muted">
                  {permission === 'denied'
                    ? 'Notifications are turned off for this app. Turn them on in Settings to get reminders.'
                    : 'Allow notifications so the app can remind you before appointments and when check-ups are due.'}
                </AppText>
              </View>
            </View>
            {permission === 'denied' ? (
              <Button label="Open Settings" size="sm" onPress={() => Linking.openSettings()} style={styles.mt12} />
            ) : (
              <Button label="Allow notifications" size="sm" icon="notifications" onPress={askPermission} style={styles.mt12} />
            )}
          </Card>
        ) : null}

        {/* Appointments */}
        <SectionHeader title="Appointments" />
        {upcoming.length === 0 ? (
          <Card>
            <EmptyState icon="calendar-outline" title="No upcoming appointments" message="Add a doctor’s visit, test or scan below." />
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
              Past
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
            You can keep up to {CARE_LIMITS.appointmentsMax} appointments. Remove a past one to add another.
          </AppText>
        )}

        {/* Check-ups */}
        <SectionHeader title="Regular check-ups" />
        {lists.checkups.length === 0 ? (
          <Card>
            <EmptyState
              icon="repeat-outline"
              title="No check-ups yet"
              message="Add a test or check-up you repeat, like a blood sugar test or an eye check-up."
            />
          </Card>
        ) : (
          <Card padded={false}>
            {lists.checkups.map((c, i) => (
              <CheckupRow
                key={c.id}
                checkup={c}
                first={i === 0}
                onDone={() => run(() => markCheckupDone(c.id), 'Could not update')}
                onRemove={() => removeCheckup(c)}
              />
            ))}
          </Card>
        )}
        {lists.checkups.length < CARE_LIMITS.checkupsMax ? <AddCheckupForm onSaved={setLists} /> : null}

        <AppText variant="caption" tone="subtle" style={styles.mt16}>
          Reminders only. How often you need a check-up depends on your health, so ask your doctor. Your reminders are
          kept on this phone, are not backed up, and stop when you sign out.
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
  const days = daysUntil(a.date);
  const when = past ? formatDate(a.date) : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : formatDate(a.date);
  const reminders = [
    a.remindDayBefore ? 'evening before' : null,
    a.remindHoursBefore ? `${a.remindHoursBefore} h before` : null,
  ].filter(Boolean);
  return (
    <View style={[styles.entryRow, !first && styles.divider]}>
      <IconBadge name={past ? 'checkmark-done' : 'calendar'} tone={past ? 'neutral' : 'primary'} />
      <View style={styles.flex}>
        <AppText variant="bodyStrong" tone={past ? 'muted' : undefined}>
          {a.title}
        </AppText>
        <AppText variant="caption" tone="muted">
          {[`${when}, ${formatTime(a.time)}`, a.place].filter(Boolean).join(' · ')}
        </AppText>
        {!past ? (
          <AppText variant="caption" tone="subtle">
            {reminders.length ? `Reminder: ${reminders.join(' and ')}` : 'No reminder'}
            {a.showDetails ? '' : ' · details hidden'}
          </AppText>
        ) : null}
      </View>
      <RemoveButton label={`Remove ${a.title}`} onPress={onRemove} />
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
  const days = daysUntil(c.nextDue);
  const due =
    days < 0
      ? `Overdue since ${formatDate(c.nextDue)}`
      : days === 0
        ? 'Due today'
        : days === 1
          ? 'Due tomorrow'
          : `Due ${formatDate(c.nextDue)}`;
  return (
    <View style={[styles.checkupRow, !first && styles.divider]}>
      <View style={styles.rowTop}>
        <IconBadge name="repeat" tone={days <= 0 ? 'warning' : 'info'} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong">{c.name}</AppText>
          <AppText variant="caption" tone={days < 0 ? 'danger' : 'muted'}>
            {due} · every {monthsLabel(c.everyMonths)}
          </AppText>
          {c.lastDone ? (
            <AppText variant="caption" tone="subtle">
              Last done {formatDate(c.lastDone)}
            </AppText>
          ) : null}
        </View>
        <RemoveButton label={`Remove ${c.name}`} onPress={onRemove} />
      </View>
      {days <= 30 ? (
        <Button label="Done today" size="sm" variant="secondary" icon="checkmark" onPress={onDone} style={styles.doneButton} />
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

const monthsLabel = (n: number) => (n === 1 ? 'month' : n === 12 ? 'year' : n === 24 ? '2 years' : `${n} months`);

/* Forms ---------------------------------------------------------------- */

function AddAppointmentForm({ onSaved }: { onSaved: (l: CareLists) => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState('');
  const [dateText, setDateText] = useState('');
  const [timeText, setTimeText] = useState('');
  const [remindDayBefore, setRemindDayBefore] = useState(true);
  const [remindHoursBefore, setRemindHoursBefore] = useState<0 | 1 | 2 | 3>(2);
  const [showDetails, setShowDetails] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!open) {
    return <Button label="Add appointment" icon="add" variant="secondary" fullWidth onPress={() => setOpen(true)} style={styles.mt12} />;
  }

  const today = todayIso();
  const quickDates = [
    { label: 'Tomorrow', iso: addDays(today, 1) },
    { label: 'In a week', iso: addDays(today, 7) },
    { label: 'In a month', iso: addMonths(today, 1) },
  ];

  const save = async () => {
    const input = {
      title,
      place,
      date: parseDayMonthYear(dateText) ?? '',
      time: normaliseTime(timeText) ?? '',
      remindDayBefore,
      remindHoursBefore,
      showDetails,
    };
    const problem = validateAppointment(input);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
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
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={styles.mt12}>
      <AppText variant="subheading" style={styles.formTitle}>
        New appointment
      </AppText>
      <TextField
        label="Who or what"
        value={title}
        onChangeText={setTitle}
        maxLength={CARE_LIMITS.titleMax}
        placeholder="e.g. Dr Sen, cardiology"
      />
      <TextField label="Where (optional)" value={place} onChangeText={setPlace} maxLength={CARE_LIMITS.placeMax} placeholder="e.g. SSKM OPD" />
      <TextField
        label="Date (DD-MM-YYYY)"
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
        label="Time (24-hour)"
        value={timeText}
        onChangeText={setTimeText}
        placeholder="HH:MM"
        keyboardType="numbers-and-punctuation"
        maxLength={5}
      />

      <AppText variant="caption" style={styles.label}>
        Remind me
      </AppText>
      <View style={styles.chips}>
        <Chip label="Evening before (7 pm)" selected={remindDayBefore} onPress={() => setRemindDayBefore((v) => !v)} />
      </View>
      <View style={[styles.chips, styles.mt8]}>
        {HOURS_BEFORE.map((h) => (
          <Chip
            key={h}
            label={h === 0 ? 'Not on the day' : `${h} h before`}
            selected={remindHoursBefore === h}
            onPress={() => setRemindHoursBefore(h)}
          />
        ))}
      </View>

      <AppText variant="caption" style={[styles.label, styles.mt16]}>
        In the notification
      </AppText>
      <RadioOption
        title="Don’t show details"
        description="“You have an appointment tomorrow at 10:30 am.”"
        icon="eye-off-outline"
        selected={!showDetails}
        onPress={() => setShowDetails(false)}
      />
      <View style={styles.mt8} />
      <RadioOption
        title="Show who and where"
        description={`“${title.trim() || 'Dr Sen'}${place.trim() ? ` at ${place.trim()}` : ''} tomorrow at 10:30 am.”`}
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
        <Button label="Cancel" variant="ghost" onPress={() => { setOpen(false); setShowDetails(false); }} />
        <Button label="Save appointment" icon="checkmark" loading={saving} onPress={save} />
      </View>
    </Card>
  );
}

function AddCheckupForm({ onSaved }: { onSaved: (l: CareLists) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [everyMonths, setEveryMonths] = useState<number | null>(null);
  const [dateText, setDateText] = useState('');
  const [showName, setShowName] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!open) {
    return <Button label="Add check-up" icon="add" variant="secondary" fullWidth onPress={() => setOpen(true)} style={styles.mt12} />;
  }

  const today = todayIso();

  const save = async () => {
    const input = { name, everyMonths: everyMonths ?? 0, nextDue: parseDayMonthYear(dateText) ?? '', showName };
    const problem = validateCheckup(input);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      onSaved(await addCheckup(input));
      setOpen(false);
      setName('');
      setEveryMonths(null);
      setDateText('');
      setShowName(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={styles.mt12}>
      <AppText variant="subheading" style={styles.formTitle}>
        New check-up
      </AppText>
      <View style={[styles.chips, styles.mb12]}>
        {CHECKUP_PRESETS.map((p) => (
          <Chip key={p} label={p} selected={name === p} onPress={() => setName(p)} />
        ))}
      </View>
      <TextField label="Name" value={name} onChangeText={setName} maxLength={CARE_LIMITS.titleMax} placeholder="Or type your own" />

      <AppText variant="caption" style={styles.label}>
        Every
      </AppText>
      <View style={styles.chips}>
        {CHECKUP_INTERVALS.map((m) => (
          <Chip key={m} label={monthsLabel(m)} selected={everyMonths === m} onPress={() => setEveryMonths(m)} />
        ))}
      </View>
      <AppText variant="caption" tone="muted" style={styles.mt8}>
        Ask your doctor how often you need it.
      </AppText>

      <View style={styles.mt16}>
        <TextField
          label="Next due (DD-MM-YYYY)"
          value={dateText}
          onChangeText={setDateText}
          placeholder="DD-MM-YYYY"
          keyboardType="numbers-and-punctuation"
          maxLength={10}
          hint="You’ll get a reminder at 9 am that day."
        />
      </View>
      <View style={[styles.chips, styles.chipsAfterField]}>
        <Chip label="Today" selected={parseDayMonthYear(dateText) === today} onPress={() => setDateText(toField(today))} />
        {everyMonths ? (
          <Chip
            label={`In ${monthsLabel(everyMonths)}`}
            selected={parseDayMonthYear(dateText) === addMonths(today, everyMonths)}
            onPress={() => setDateText(toField(addMonths(today, everyMonths)))}
          />
        ) : null}
      </View>

      <AppText variant="caption" style={[styles.label, styles.mt12]}>
        In the notification
      </AppText>
      <RadioOption
        title="Don’t show the name"
        description="“A check-up is due today.”"
        icon="eye-off-outline"
        selected={!showName}
        onPress={() => setShowName(false)}
      />
      <View style={styles.mt8} />
      <RadioOption
        title="Show the name"
        description={`“Your ${name.trim() || 'eye check-up'} is due today.”`}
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
        <Button label="Cancel" variant="ghost" onPress={() => { setOpen(false); setShowName(false); }} />
        <Button label="Save check-up" icon="checkmark" loading={saving} onPress={save} />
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
