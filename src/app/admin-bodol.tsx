/**
 * Admin: Para Bodol reports. Three reports hide a post; here an admin removes
 * it for good or keeps it and shows it again.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { notify } from '@/components/admin/adminDialogs';
import { AdminIntro, SoftEmpty } from '@/components/admin/AdminParts';
import { BodolThumb } from '@/components/bodol/BodolParts';
import { getStrings, useT } from '@/lib/i18n';
import { adminBodolAmbassadorNotes, adminDecideBodol, adminListReportedBodol, type AmbassadorBodolNote, type BodolReported } from '@/services/bodolService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, StatusPill, space } from '@/ui';

const ab = () => getStrings().adminBodol;

export default function AdminBodol() {
  const w = useT().adminBodol;
  const [rows, setRows] = useState<BodolReported[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');
  const [notes, setNotes] = useState<Record<string, AmbassadorBodolNote>>({});

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      setRows(await adminListReportedBodol());
      setNotes(await adminBodolAmbassadorNotes().catch(() => ({})));
    } catch (e) {
      setError(errorMessage(e, ab().loadFailed));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (row: BodolReported, remove: boolean) => {
    try {
      setWorking(row.id);
      await adminDecideBodol(row.id, remove);
      await load();
      notify(remove ? ab().removed : ab().kept);
    } catch (e) {
      notify(errorMessage(e, ab().failed));
    } finally {
      setWorking('');
    }
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/admin" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <AdminIntro eyebrow={w.eyebrow} title={w.title} subtitle={w.intro} />
      {error ? (
        <Card>
          <ErrorState title={w.loadFailed} message={error} onRetry={load} />
        </Card>
      ) : rows.length === 0 ? (
        <SoftEmpty text={w.empty} />
      ) : (
        rows.map((r) => (
          <Card key={r.id} style={styles.card}>
            <View style={styles.row}>
              <BodolThumb url={r.photoUrl} category="other" size={72} />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{r.title}</AppText>
                <AppText variant="caption" tone="muted">
                  {w.by(r.ownerName)}
                </AppText>
                <View style={styles.pills}>
                  <StatusPill label={w.reports(r.reports)} tone="danger" />
                  <StatusPill label={r.hidden ? w.hidden : w.showing} tone={r.hidden ? 'warning' : 'neutral'} />
                </View>
              </View>
            </View>
            {r.description ? (
              <AppText variant="caption" tone="muted">
                {r.description}
              </AppText>
            ) : null}
            {notes[r.id] ? (
              <AppText variant="caption" tone={notes[r.id].verdict === 'hide' ? 'danger' : 'success'}>
                {notes[r.id].verdict === 'hide'
                  ? w.ambassadorHid(notes[r.id].ambassadorName, notes[r.id].note)
                  : w.ambassadorOk(notes[r.id].ambassadorName, notes[r.id].note)}
              </AppText>
            ) : null}
            {r.reasons.map((reason, i) => (
              <AppText key={i} variant="caption">
                {`“${reason}”`}
              </AppText>
            ))}
            <View style={styles.actions}>
              <Button label={w.remove} variant="danger" size="sm" loading={working === r.id} disabled={!!working} onPress={() => decide(r, true)} />
              <Button label={w.keep} variant="secondary" size="sm" disabled={!!working} onPress={() => decide(r, false)} />
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm, marginBottom: space.md },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  flex: { flex: 1, gap: 2 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.xs },
  actions: { flexDirection: 'row', gap: space.sm },
});
