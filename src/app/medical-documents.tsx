import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { LockGate } from '@/components/LockGate';
import { confirmDestructive, showNotice } from '@/lib/confirm';
import { FEATURES } from '@/lib/features';
import { useT } from '@/lib/i18n';
import { SignedOutError } from '@/services/healthProfileService';
import {
  DOCUMENT_LIMITS,
  DocumentInput,
  DocumentKind,
  MedicalDocument,
  PickResult,
  PickedImage,
  addDocument,
  chooseFromGallery,
  deleteAllMyDocuments,
  deleteDocument,
  discardPicked,
  documentUri,
  documentsAvailable,
  listMyDocuments,
  takePhoto,
  updateDocument,
  validateDocument,
} from '@/services/medicalDocumentsService';
import { formatDate, parseDmy, recordErrorMessage, toDmy, todayIso } from '@/services/medicalRecordsService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  TextField,
  colors,
  radius,
  space,
  touch,
} from '@/ui';

/**
 * Medical documents (Milestone 4): photos of prescriptions, reports and
 * scans, kept in the app's private folder on this phone.
 */

export default function MedicalDocumentsScreen() {
  const title = useT().docs.title;
  if (!FEATURES.medicalDocuments) return <FeatureUnavailable title={title} fallbackHref="/medical-records" />;
  return (
    <LockGate title={title} fallbackHref="/medical-records">
      <MedicalDocuments />
    </LockGate>
  );
}

type Draft = { image: PickedImage; doc: null } | { image: null; doc: MedicalDocument };

function MedicalDocuments() {
  const t = useT();
  const w = t.docs;
  const fmt = (iso: string) => formatDate(iso, t.dates.monthsShort);
  const router = useRouter();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'signedOut'>('loading');
  const [userId, setUserId] = useState('');
  const [docs, setDocs] = useState<MedicalDocument[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [viewing, setViewing] = useState<MedicalDocument | null>(null);
  const [picking, setPicking] = useState(false);
  const available = documentsAvailable();

  const load = useCallback(async () => {
    try {
      const r = await listMyDocuments();
      setUserId(r.userId);
      setDocs(r.documents);
      setStatus('ready');
    } catch (error) {
      if (error instanceof SignedOutError) {
        setStatus('signedOut');
        return;
      }
      console.log('Documents load error:', error);
      setStatus('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const pick = async (how: () => Promise<PickResult>) => {
    if (picking) return;
    setPicking(true);
    try {
      const r = await how();
      if ('image' in r) setDraft({ image: r.image, doc: null });
      else if ('denied' in r) {
        showNotice(w.cameraTitle, w.cameraBody);
      }
    } catch (error) {
      showNotice(w.couldntOpen, recordErrorMessage(error));
    } finally {
      setPicking(false);
    }
  };

  const remove = (d: MedicalDocument) =>
    confirmDestructive({
      title: w.deleteTitle,
      message: w.deleteBody(d.title, fmt(d.date)),
      onConfirm: async () => {
        try {
          setDocs(await deleteDocument(d.id));
          setViewing(null);
        } catch (error) {
          showNotice(w.notDeleted, recordErrorMessage(error));
        }
      },
    });

  const removeAll = () =>
    confirmDestructive({
      title: w.deleteAllTitle,
      message: w.deleteAllBody(docs.length),
      confirmLabel: w.deleteAll,
      onConfirm: async () => {
        try {
          await deleteAllMyDocuments();
          setDocs([]);
        } catch (error) {
          showNotice(w.notDeleted, recordErrorMessage(error));
        }
      },
    });

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/medical-records" />;

  if (!available) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="cloud-download-outline"
            title={w.updateTitle}
            message={w.updateBody}
          />
        </Card>
      </Screen>
    );
  }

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
          <ErrorState title={w.loadError} onRetry={() => { setStatus('loading'); load(); }} />
        </Card>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} header={header} onRefresh={load}>
        {draft ? (
          <DocumentForm
            key={draft.doc?.id ?? draft.image?.uri}
            draft={draft}
            userId={userId}
            onCancel={() => {
              if (draft.image) discardPicked(draft.image);
              setDraft(null);
            }}
            onSaved={(next) => {
              setDocs(next);
              setDraft(null);
            }}
          />
        ) : (
          <View style={styles.addRow}>
            <Button label={w.takePhoto} icon="camera-outline" onPress={() => pick(takePhoto)} loading={picking} style={styles.flex} />
            <Button label={w.fromGallery} icon="images-outline" variant="secondary" onPress={() => pick(chooseFromGallery)} style={styles.flex} />
          </View>
        )}

        {docs.length === 0 ? (
          <Card style={styles.mt16}>
            <EmptyState
              icon="document-attach-outline"
              title={w.emptyTitle}
              message={w.emptyBody}
            />
          </Card>
        ) : (
          <View style={[styles.grid, styles.mt16]}>
            {docs.map((d) => (
              <Pressable
                key={d.id}
                onPress={() => setViewing(d)}
                accessibilityRole="button"
                accessibilityLabel={w.tileA11y(d.title, w.kinds[d.kind], fmt(d.date))}
                style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
              >
                <Image source={{ uri: documentUri(userId, d) }} style={styles.thumb} contentFit="cover" transition={100} />
                <View style={styles.tileText}>
                  <AppText variant="bodyStrong" numberOfLines={1}>
                    {d.title}
                  </AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>
                    {fmt(d.date)} · {w.kinds[d.kind]}
                  </AppText>
                </View>
              </Pressable>
            ))}
          </View>
        )}

        <AppText variant="caption" tone="subtle" style={styles.mt16}>
          {w.storageNote}
        </AppText>
        {docs.length > 0 ? (
          <Button label={w.deleteAllMine} variant="ghost" size="sm" icon="trash-outline" onPress={removeAll} style={styles.mt8} />
        ) : null}
      </Screen>

      <Viewer
        doc={viewing}
        userId={userId}
        onClose={() => setViewing(null)}
        onEdit={(d) => {
          setViewing(null);
          setDraft({ image: null, doc: d });
        }}
        onDelete={remove}
      />
    </KeyboardAvoidingView>
  );
}

