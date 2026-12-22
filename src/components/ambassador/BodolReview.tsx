/**
 * Ambassador dashboard: Para Bodol items in their ward that someone
 * reported. Hide at once, or say it looks fine; an admin makes the final call.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirmAction, notify } from '@/components/admin/adminDialogs';
import { BodolThumb } from '@/components/bodol/BodolParts';
import { useT } from '@/lib/i18n';
import { ambassadorListReportedBodol, ambassadorReviewBodol, type AmbassadorBodolItem } from '@/services/bodolService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, StatusPill, TextField, space } from '@/ui';

export function AmbassadorBodolReview() {
  const w = useT().bodolReview;
  const [items, setItems] = useState<AmbassadorBodolItem[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [working, setWorking] = useState('');

  const load = useCallback(() => {
    ambassadorListReportedBodol()
      .then(setItems)
      .catch(() => setItems([]));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const review = async (item: AmbassadorBodolItem, verdict: 'hide' | 'ok') => {
    if (verdict === 'hide' && !(await confirmAction(w.hideConfirm(item.title), w.hide))) return;
    try {
      setWorking(item.id + verdict);
      await ambassadorReviewBodol(item.id, verdict, (notes[item.id] ?? '').trim());
      notify(verdict === 'hide' ? w.hidden : w.okSent);
      load();
    } catch (e) {
      notify(errorMessage(e, w.failed));
    } finally {
      setWorking('');
    }
  };

  if (items === null) return null;

  return (
    <View>
      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {w.title}
      </AppText>
      <AppText variant="caption" tone="muted" style={styles.intro}>
        {w.intro}
      </AppText>
      {items.length === 0 ? (
        <Card variant="muted">
          <AppText variant="caption" tone="muted" align="center">
            {w.empty}
          </AppText>
        </Card>
      ) : (
        items.map((item) => (
          <Card key={item.id} style={styles.card}>
            <View style={styles.row}>
              <BodolThumb url={item.photoUrl} category="other" size={64} />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{item.title}</AppText>
                <AppText variant="caption" tone="muted">
                  {w.by(item.ownerName)}
                </AppText>
                <View style={styles.pills}>
                  <StatusPill label={w.reports(item.reports)} tone="danger" />
                  <StatusPill label={item.hidden ? w.statusHidden : w.statusShowing} tone={item.hidden ? 'warning' : 'neutral'} />
                </View>
              </View>
            </View>
            {item.reasons.map((reason, i) => (
              <AppText key={i} variant="caption">
                {`“${reason}”`}
              </AppText>
            ))}
            {item.verdict ? (
              <AppText variant="caption" tone="muted">
                {item.verdict === 'hide' ? w.youHid : w.youSaidOk}
                {item.note ? ` · ${item.note}` : ''}
              </AppText>
            ) : (
              <>
                <TextField
                  label={w.noteLabel}
                  value={notes[item.id] ?? ''}
                  onChangeText={(v) => setNotes((n) => ({ ...n, [item.id]: v }))}
                  placeholder={w.notePlaceholder}
                  maxLength={200}
                />
                <View style={styles.actions}>
                  <Button
                    label={w.hide}
                    variant="danger"
                    size="sm"
                    loading={working === item.id + 'hide'}
                    disabled={!!working || item.hidden}
                    onPress={() => review(item, 'hide')}
                  />
                  <Button
                    label={w.ok}
                    variant="secondary"
                    size="sm"
                    loading={working === item.id + 'ok'}
                    disabled={!!working}
                    onPress={() => review(item, 'ok')}
                  />
                </View>
              </>
            )}
          </Card>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: space.xl },
  intro: { marginTop: space.xs, marginBottom: space.sm },
  card: { gap: space.sm, marginBottom: space.md },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  flex: { flex: 1, gap: 2 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
