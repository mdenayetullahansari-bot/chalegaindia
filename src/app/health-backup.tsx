import React, { useCallback, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { confirmDestructive } from '@/lib/confirm';
import { getStrings, useT } from '@/lib/i18n';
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


/**
 * Save a copy of the health data kept only on this phone, or restore one on a
 * new phone. See src/services/healthBackupService.ts.
 */
export default function HealthBackupScreen() {
  const t = useT();
  const w = t.backup;
  const label = (s: SectionSummary) => w.sections[s.id] ?? s.label;
  const countText = (s: SectionSummary) => (s.items === 0 ? w.empty : w.items(s.items));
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
      setMessage({ text: getStrings().backup.saved(fileName), tone: 'success' });
    } catch (e) {
      if (!(e instanceof BackupCancelled)) setMessage({ text: messageOf(e, getStrings().backup.saveFailed), tone: 'danger' });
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
      if (!(e instanceof BackupCancelled)) setMessage({ text: messageOf(e, getStrings().backup.openFailed), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const restore = () => {
    if (!pending) return;
    const b = getStrings().backup;
    const names = pending.sections.map((s) => b.sections[s.id] ?? s.label).join(', ');
    confirmDestructive({
      title: b.restoreTitle,
      message: b.restoreConfirm(names),
      confirmLabel: b.restore,
      onConfirm: () => void doRestore(),
    });
  };

  const doRestore = async () => {
    if (!pending) return;
    setBusy('restore');
    setMessage(null);
    try {
      await restoreBackup(pending.backup);
      setPending(null);
      setMessage({ text: getStrings().backup.restored, tone: 'success' });
      await load();
    } catch (e) {
      setMessage({ text: messageOf(e, getStrings().backup.restoreFailed), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const exportedOn = (iso?: string) => {
    if (!iso) return null;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : `${d.getDate()} ${t.dates.monthsShort[d.getMonth()]} ${d.getFullYear()}`;
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/more" />;

  if (!available) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <AppText variant="bodyStrong">{w.androidOnly}</AppText>
          <AppText variant="body" tone="muted" style={styles.mt8}>
            {Platform.OS === 'web' ? w.webBody : w.updateBody}
          </AppText>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card>
        <AppText variant="body" tone="muted">
          {w.intro}
        </AppText>
      </Card>

      <SectionHeader title={w.onPhone} />
      <Card padded={false}>
        {(onPhone ?? []).map((s, index) => (
          <View key={s.id} style={[styles.row, index > 0 && styles.divider]}>
            <AppText variant="body" style={styles.flex}>
              {label(s)}
            </AppText>
            <AppText variant="caption" tone="muted">
              {countText(s)}
            </AppText>
          </View>
        ))}
      </Card>
      <AppText variant="caption" tone="muted" style={styles.mt8}>
        {w.notIncluded}
      </AppText>

      <View style={styles.mt12}>
        <Button label={w.save} icon="download-outline" fullWidth loading={busy === 'save'} disabled={!!busy} onPress={save} />
      </View>

      <Card variant="muted" style={styles.mt12}>
        <View style={styles.noteRow}>
          <Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} />
          <AppText variant="caption" tone="muted" style={styles.flex}>
            {w.privateNote}
          </AppText>
        </View>
      </Card>

      {message ? (
        <AppText variant="caption" tone={message.tone} style={styles.mt12}>
          {message.text}
        </AppText>
      ) : null}

      <SectionHeader title={w.restoreSection} />
      {pending ? (
        <Card>
          <AppText variant="bodyStrong">
            {w.copyFrom(exportedOn(pending.backup.exportedAt) ?? w.earlierDate)}
          </AppText>
          {pending.sections.map((s) => (
            <View key={s.id} style={styles.pendingRow}>
              <AppText variant="body" style={styles.flex}>
                {label(s)}
              </AppText>
              <AppText variant="caption" tone="muted">
                {countText(s)}
              </AppText>
            </View>
          ))}
          <View style={styles.mt12}>
            <Button label={w.restoreThis} icon="refresh" fullWidth loading={busy === 'restore'} disabled={!!busy} onPress={restore} />
          </View>
          <View style={styles.mt8}>
            <Button label={t.ui.cancel} variant="ghost" fullWidth disabled={!!busy} onPress={() => setPending(null)} />
          </View>
        </Card>
      ) : (
        <Button
          label={w.choose}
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