/* Viewer ----------------------------------------------------------------- */

function Viewer({
  doc,
  userId,
  onClose,
  onEdit,
  onDelete,
}: {
  doc: MedicalDocument | null;
  userId: string;
  onClose: () => void;
  onEdit: (d: MedicalDocument) => void;
  onDelete: (d: MedicalDocument) => void;
}) {
  const t = useT();
  const w = t.docs;
  return (
    <Modal visible={doc !== null} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {doc ? (
        <SafeAreaView style={styles.viewer}>
          <View style={styles.viewerBar}>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={w.close} style={styles.viewerIcon}>
              <Ionicons name="close" size={26} color={colors.textOnDark} />
            </Pressable>
            <View style={styles.flex}>
              <AppText variant="bodyStrong" tone="onDark" numberOfLines={1}>
                {doc.title}
              </AppText>
              <AppText variant="caption" tone="onDarkMuted" numberOfLines={1}>
                {formatDate(doc.date, t.dates.monthsShort)} · {w.kinds[doc.kind]}
              </AppText>
            </View>
            <Pressable onPress={() => onEdit(doc)} accessibilityRole="button" accessibilityLabel={w.changeDetails} style={styles.viewerIcon}>
              <Ionicons name="create-outline" size={24} color={colors.textOnDark} />
            </Pressable>
            <Pressable onPress={() => onDelete(doc)} accessibilityRole="button" accessibilityLabel={w.deleteDoc} style={styles.viewerIcon}>
              <Ionicons name="trash-outline" size={24} color={colors.textOnDark} />
            </Pressable>
          </View>
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.viewerBody}
            maximumZoomScale={4}
            minimumZoomScale={1}
            centerContent
          >
            <Image
              source={{ uri: documentUri(userId, doc) }}
              style={{ width: '100%', aspectRatio: doc.width && doc.height ? doc.width / doc.height : 0.75 }}
              contentFit="contain"
              accessibilityLabel={doc.title}
            />
            {doc.notes ? (
              <AppText variant="body" tone="onDarkMuted" style={styles.mt12}>
                {doc.notes}
              </AppText>
            ) : null}
          </ScrollView>
        </SafeAreaView>
      ) : null}
    </Modal>
  );
}

