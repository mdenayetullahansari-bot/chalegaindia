import React, { useCallback, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { confirmAction } from '@/components/admin/adminDialogs';
import {
  BackupCancelled,
  BackupError,
  BackupFile,
  SectionSummary,
  backupAvailable,
  openBackup,
  restoreBackup,
  saveBackup,
  summariseThisPhone,
} from '@/services/healthBackupService';
import { AppText, Button, Card, Screen, ScreenHeader, SectionHeader, colors, space } from '@/ui';

type Message = { text: string; tone: 'success' | 'danger' };

const messageOf = (e: unknown, fallback: string) => (e instanceof BackupError ? e.message : fallback);

const countText = (s: SectionSummary) => (s.items === 0 ? 'empty' : s.items === 1 ? '1 item' : `${s.items} items`);

/**
 * Save a copy of the health data kept only on this phone, or restore one on a
 * new phone. See src/services/healthBackupService.ts.
 */
export default function HealthBackupScreen() {
  const [onPhone, setOnPhone] = useState<SectionSummary[] | null>(null);
  const [pending, setPending] = useState<{ backup: BackupFile; sections: SectionSummary[] } | null>(null);
  const [busy, setBusy] = useState<'save' | 'open' | 'restore' | null>(null);
  const [message, setMessage] = useState<Message | null>(null);

  const available = Platform.OS !== 'web' && backupAvailable();

  const load = useCallback(async () => {
    if (!available) return;
    try {
      setOnPhone(await summariseThisPhone());
    } catch {
      setOnPhone(null);
    }
  }, [available]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const save = async () => {
    setBusy('save');
    setMessage(null);
    try {
      const { fileName } = await saveBackup();
      setMessage({ text: `Saved as ${fileName}. Keep it somewhere private.`, tone: 'success' });
    } catch (e) {
      if (!(e instanceof BackupCancelled)) setMessage({ text: messageOf(e, 'The copy could not be saved. Please try again.'), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const open = async () => {
    setBusy('open');
    setMessage(null);
    setPending(null);
    try {
      setPending(await openBackup());
    } catch (e) {
      if (!(e instanceof BackupCancelled)) setMessage({ text: messageOf(e, 'That file could not be opened.'), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    if (!pending) return;
    const names = pending.sections.map((s) => s.label.toLowerCase()).join(', ');
    const ok = await confirmAction(
      `Replace your ${names} on this phone with the copy? What is on this phone now for these will be lost.`,
      'Restore',
    );
    if (!ok) return;
    setBusy('restore');
    setMessage(null);
    try {
      await restoreBackup(pending.backup);
      setPending(null);
      setMessage({ text: 'Restored. Your medicine and check-up reminders are set again.', tone: 'success' });
      await load();
    } catch (e) {
      setMessage({ text: messageOf(e, 'The copy could not be restored. Please try again.'), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const header = <ScreenHeader title="Back up health data" subtitle="Kept only on this phone" fallbackHref="/more" />;

  if (!available) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <AppText variant="bodyStrong">Available in the Android app</AppText>
          <AppText variant="body" tone="muted" style={styles.mt8}>
            {Platform.OS === 'web'
              ? 'Your sleep log, journal and medical records are kept on your phone, so back them up from the Chalega app.'
              : 'Please update the Chalega app to back up your health data.'}
          </AppText>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card>
        <AppText variant="body" tone="muted">
          Your sleep log, journal, medical records, medicines and check-ups are kept only on this phone. If you uninstall
          the app or change phones, they are lost. Save a copy to keep them, and restore it on your new phone.
        </AppText>
      </Card>

      <SectionHeader title="On this phone" />
      <Card padded={false}>
        {(onPhone ?? []).map((s, index) => (
          <View key={s.id} style={[styles.row, index > 0 && styles.divider]}>
            <AppText variant="body" style={styles.flex}>
              {s.label}
            </AppText>
            <AppText variant="caption" tone="muted">
              {countText(s)}
            </AppText>
          </View>
        ))}
      </Card>
      <AppText variant="caption" tone="muted" style={styles.mt8}>
        Document photos and app lock are not included.
      </AppText>

      <View style={styles.mt12}>
        <Button label="Save a copy" icon="download-outline" fullWidth loading={busy === 'save'} disabled={!!busy} onPress={save} />
      </View>

      <Card variant="muted" style={styles.mt12}>
        <View style={styles.noteRow}>
          <Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} />
          <AppText variant="caption" tone="muted" style={styles.flex}>
            The copy is a file you choose where to keep, such as Downloads or Google Drive. It is not locked with a
            password, so anyone who opens it can read your health records. Don’t share it.
          </AppText>
        </View>
      </Card>

      {message ? (
        <AppText variant="caption" tone={message.tone} style={styles.mt12}>
          {message.text}
        </AppText>
      ) : null}

      <SectionHeader title="Restore on this phone" />
      {pending ? (
        <Card>
          <AppText variant="bodyStrong">
            Copy from {pending.backup.exportedAt ? new Date(pending.backup.exportedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'an earlier date'}
          </AppText>
          {pending.sections.map((s) => (
            <View key={s.id} style={styles.pendingRow}>
              <AppText variant="body" style={styles.flex}>
                {s.label}
              </AppText>
              <AppText variant="caption" tone="muted">
                {countText(s)}
              </AppText>
            </View>
          ))}
          <View style={styles.mt12}>
            <Button label="Restore this copy" icon="refresh" fullWidth loading={busy === 'restore'} disabled={!!busy} onPress={restore} />
          </View>
          <View style={styles.mt8}>
            <Button label="Cancel" variant="ghost" fullWidth disabled={!!busy} onPress={() => setPending(null)} />
          </View>
        </Card>
      ) : (
        <Button
          label="Choose a backup file"
          icon="folder-open-outline"
          variant="secondary"
          fullWidth
          loading={busy === 'open'}
          disabled={!!busy}
          onPress={open}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.md },
  pendingRow: { flexDirection: 'row', alignItems: 'center', marginTop: space.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  noteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
});
