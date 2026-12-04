import React, { useCallback, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { confirmDestructive, showNotice } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import { SignedOutError } from '@/services/healthProfileService';
import {
  ALLERGY_KINDS,
  Allergy,
  AllergyInput,
  AllergyKind,
  HISTORY_KINDS,
  HISTORY_KIND_ORDER,
  HistoryInput,
  HistoryItem,
  HistoryKind,
  MedicalRecords,
  RECORD_LIMITS,
  SEVERITIES,
  Severity,
  deleteAllMyRecords,
  deleteAllergy,
  deleteHistory,
  getMyRecords,
  recordErrorMessage,
  saveAllergy,
  saveHistory,
  setNoKnownAllergies,
  sortAllergies,
  sortHistory,
  validateAllergy,
  validateHistory,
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
 * Medical records (Milestone 4): medical history and allergies, kept on this
 * phone only. The user's own notes; the app gives no advice.
 */

type Tab = 'allergies' | 'history';
type Editing = { tab: 'allergies'; item: Allergy | null } | { tab: 'history'; item: HistoryItem | null; kind: HistoryKind };

const SEVERITY_TONE: Record<Severity, 'danger' | 'warning' | 'neutral'> = {
  severe: 'danger',
  moderate: 'warning',
  mild: 'neutral',
  unknown: 'neutral',
};

export default function MedicalRecordsScreen() {
  if (!FEATURES.medicalRecords) return <FeatureUnavailable title="Medical records" fallbackHref="/explore" />;
  return <MedicalRecordsView />;
}

function MedicalRecordsView() {
  const router = useRouter();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'signedOut'>('loading');
  const [records, setRecords] = useState<MedicalRecords>({ history: [], allergies: [], noKnownAllergies: false });
  const [tab, setTab] = useState<Tab>('allergies');
  const [editing, setEditing] = useState<Editing | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const formY = useRef(0);

  const load = useCallback(async () => {
    try {
      setRecords(await getMyRecords());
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

  const removeAllergy = (a: Allergy) =>
    confirmDestructive({
      title: 'Delete this allergy?',
      message: `${a.name}. This can’t be undone.`,
      onConfirm: async () => {
        try {
          setRecords(await deleteAllergy(a.id));
          setEditing(null);
        } catch (error) {
          showNotice('Not deleted', recordErrorMessage(error));
        }
      },
    });

  const removeHistory = (h: HistoryItem) =>
    confirmDestructive({
      title: 'Delete this record?',
      message: `${h.name}. This can’t be undone.`,
      onConfirm: async () => {
        try {
          setRecords(await deleteHistory(h.id));
          setEditing(null);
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

  const removeAll = () =>
    confirmDestructive({
      title: 'Delete all your medical records?',
      message: 'Your medical history and allergies on this phone will be removed. This can’t be undone.',
      confirmLabel: 'Delete all',
      onConfirm: async () => {
        try {
          await deleteAllMyRecords();
          setRecords({ history: [], allergies: [], noKnownAllergies: false });
          setEditing(null);
        } catch (error) {
          showNotice('Not deleted', recordErrorMessage(error));
        }
      },
    });

  const header = <ScreenHeader title="Medical records" subtitle="History and allergies" fallbackHref="/explore" />;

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

  const allergies = sortAllergies(records.allergies);
  const history = sortHistory(records.history);
  const ongoing = history.filter((h) => h.kind === 'condition' && h.ongoing);
  const hasAny = records.allergies.length > 0 || records.history.length > 0 || records.noKnownAllergies;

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
        </Card>

        <View style={[styles.tabs, styles.mt16]} accessibilityRole="tablist">
          <TabButton label={`Allergies (${records.allergies.length})`} selected={tab === 'allergies'} onPress={() => switchTab('allergies')} />
          <TabButton label={`History (${records.history.length})`} selected={tab === 'history'} onPress={() => switchTab('history')} />
        </View>

        <View onLayout={(ev) => (formY.current = ev.nativeEvent.layout.y)} />
        {editing?.tab === 'allergies' ? (
          <AllergyForm
            key={editing.item?.id ?? 'new'}
            item={editing.item}
            onCancel={() => setEditing(null)}
            onSaved={(r) => {
              setRecords(r);
              setEditing(null);
            }}
          />
        ) : null}
        {editing?.tab === 'history' ? (
          <HistoryForm
            key={editing.item?.id ?? `new-${editing.kind}`}
            item={editing.item}
            kind={editing.kind}
            onCancel={() => setEditing(null)}
            onSaved={(r) => {
              setRecords(r);
              setEditing(null);
            }}
          />
        ) : null}

        {tab === 'allergies' ? (
          <>
            {editing ? null : (
              <Button
                label="Add an allergy"
                icon="add"
                variant="secondary"
                onPress={() => startEdit({ tab: 'allergies', item: null })}
                style={styles.mt12}
              />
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
                    onDelete={() => removeAllergy(a)}
                  />
                ))}
              </Card>
            )}
          </>
        ) : (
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
                          onDelete={() => removeHistory(h)}
                        />
                      ))}
                  </Card>
                </View>
              ))
            )}
          </>
        )}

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
      <AppText variant="bodyStrong" tone={selected ? 'primary' : 'muted'}>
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
  pill,
  onPress,
  onDelete,
}: {
  first: boolean;
  title: string;
  subtitle: string;
  notes: string;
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
          <AppText variant="caption" tone="subtle" numberOfLines={3} style={styles.mt4}>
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

/* Forms ------------------------------------------------------------------ */

function AllergyForm({ item, onCancel, onSaved }: { item: Allergy | null; onCancel: () => void; onSaved: (r: MedicalRecords) => void }) {
  const [input, setInput] = useState<AllergyInput>(
    item ?? { kind: 'medicine', name: '', reaction: '', severity: 'unknown', notes: '' },
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<AllergyInput>) => {
    setInput((prev) => ({ ...prev, ...patch }));
    setError(null);
  };

  const save = async () => {
    const problem = validateAllergy(input);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      onSaved(await saveAllergy(input, item?.id));
    } catch (e) {
      setError(recordErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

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
      {error ? (
        <AppText variant="caption" tone="danger">
          {error}
        </AppText>
      ) : null}
      <FormButtons saving={saving} isNew={!item} onCancel={onCancel} onSave={save} />
    </Card>
  );
}

function HistoryForm({
  item,
  kind,
  onCancel,
  onSaved,
}: {
  item: HistoryItem | null;
  kind: HistoryKind;
  onCancel: () => void;
  onSaved: (r: MedicalRecords) => void;
}) {
  const [input, setInput] = useState<HistoryInput>(
    item ?? { kind, name: '', year: null, ongoing: true, relation: '', notes: '' },
  );
  const [yearText, setYearText] = useState(item?.year ? String(item.year) : '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<HistoryInput>) => {
    setInput((prev) => ({ ...prev, ...patch }));
    setError(null);
  };

  const save = async () => {
    const t = yearText.trim();
    const year = t === '' ? null : /^\d{4}$/.test(t) ? Number(t) : NaN;
    const next = { ...input, year: Number.isNaN(year) ? -1 : year };
    const problem = validateHistory(next);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      onSaved(await saveHistory(next, item?.id));
    } catch (e) {
      setError(recordErrorMessage(e));
    } finally {
      setSaving(false);
    }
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
            setError(null);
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
      {error ? (
        <AppText variant="caption" tone="danger">
          {error}
        </AppText>
      ) : null}
      <FormButtons saving={saving} isNew={!item} onCancel={onCancel} onSave={save} />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  bold: { fontWeight: '700' },
  label: { fontWeight: '700', color: colors.text, marginBottom: space.xs + 2 },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  mb12: { marginBottom: space.md },
  tabs: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, padding: 4 },
  tab: { flex: 1, minHeight: touch.min, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  tabSelected: { backgroundColor: colors.primarySoft },
  addRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: touch.min },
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
  formButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
});
