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
import { SignedOutError } from '@/services/healthProfileService';
import {
  DOCUMENT_KINDS,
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
  if (!FEATURES.medicalDocuments) return <FeatureUnavailable title="Medical documents" fallbackHref="/medical-records" />;
  return (
    <LockGate title="Medical documents" fallbackHref="/medical-records">
      <MedicalDocuments />
    </LockGate>
  );
}

type Draft = { image: PickedImage; doc: null } | { image: null; doc: MedicalDocument };

function MedicalDocuments() {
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
        showNotice(
          'Camera not allowed',
          'To photograph a document, allow camera access for Chalega Kolkata in your phone’s settings. You can also choose a photo from your gallery.',
        );
      }
    } catch (error) {
      showNotice('Couldn’t open', recordErrorMessage(error));
    } finally {
      setPicking(false);
    }
  };

  const remove = (d: MedicalDocument) =>
    confirmDestructive({
      title: 'Delete this document?',
      message: `${d.title} (${formatDate(d.date)}). The photo will be removed from this phone. This can’t be undone.`,
      onConfirm: async () => {
        try {
          setDocs(await deleteDocument(d.id));
          setViewing(null);
        } catch (error) {
          showNotice('Not deleted', recordErrorMessage(error));
        }
      },
    });

  const removeAll = () =>
    confirmDestructive({
      title: 'Delete all your documents?',
      message: `All ${docs.length} document photos on this phone will be removed. This can’t be undone.`,
      confirmLabel: 'Delete all',
      onConfirm: async () => {
        try {
          await deleteAllMyDocuments();
          setDocs([]);
        } catch (error) {
          showNotice('Not deleted', recordErrorMessage(error));
        }
      },
    });

  const header = <ScreenHeader title="Medical documents" subtitle="Kept on this phone" fallbackHref="/medical-records" />;

  if (!available) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="cloud-download-outline"
            title="Update the app to add documents"
            message="This version of the app can’t store document photos yet. Your other medical records still work."
          />
        </Card>
      </Screen>
    );
  }

  if (status === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your documents…" />
      </Screen>
    );
  }

  if (status === 'signedOut') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-outline"
            title="Sign in to use medical documents"
            message="Your documents are kept on this phone for your account only."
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
          <ErrorState title="We couldn’t load your documents" onRetry={() => { setStatus('loading'); load(); }} />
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
            <Button label="Take a photo" icon="camera-outline" onPress={() => pick(takePhoto)} loading={picking} style={styles.flex} />
            <Button label="From gallery" icon="images-outline" variant="secondary" onPress={() => pick(chooseFromGallery)} style={styles.flex} />
          </View>
        )}

        {docs.length === 0 ? (
          <Card style={styles.mt16}>
            <EmptyState
              icon="document-attach-outline"
              title="No documents yet"
              message="Photograph prescriptions, test reports, scans and discharge summaries so you have them at your next visit."
            />
          </Card>
        ) : (
          <View style={[styles.grid, styles.mt16]}>
            {docs.map((d) => (
              <Pressable
                key={d.id}
                onPress={() => setViewing(d)}
                accessibilityRole="button"
                accessibilityLabel={`${d.title}, ${DOCUMENT_KINDS[d.kind]}, ${formatDate(d.date)}`}
                style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
              >
                <Image source={{ uri: documentUri(userId, d) }} style={styles.thumb} contentFit="cover" transition={100} />
                <View style={styles.tileText}>
                  <AppText variant="bodyStrong" numberOfLines={1}>
                    {d.title}
                  </AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>
                    {formatDate(d.date)} · {DOCUMENT_KINDS[d.kind]}
                  </AppText>
                </View>
              </Pressable>
            ))}
          </View>
        )}

        <AppText variant="caption" tone="subtle" style={styles.mt16}>
          Document photos are kept in this app’s private storage on this phone, for your account. They don’t appear in
          your gallery, aren’t uploaded or backed up, and are lost if you uninstall the app or change phones.
        </AppText>
        {docs.length > 0 ? (
          <Button label="Delete all my documents" variant="ghost" size="sm" icon="trash-outline" onPress={removeAll} style={styles.mt8} />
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
  return (
    <Modal visible={doc !== null} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {doc ? (
        <SafeAreaView style={styles.viewer}>
          <View style={styles.viewerBar}>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.viewerIcon}>
              <Ionicons name="close" size={26} color={colors.textOnDark} />
            </Pressable>
            <View style={styles.flex}>
              <AppText variant="bodyStrong" tone="onDark" numberOfLines={1}>
                {doc.title}
              </AppText>
              <AppText variant="caption" tone="onDarkMuted" numberOfLines={1}>
                {formatDate(doc.date)} · {DOCUMENT_KINDS[doc.kind]}
              </AppText>
            </View>
            <Pressable onPress={() => onEdit(doc)} accessibilityRole="button" accessibilityLabel="Change details" style={styles.viewerIcon}>
              <Ionicons name="create-outline" size={24} color={colors.textOnDark} />
            </Pressable>
            <Pressable onPress={() => onDelete(doc)} accessibilityRole="button" accessibilityLabel="Delete document" style={styles.viewerIcon}>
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
      setError('Enter the date as DD/MM/YYYY.');
      return;
    }
    // An empty name falls back to the type, e.g. "Test report".
    const next = { ...input, date, title: input.title.trim() || DOCUMENT_KINDS[input.kind] };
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
        {existing ? 'Change details' : 'Save this document'}
      </AppText>
      {previewUri ? <Image source={{ uri: previewUri }} style={styles.preview} contentFit="contain" /> : null}
      <AppText variant="caption" style={styles.label}>
        Type
      </AppText>
      <View style={[styles.chips, styles.mb12]}>
        {(Object.keys(DOCUMENT_KINDS) as DocumentKind[]).map((k) => (
          <Pressable
            key={k}
            onPress={() => set({ kind: k })}
            accessibilityRole="radio"
            accessibilityState={{ checked: input.kind === k }}
            style={[styles.chip, input.kind === k && styles.chipSelected]}
          >
            <AppText variant="caption" tone={input.kind === k ? 'primary' : 'muted'} style={styles.bold}>
              {DOCUMENT_KINDS[k]}
            </AppText>
          </Pressable>
        ))}
      </View>
      <TextField
        label="Name (optional)"
        value={input.title}
        onChangeText={(v) => set({ title: v })}
        placeholder={`e.g. ${input.kind === 'report' ? 'Blood test, Dr Lal PathLabs' : DOCUMENT_KINDS[input.kind]}`}
        maxLength={DOCUMENT_LIMITS.titleMax}
      />
      <TextField
        label="Date on the document"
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
        label="Notes (optional)"
        value={input.notes}
        onChangeText={(v) => set({ notes: v })}
        placeholder="e.g. Show at next check-up"
        multiline
        maxLength={DOCUMENT_LIMITS.notesMax}
      />
      {error ? (
        <AppText variant="caption" tone="danger">
          {error}
        </AppText>
      ) : null}
      <View style={[styles.formButtons, styles.mt12]}>
        <Button label="Cancel" variant="ghost" onPress={onCancel} />
        <Button label={existing ? 'Save changes' : 'Save'} icon="checkmark" loading={saving} onPress={save} />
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
