import React, { useCallback, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { LockGate } from '@/components/LockGate';
import { appLockAvailable, isAppLockOn, lockMessage, setAppLock } from '@/lib/appLock';
import { confirmDestructive, showNotice } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import { SignedOutError } from '@/services/healthProfileService';
import {
  ALLERGY_KINDS,
  Allergy,
  AllergyInput,
  AllergyKind,
  COMMON_VACCINES,
  HISTORY_KINDS,
  HISTORY_KIND_ORDER,
  HistoryInput,
  HistoryItem,
  HistoryKind,
  MedicalRecords,
  Prescription,
  PrescriptionInput,
  RECORD_LIMITS,
  SEVERITIES,
  Severity,
  Vaccination,
  VaccinationInput,
  deleteAllMyRecords,
  deleteAllergy,
  deleteHistory,
  deletePrescription,
  deleteVaccination,
  emptyRecords,
  formatDate,
  getMyRecords,
  parseDmy,
  recordErrorMessage,
  saveAllergy,
  saveHistory,
  savePrescription,
  saveVaccination,
  setNoKnownAllergies,
  sortAllergies,
  sortHistory,
  sortPrescriptions,
  sortVaccinations,
  toDmy,
  todayIso,
  vaccinesDue,
  validateAllergy,
  validateHistory,
  validatePrescription,
  validateVaccination,
} from '@/services/medicalRecordsService';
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
  StatusPill,
  TextField,
  colors,
  radius,
  space,
  touch,
} from '@/ui';

/**
 * Medical records (Milestone 4): allergies, medical history, vaccinations and
 * prescriptions, kept on this phone only. The user's own notes; the app gives
 * no advice.
 */

type Tab = 'allergies' | 'history' | 'vaccines' | 'prescriptions';
type Editing =
  | { tab: 'allergies'; item: Allergy | null }
  | { tab: 'history'; item: HistoryItem | null; kind: HistoryKind }
  | { tab: 'vaccines'; item: Vaccination | null }
  | { tab: 'prescriptions'; item: Prescription | null };

const SEVERITY_TONE: Record<Severity, 'danger' | 'warning' | 'neutral'> = {
  severe: 'danger',
  moderate: 'warning',
  mild: 'neutral',
  unknown: 'neutral',
};

export default function MedicalRecordsScreen() {
  if (!FEATURES.medicalRecords) return <FeatureUnavailable title="Medical records" fallbackHref="/explore" />;
  if (FEATURES.appLock) {
    return (
      <LockGate title="Medical records" fallbackHref="/explore">
        <MedicalRecordsView />
      </LockGate>
    );
  }
  return <MedicalRecordsView />;
}