/* Form ------------------------------------------------------------------- */

function DocumentForm({
  draft,
  userId,
  onCancel,
  onSaved,
}: {
  draft: Draft;
  userId: string;
  onCancel: () => void;
  onSaved: (docs: MedicalDocument[]) => void;
}) {
  const w = useT().docs;
  const existing = draft.doc;
  const [input, setInput] = useState<DocumentInput>(
    existing ?? { kind: 'prescription', title: '', date: todayIso(), notes: '' },
  );
  const [dateText, setDateText] = useState(toDmy(existing?.date ?? todayIso()));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<DocumentInput>) => {
    setInput((prev) => ({ ...prev, ...patch }));
    setError(null);
  };

  const save = async () => {
    const date = parseDmy(dateText);
    if (!date) {
      setError(w.errDate);
      return;
    }
    // An empty name falls back to the type, e.g. "Test report".
    const next = { ...input, date, title: input.title.trim() || w.kinds[input.kind] };
    const problem = validateDocument(next);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      onSaved(existing ? await updateDocument(existing.id, next) : await addDocument(next, draft.image!));
    } catch (e) {
      setError(recordErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const previewUri = draft.image?.uri ?? (existing ? documentUri(userId, existing) : '');
  return (
    <Card>
      <AppText variant="bodyStrong" style={styles.mb12}>
        {existing ? w.changeDetails : w.saveDoc}
      </AppText>
      {previewUri ? <Image source={{ uri: previewUri }} style={styles.preview} contentFit="contain" /> : null}
      <AppText variant="caption" style={styles.label}>
        {w.type}
      </AppText>
      <View style={[styles.chips, styles.mb12]}>
        {(Object.keys(w.kinds) as DocumentKind[]).map((k) => (
          <Pressable
            key={k}
            onPress={() => set({ kind: k })}
            accessibilityRole="radio"
            accessibilityState={{ checked: input.kind === k }}
            style={[styles.chip, input.kind === k && styles.chipSelected]}
          >
            <AppText variant="caption" tone={input.kind === k ? 'primary' : 'muted'} style={styles.bold}>
              {w.kinds[k]}
            </AppText>
          </Pressable>
        ))}
      </View>
      <TextField
        label={w.nameOpt}
        value={input.title}
        onChangeText={(v) => set({ title: v })}
        placeholder={w.eg(input.kind === 'report' ? w.egReport : w.kinds[input.kind])}
        maxLength={DOCUMENT_LIMITS.titleMax}
      />
      <TextField
        label={w.dateOnDoc}
        value={dateText}
        onChangeText={(v) => {
          setDateText(v);
          setError(null);
        }}
        placeholder="DD/MM/YYYY"
        keyboardType="numbers-and-punctuation"
        maxLength={10}
      />
      <TextField
        label={w.notesOpt}
        value={input.notes}
        onChangeText={(v) => set({ notes: v })}
        placeholder={w.egNotes}
        multiline
        maxLength={DOCUMENT_LIMITS.notesMax}
      />
      {error ? (
        <AppText variant="caption" tone="danger">
          {error}
        </AppText>
      ) : null}
      <View style={[styles.formButtons, styles.mt12]}>
        <Button label={w.cancel} variant="ghost" onPress={onCancel} />
        <Button label={existing ? w.saveChanges : w.save} icon="checkmark" loading={saving} onPress={save} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  label: { fontWeight: '700', color: colors.text, marginBottom: space.xs + 2 },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  mb12: { marginBottom: space.md },
  addRow: { flexDirection: 'row', gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: {
    width: '47%',
    flexGrow: 1,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  thumb: { width: '100%', aspectRatio: 1, backgroundColor: colors.border },
  tileText: { padding: space.sm, gap: 2 },
  pressed: { opacity: 0.7 },
  preview: { width: '100%', height: 220, borderRadius: radius.md, backgroundColor: colors.border, marginBottom: space.md },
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
  viewer: { flex: 1, backgroundColor: '#000' },
  viewerBar: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm, paddingVertical: space.sm },
  viewerIcon: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  viewerBody: { flexGrow: 1, justifyContent: 'center', padding: space.md },
});