function MedicalRecordsView() {
  const router = useRouter();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'signedOut'>('loading');
  const [records, setRecords] = useState<MedicalRecords>(emptyRecords());
  const [tab, setTab] = useState<Tab>('allergies');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [lockOn, setLockOn] = useState(false);
  const [lockBusy, setLockBusy] = useState(false);
  const showLock = FEATURES.appLock && appLockAvailable();
  const scrollRef = useRef<ScrollView>(null);
  const formY = useRef(0);

  const load = useCallback(async () => {
    try {
      setRecords(await getMyRecords());
      setLockOn(await isAppLockOn());
      setStatus('ready');
    } catch (error) {
      if (error instanceof SignedOutError) {
        setStatus('signedOut');
        return;
      }
      console.log('Medical records load error:', error);
      setStatus('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const startEdit = (e: Editing) => {
    setEditing(e);
    // Wait for the form to render, then bring it into view.
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, formY.current - space.md), animated: true }), 50);
  };

  const switchTab = (t: Tab) => {
    setTab(t);
    setEditing(null);
  };

  const saved = (r: MedicalRecords) => {
    setRecords(r);
    setEditing(null);
  };

  const confirmRemove = (name: string, action: () => Promise<MedicalRecords>) =>
    confirmDestructive({
      title: 'Delete this record?',
      message: `${name}. This can’t be undone.`,
      onConfirm: async () => {
        try {
          saved(await action());
        } catch (error) {
          showNotice('Not deleted', recordErrorMessage(error));
        }
      },
    });

  const toggleNoKnown = async () => {
    try {
      setRecords(await setNoKnownAllergies(!records.noKnownAllergies));
    } catch (error) {
      showNotice('Not saved', recordErrorMessage(error));
    }
  };

  const toggleLock = async () => {
    if (lockBusy) return;
    setLockBusy(true);
    try {
      const r = await setAppLock(!lockOn);
      if (r === 'ok') setLockOn(!lockOn);
      else {
        const m = lockMessage(r);
        if (m) showNotice('Lock not changed', m);
      }
    } finally {
      setLockBusy(false);
    }
  };

  const removeAll = () =>
    confirmDestructive({
      title: 'Delete all your medical records?',
      message:
        'Your allergies, medical history, vaccinations and prescriptions on this phone will be removed. This can’t be undone.',
      confirmLabel: 'Delete all',
      onConfirm: async () => {
        try {
          await deleteAllMyRecords();
          saved(emptyRecords());
        } catch (error) {
          showNotice('Not deleted', recordErrorMessage(error));
        }
      },
    });

  const header = <ScreenHeader title="Medical records" subtitle="Kept on this phone" fallbackHref="/explore" />;

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your records…" />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title="Sign in to use medical records"
            message="Your records are kept on this phone for your account only."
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
          <ErrorState title="We couldn’t load your records" onRetry={() => { setStatus('loading'); load(); }} />
        </Card>
      </Screen>
    );
  }

  const today = todayIso();
  const allergies = sortAllergies(records.allergies);
  const history = sortHistory(records.history);
  const vaccinations = sortVaccinations(records.vaccinations);
  const prescriptions = sortPrescriptions(records.prescriptions);
  const ongoing = history.filter((h) => h.kind === 'condition' && h.ongoing);
  const due = vaccinesDue(records.vaccinations, today);
  const hasAny =
    records.allergies.length > 0 ||
    records.history.length > 0 ||
    records.vaccinations.length > 0 ||
    records.prescriptions.length > 0 ||
    records.noKnownAllergies;

  const formProps = { onCancel: () => setEditing(null), onSaved: saved };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} header={header} onRefresh={load} scrollRef={scrollRef}>
        {/* At a glance: what a doctor or pharmacist asks first. */}
        <Card variant="hero">
          <AppText variant="overline" tone="onDarkMuted">
            Allergies
          </AppText>
          <AppText variant="bodyStrong" tone="onDark" style={styles.mt4}>
            {allergies.length
              ? allergies.map((a) => (a.severity === 'severe' ? `${a.name} (severe)` : a.name)).join(', ')
              : records.noKnownAllergies
                ? 'No known allergies'
                : 'Not recorded yet'}
          </AppText>
          <AppText variant="overline" tone="onDarkMuted" style={styles.mt12}>
            Ongoing conditions
          </AppText>
          <AppText variant="bodyStrong" tone="onDark" style={styles.mt4}>
            {ongoing.length ? ongoing.map((h) => h.name).join(', ') : 'None recorded'}
          </AppText>
          {due.overdue.length || due.upcoming.length ? (
            <>
              <AppText variant="overline" tone="onDarkMuted" style={styles.mt12}>
                Vaccine doses due
              </AppText>
              <AppText variant="bodyStrong" tone="onDark" style={styles.mt4}>
                {[
                  ...due.overdue.map((v) => `${v.name}: was due ${formatDate(v.nextDue)}`),
                  ...due.upcoming.slice(0, 2).map((v) => `${v.name}: ${formatDate(v.nextDue)}`),
                ].join('\n')}
              </AppText>
            </>
          ) : null}
        </Card>

        {FEATURES.medicalDocuments ? (
          <Pressable
            onPress={() => router.push('/medical-documents')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.docLink, styles.mt12, pressed && styles.pressed]}
          >
            <Ionicons name="document-attach-outline" size={24} color={colors.primary} />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">Medical documents</AppText>
              <AppText variant="caption" tone="muted">
                Photos of prescriptions, reports and scans
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
          </Pressable>
        ) : null}

        <View style={[styles.tabs, styles.mt16]} accessibilityRole="tablist">
          <TabButton label={`Allergies (${records.allergies.length})`} selected={tab === 'allergies'} onPress={() => switchTab('allergies')} />
          <TabButton label={`History (${records.history.length})`} selected={tab === 'history'} onPress={() => switchTab('history')} />
          <TabButton label={`Vaccines (${records.vaccinations.length})`} selected={tab === 'vaccines'} onPress={() => switchTab('vaccines')} />
          <TabButton
            label={`Prescriptions (${records.prescriptions.length})`}
            selected={tab === 'prescriptions'}
            onPress={() => switchTab('prescriptions')}
          />
        </View>

        <View onLayout={(ev) => (formY.current = ev.nativeEvent.layout.y)} />
        {editing?.tab === 'allergies' ? <AllergyForm key={editing.item?.id ?? 'new'} item={editing.item} {...formProps} /> : null}
        {editing?.tab === 'history' ? (
          <HistoryForm key={editing.item?.id ?? `new-${editing.kind}`} item={editing.item} kind={editing.kind} {...formProps} />
        ) : null}
        {editing?.tab === 'vaccines' ? <VaccinationForm key={editing.item?.id ?? 'new'} item={editing.item} {...formProps} /> : null}
        {editing?.tab === 'prescriptions' ? (
          <PrescriptionForm key={editing.item?.id ?? 'new'} item={editing.item} {...formProps} />
        ) : null}

        {tab === 'allergies' ? (
          <>
            {editing ? null : (
              <Button label="Add an allergy" icon="add" variant="secondary" onPress={() => startEdit({ tab: 'allergies', item: null })} style={styles.mt12} />
            )}
            {allergies.length === 0 ? (
              <Card style={styles.mt12}>
                <Pressable
                  onPress={toggleNoKnown}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: records.noKnownAllergies }}
                  style={styles.checkRow}
                >
                  <Ionicons
                    name={records.noKnownAllergies ? 'checkbox' : 'square-outline'}
                    size={24}
                    color={records.noKnownAllergies ? colors.primary : colors.textMuted}
                  />
                  <AppText variant="body" style={styles.flex}>
                    I have no known allergies
                  </AppText>
                </Pressable>
              </Card>
            ) : (
              <Card padded={false} style={styles.mt12}>
                {allergies.map((a, i) => (
                  <RecordRow
                    key={a.id}
                    first={i === 0}
                    title={a.name}
                    subtitle={[ALLERGY_KINDS[a.kind], a.reaction].filter(Boolean).join(' · ')}
                    notes={a.notes}
                    pill={<StatusPill label={SEVERITIES[a.severity]} tone={SEVERITY_TONE[a.severity]} />}
                    onPress={() => startEdit({ tab: 'allergies', item: a })}
                    onDelete={() => confirmRemove(a.name, () => deleteAllergy(a.id))}
                  />
                ))}
              </Card>
            )}
          </>
        ) : null}

        {tab === 'history' ? (
          <>
            {editing ? null : (
              <View style={[styles.addRow, styles.mt12]}>
                {HISTORY_KIND_ORDER.map((k) => (
                  <Button
                    key={k}
                    label={k === 'condition' ? 'Condition' : k === 'surgery' ? 'Operation' : 'Family'}
                    icon="add"
                    variant="secondary"
                    size="sm"
                    onPress={() => startEdit({ tab: 'history', item: null, kind: k })}
                  />
                ))}
              </View>
            )}
            {history.length === 0 ? (
              <Card style={styles.mt12}>
                <EmptyState
                  icon="document-text-outline"
                  title="No history yet"
                  message="Add long-term conditions, past operations or hospital stays, and illnesses that run in your family."
                />
              </Card>
            ) : (
              HISTORY_KIND_ORDER.filter((k) => history.some((h) => h.kind === k)).map((k) => (
                <View key={k}>
                  <SectionHeader title={HISTORY_KINDS[k].plural} />
                  <Card padded={false}>
                    {history
                      .filter((h) => h.kind === k)
                      .map((h, i) => (
                        <RecordRow
                          key={h.id}
                          first={i === 0}
                          title={h.name}
                          subtitle={historySubtitle(h)}
                          notes={h.notes}
                          pill={k === 'condition' ? <StatusPill label={h.ongoing ? 'Ongoing' : 'Past'} tone={h.ongoing ? 'info' : 'neutral'} /> : null}
                          onPress={() => startEdit({ tab: 'history', item: h, kind: h.kind })}
                          onDelete={() => confirmRemove(h.name, () => deleteHistory(h.id))}
                        />
                      ))}
                  </Card>
                </View>
              ))
            )}
          </>
        ) : null}

        {tab === 'vaccines' ? (
          <>
            {editing ? null : (
              <Button label="Add a vaccination" icon="add" variant="secondary" onPress={() => startEdit({ tab: 'vaccines', item: null })} style={styles.mt12} />
            )}
            {vaccinations.length === 0 ? (
              <Card style={styles.mt12}>
                <EmptyState
                  icon="shield-checkmark-outline"
                  title="No vaccinations yet"
                  message="Add the vaccines you’ve had, from your vaccination card or certificate, and when the next dose is due."
                />
              </Card>
            ) : (
              <Card padded={false} style={styles.mt12}>
                {vaccinations.map((v, i) => (
                  <RecordRow
                    key={v.id}
                    first={i === 0}
                    title={v.dose ? `${v.name}, ${v.dose}` : v.name}
                    subtitle={[v.givenOn ? `Given ${formatDate(v.givenOn)}` : 'Date not known', v.place].filter(Boolean).join(' · ')}
                    notes={[v.nextDue ? `Next dose due ${formatDate(v.nextDue)}` : '', v.notes].filter(Boolean).join('\n')}
                    pill={v.nextDue && v.nextDue < today ? <StatusPill label="Dose due" tone="warning" /> : null}
                    onPress={() => startEdit({ tab: 'vaccines', item: v })}
                    onDelete={() => confirmRemove(v.name, () => deleteVaccination(v.id))}
                  />
                ))}
              </Card>
            )}
          </>
        ) : null}

        {tab === 'prescriptions' ? (
          <>
            {editing ? null : (
              <Button label="Add a prescription" icon="add" variant="secondary" onPress={() => startEdit({ tab: 'prescriptions', item: null })} style={styles.mt12} />
            )}
            {prescriptions.length === 0 ? (
              <Card style={styles.mt12}>
                <EmptyState
                  icon="receipt-outline"
                  title="No prescriptions yet"
                  message="Copy the medicines from a prescription so you have them to hand at the pharmacy or your next visit."
                />
              </Card>
            ) : (
              <Card padded={false} style={styles.mt12}>
                {prescriptions.map((p, i) => (
                  <RecordRow
                    key={p.id}
                    first={i === 0}
                    title={p.reason ? `${formatDate(p.date)}: ${p.reason}` : formatDate(p.date)}
                    subtitle={p.doctor}
                    notes={[p.medicines, p.notes].filter(Boolean).join('\n')}
                    notesLines={6}
                    pill={null}
                    onPress={() => startEdit({ tab: 'prescriptions', item: p })}
                    onDelete={() => confirmRemove(`Prescription from ${formatDate(p.date)}`, () => deletePrescription(p.id))}
                  />
                ))}
              </Card>
            )}
            <AppText variant="caption" tone="subtle" style={styles.mt8}>
              Take medicines only as your doctor prescribed. To be reminded to take them, use Medicine reminders.
            </AppText>
          </>
        ) : null}

        {showLock ? (
          <Card style={styles.mt16}>
            <Pressable
              onPress={toggleLock}
              disabled={lockBusy}
              accessibilityRole="switch"
              accessibilityState={{ checked: lockOn, disabled: lockBusy }}
              style={styles.checkRow}
            >
              <Ionicons name={lockOn ? 'lock-closed' : 'lock-open-outline'} size={24} color={lockOn ? colors.primary : colors.textMuted} />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{lockOn ? 'Lock is on' : 'Lock these screens'}</AppText>
                <AppText variant="caption" tone="muted">
                  Ask for your fingerprint, face or phone screen lock before opening medical records, documents and
                  your journal.
                </AppText>
              </View>
              <Ionicons name={lockOn ? 'toggle' : 'toggle-outline'} size={36} color={lockOn ? colors.primary : colors.textMuted} />
            </Pressable>
          </Card>
        ) : null}

        <Card variant="outline" style={styles.mt16}>
          <AppText variant="caption" tone="muted">
            These are your own notes, to help you answer a doctor’s or pharmacist’s questions. The app doesn’t check them
            or give medical advice. In an emergency, call 112.
          </AppText>
        </Card>
        <AppText variant="caption" tone="subtle" style={styles.mt16}>
          Your medical records are kept on this phone for your account. They are not uploaded or backed up, and they
          won’t move to a new phone.
        </AppText>
        {hasAny ? (
          <Button label="Delete all my records" variant="ghost" size="sm" icon="trash-outline" onPress={removeAll} style={styles.mt8} />
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

function historySubtitle(h: HistoryItem): string {
  const parts: string[] = [];
  if (h.kind === 'family' && h.relation) parts.push(h.relation);
  if (h.year) parts.push(h.kind === 'condition' ? `Since ${h.year}` : String(h.year));
  return parts.join(' · ');
}

/* Pieces ----------------------------------------------------------------- */

function TabButton({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      style={[styles.tab, selected && styles.tabSelected]}
    >
      <AppText variant="bodyStrong" tone={selected ? 'primary' : 'muted'} numberOfLines={1}>
        {label}
      </AppText>
    </Pressable>
  );
}

function RecordRow({
  first,
  title,
  subtitle,
  notes,
  notesLines = 3,
  pill,
  onPress,
  onDelete,
}: {
  first: boolean;
  title: string;
  subtitle: string;
  notes: string;
  notesLines?: number;
  pill: React.ReactNode;
  onPress: () => void;
  onDelete: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityHint="Change this record"
      style={({ pressed }) => [styles.row, !first && styles.divider, pressed && styles.pressed]}
    >
      <View style={styles.flex}>
        <View style={styles.titleRow}>
          <AppText variant="bodyStrong" style={styles.shrink}>
            {title}
          </AppText>
          {pill}
        </View>
        {subtitle ? (
          <AppText variant="caption" tone="muted" style={styles.mt4}>
            {subtitle}
          </AppText>
        ) : null}
        {notes ? (
          <AppText variant="caption" tone="subtle" numberOfLines={notesLines} style={styles.mt4}>
            {notes}
          </AppText>
        ) : null}
      </View>
      <Pressable
        onPress={onDelete}
        accessibilityRole="button"
        accessibilityLabel={`Delete ${title}`}
        hitSlop={4}
        style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
      >
        <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
      </Pressable>
    </Pressable>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <AppText variant="caption" tone={selected ? 'primary' : 'muted'} style={styles.bold}>
        {label}
      </AppText>
    </Pressable>
  );
}

function FormButtons({ saving, isNew, onCancel, onSave }: { saving: boolean; isNew: boolean; onCancel: () => void; onSave: () => void }) {
  return (
    <View style={[styles.formButtons, styles.mt12]}>
      <Button label="Cancel" variant="ghost" onPress={onCancel} />
      <Button label={isNew ? 'Save' : 'Save changes'} icon="checkmark" loading={saving} onPress={onSave} />
    </View>
  );
}

function FormError({ error }: { error: string | null }) {
  return error ? (
    <AppText variant="caption" tone="danger">
      {error}
    </AppText>
  ) : null;
}

type FormProps<T> = { item: T | null; onCancel: () => void; onSaved: (r: MedicalRecords) => void };

/** Shared form state: the input, an error, and a save that validates first. */
function useRecordForm<I>(initial: I) {
  const [input, setInput] = useState<I>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<I>) => {
    setInput((prev) => ({ ...prev, ...patch }));
    setError(null);
  };
  const run = async (problem: string | null, action: () => Promise<MedicalRecords>, onSaved: (r: MedicalRecords) => void) => {
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      onSaved(await action());
    } catch (e) {
      setError(recordErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  return { input, set, error, setError, saving, run };
}

/* Forms ------------------------------------------------------------------ */

function AllergyForm({ item, onCancel, onSaved }: FormProps<Allergy>) {
  const f = useRecordForm<AllergyInput>(item ?? { kind: 'medicine', name: '', reaction: '', severity: 'unknown', notes: '' });
  const { input, set } = f;
  return (
    <Card style={styles.mt12}>
      <AppText variant="bodyStrong" style={styles.mb12}>
        {item ? 'Change allergy' : 'Add an allergy'}
      </AppText>
      <AppText variant="caption" style={styles.label}>
        Type
      </AppText>
      <View style={[styles.chips, styles.mb12]}>
        {(Object.keys(ALLERGY_KINDS) as AllergyKind[]).map((k) => (
          <Chip key={k} label={ALLERGY_KINDS[k]} selected={input.kind === k} onPress={() => set({ kind: k })} />
        ))}
      </View>
      <TextField
        label="Allergic to"
        value={input.name}
        onChangeText={(v) => set({ name: v })}
        placeholder={input.kind === 'medicine' ? 'e.g. Penicillin' : input.kind === 'food' ? 'e.g. Peanuts' : 'e.g. Dust'}
        maxLength={RECORD_LIMITS.nameMax}
      />
      <TextField
        label="Reaction (optional)"
        value={input.reaction}
        onChangeText={(v) => set({ reaction: v })}
        placeholder="e.g. Rash, swelling, breathing trouble"
        maxLength={RECORD_LIMITS.detailMax}
      />
      <AppText variant="caption" style={styles.label}>
        How bad
      </AppText>
      <View style={[styles.chips, styles.mb12]}>
        {(Object.keys(SEVERITIES) as Severity[]).map((s) => (
          <Chip key={s} label={SEVERITIES[s]} selected={input.severity === s} onPress={() => set({ severity: s })} />
        ))}
      </View>
      <TextField
        label="Notes (optional)"
        value={input.notes}
        onChangeText={(v) => set({ notes: v })}
        placeholder="e.g. Found in 2019 by Dr Sen"
        multiline
        maxLength={RECORD_LIMITS.notesMax}
      />
      <FormError error={f.error} />
      <FormButtons
        saving={f.saving}
        isNew={!item}
        onCancel={onCancel}
        onSave={() => f.run(validateAllergy(input), () => saveAllergy(input, item?.id), onSaved)}
      />
    </Card>
  );
}

function HistoryForm({ item, kind, onCancel, onSaved }: FormProps<HistoryItem> & { kind: HistoryKind }) {
  const f = useRecordForm<HistoryInput>(item ?? { kind, name: '', year: null, ongoing: true, relation: '', notes: '' });
  const { input, set } = f;
  const [yearText, setYearText] = useState(item?.year ? String(item.year) : '');

  const save = () => {
    const t = yearText.trim();
    const year = t === '' ? null : /^\d{4}$/.test(t) ? Number(t) : -1;
    const next = { ...input, year };
    return f.run(validateHistory(next), () => saveHistory(next, item?.id), onSaved);
  };

  const meta = HISTORY_KINDS[input.kind];
  return (
    <Card style={styles.mt12}>
      <AppText variant="bodyStrong" style={styles.mb12}>
        {item ? `Change: ${meta.label.toLowerCase()}` : `Add: ${meta.label.toLowerCase()}`}
      </AppText>
      <TextField
        label={input.kind === 'family' ? 'Illness' : 'Name'}
        value={input.name}
        onChangeText={(v) => set({ name: v })}
        placeholder={meta.example}
        maxLength={RECORD_LIMITS.nameMax}
      />
      {input.kind === 'family' ? (
        <TextField
          label="Who (optional)"
          value={input.relation}
          onChangeText={(v) => set({ relation: v })}
          placeholder="e.g. Father, grandmother"
          maxLength={RECORD_LIMITS.detailMax}
        />
      ) : (
        <TextField
          label={input.kind === 'condition' ? 'Since which year (optional)' : 'Year (optional)'}
          value={yearText}
          onChangeText={(v) => {
            setYearText(v);
            f.setError(null);
          }}
          placeholder="e.g. 2018"
          keyboardType="number-pad"
          maxLength={4}
        />
      )}
      {input.kind === 'condition' ? (
        <View style={[styles.chips, styles.mb12]}>
          <Chip label="Ongoing" selected={input.ongoing} onPress={() => set({ ongoing: true })} />
          <Chip label="In the past" selected={!input.ongoing} onPress={() => set({ ongoing: false })} />
        </View>
      ) : null}
      <TextField
        label="Notes (optional)"
        value={input.notes}
        onChangeText={(v) => set({ notes: v })}
        placeholder="e.g. Hospital, doctor, treatment"
        multiline
        maxLength={RECORD_LIMITS.notesMax}
      />
      <FormError error={f.error} />
      <FormButtons saving={f.saving} isNew={!item} onCancel={onCancel} onSave={save} />
    </Card>
  );
}

/** Reads a DD/MM/YYYY field: null when blank, an ISO date, or undefined when it isn't a real date. */
function dateField(text: string, required: boolean, label: string): { value: string | null; problem: string | null } {
  const v = parseDmy(text);
  if (v === undefined) return { value: null, problem: `Enter ${label} as DD/MM/YYYY.` };
  if (v === null && required) return { value: null, problem: `Enter ${label} as DD/MM/YYYY.` };
  return { value: v, problem: null };
}

function VaccinationForm({ item, onCancel, onSaved }: FormProps<Vaccination>) {
  const f = useRecordForm<VaccinationInput>(
    item ?? { name: '', dose: '', givenOn: null, place: '', nextDue: null, notes: '' },
  );
  const { input, set } = f;
  const [givenText, setGivenText] = useState(toDmy(item?.givenOn ?? null));
  const [dueText, setDueText] = useState(toDmy(item?.nextDue ?? null));

  const save = () => {
    const given = dateField(givenText, false, 'the date given');
    const due = dateField(dueText, false, 'the next due date');
    const next = { ...input, givenOn: given.value, nextDue: due.value };
    return f.run(given.problem ?? due.problem ?? validateVaccination(next), () => saveVaccination(next, item?.id), onSaved);
  };

  return (
    <Card style={styles.mt12}>
      <AppText variant="bodyStrong" style={styles.mb12}>
        {item ? 'Change vaccination' : 'Add a vaccination'}
      </AppText>
      {item ? null : (
        <View style={[styles.chips, styles.mb12]}>
          {COMMON_VACCINES.map((v) => (
            <Chip key={v} label={v} selected={input.name === v} onPress={() => set({ name: v })} />
          ))}
        </View>
      )}
      <TextField
        label="Vaccine"
        value={input.name}
        onChangeText={(v) => set({ name: v })}
        placeholder="Choose above or type the name"
        maxLength={RECORD_LIMITS.nameMax}
      />
      <TextField
        label="Dose (optional)"
        value={input.dose}
        onChangeText={(v) => set({ dose: v })}
        placeholder="e.g. Dose 2, Booster"
        maxLength={RECORD_LIMITS.detailMax}
      />
      <View style={styles.dateRow}>
        <View style={styles.flex}>
          <TextField
            label="Date given"
            value={givenText}
            onChangeText={(v) => {
              setGivenText(v);
              f.setError(null);
            }}
            placeholder="DD/MM/YYYY"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
          />
        </View>
        <View style={styles.flex}>
          <TextField
            label="Next dose due"
            value={dueText}
            onChangeText={(v) => {
              setDueText(v);
              f.setError(null);
            }}
            placeholder="DD/MM/YYYY"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
          />
        </View>
      </View>
      <AppText variant="caption" tone="subtle" style={styles.hint}>
        Both dates are optional. Copy them from your vaccination card or certificate.
      </AppText>
      <TextField
        label="Where (optional)"
        value={input.place}
        onChangeText={(v) => set({ place: v })}
        placeholder="e.g. Ward health centre"
        maxLength={RECORD_LIMITS.detailMax}
      />
      <TextField
        label="Notes (optional)"
        value={input.notes}
        onChangeText={(v) => set({ notes: v })}
        placeholder="e.g. Batch number"
        multiline
        maxLength={RECORD_LIMITS.notesMax}
      />
      <FormError error={f.error} />
      <FormButtons saving={f.saving} isNew={!item} onCancel={onCancel} onSave={save} />
    </Card>
  );
}

function PrescriptionForm({ item, onCancel, onSaved }: FormProps<Prescription>) {
  const f = useRecordForm<PrescriptionInput>(
    item ?? { date: todayIso(), doctor: '', reason: '', medicines: '', notes: '' },
  );
  const { input, set } = f;
  const [dateText, setDateText] = useState(toDmy(item?.date ?? todayIso()));

  const save = () => {
    const d = dateField(dateText, true, 'the prescription date');
    const next = { ...input, date: d.value ?? '' };
    return f.run(d.problem ?? validatePrescription(next), () => savePrescription(next, item?.id), onSaved);
  };

  return (
    <Card style={styles.mt12}>
      <AppText variant="bodyStrong" style={styles.mb12}>
        {item ? 'Change prescription' : 'Add a prescription'}
      </AppText>
      <TextField
        label="Date on the prescription"
        value={dateText}
        onChangeText={(v) => {
          setDateText(v);
          f.setError(null);
        }}
        placeholder="DD/MM/YYYY"
        keyboardType="numbers-and-punctuation"
        maxLength={10}
      />
      <TextField
        label="Doctor (optional)"
        value={input.doctor}
        onChangeText={(v) => set({ doctor: v })}
        placeholder="e.g. Dr A. Sen, City Clinic"
        maxLength={RECORD_LIMITS.detailMax}
      />
      <TextField
        label="For (optional)"
        value={input.reason}
        onChangeText={(v) => set({ reason: v })}
        placeholder="e.g. Chest infection"
        maxLength={RECORD_LIMITS.detailMax}
      />
      <TextField
        label="Medicines"
        value={input.medicines}
        onChangeText={(v) => set({ medicines: v })}
        placeholder={'One per line, as written, e.g.\nAmoxicillin 500 mg, 1 tablet 3 times a day for 5 days'}
        multiline
        maxLength={RECORD_LIMITS.medicinesMax}
        style={styles.textArea}
        textAlignVertical="top"
      />
      <TextField
        label="Notes (optional)"
        value={input.notes}
        onChangeText={(v) => set({ notes: v })}
        placeholder="e.g. Follow-up in 2 weeks"
        multiline
        maxLength={RECORD_LIMITS.notesMax}
      />
      <FormError error={f.error} />
      <FormButtons saving={f.saving} isNew={!item} onCancel={onCancel} onSave={save} />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  bold: { fontWeight: '700' },
  label: { fontWeight: '700', color: colors.text, marginBottom: space.xs + 2 },
  hint: { marginTop: -space.sm, marginBottom: space.md },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  mb12: { marginBottom: space.md },
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 4,
  },
  tab: {
    flexBasis: '48%',
    flexGrow: 1,
    minHeight: touch.min,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    paddingHorizontal: space.sm,
  },
  tabSelected: { backgroundColor: colors.primarySoft },
  addRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  dateRow: { flexDirection: 'row', gap: space.md },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: touch.min },
  docLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: touch.min,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingLeft: space.lg, paddingVertical: space.md, minHeight: touch.min },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { opacity: 0.7 },
  iconButton: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    minHeight: touch.min,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  textArea: { minHeight: 110 },
  formButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
});
