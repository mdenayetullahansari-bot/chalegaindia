/**
 * The ward's regular group walk. WardWalkEditor is on the ambassador's
 * dashboard; WardAmbassadorCard shows it to everyone on My Para.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { notify } from '@/components/admin/adminDialogs';
import { useT, type Strings } from '@/lib/i18n';
import { getMyWardAmbassador, getWardAmbassadors, setMyAmbassadorWalk, type WardAmbassador } from '@/services/ambassadorService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Button, Card, TextField, colors, radius, space } from '@/ui';

/** "Tue, Thu, Sat" in the person's language. */
export function dayList(days: number[], w: Strings['wardWalk']): string {
  return [...days].sort((a, b) => a - b).map((d) => w.dayShort[d - 1]).join(', ');
}

export function WardWalkEditor() {
  const w = useT().wardWalk;
  const [days, setDays] = useState<number[]>([]);
  const [time, setTime] = useState('');
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getMyWardAmbassador()
      .then((a) => {
        if (!a?.isMe) return;
        setDays(a.days);
        setTime(a.time);
        setPlace(a.place);
        setNote(a.note);
      })
      .catch(() => undefined);
  }, []);

  const toggle = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));

  const save = async () => {
    if (days.length > 0 && place.trim().length < 3) return notify(w.placeError);
    try {
      setSaving(true);
      await setMyAmbassadorWalk(days, time.trim(), place.trim(), note.trim());
      notify(days.length ? w.saved(dayList(days, w)) : w.cleared);
    } catch (e) {
      notify(errorMessage(e, w.failed));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={styles.editor}>
      <AppText variant="heading" accessibilityRole="header">
        {w.editorTitle}
      </AppText>
      <AppText variant="caption" tone="muted">
        {w.editorBody}
      </AppText>
      <View style={styles.days} accessibilityRole="radiogroup" accessibilityLabel={w.daysLabel}>
        {w.dayShort.map((label, i) => {
          const d = i + 1;
          const on = days.includes(d);
          return (
            <Pressable
              key={d}
              onPress={() => toggle(d)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={w.dayLong[i]}
              style={[styles.day, on ? styles.dayOn : null]}
            >
              <AppText variant="caption" style={on ? styles.dayOnText : undefined}>
                {label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <TextField label={w.timeLabel} value={time} onChangeText={setTime} placeholder={w.timePlaceholder} maxLength={20} />
      <TextField label={w.placeLabel} value={place} onChangeText={setPlace} placeholder={w.placePlaceholder} maxLength={80} />
      <TextField label={w.noteLabel} value={note} onChangeText={setNote} placeholder={w.notePlaceholder} maxLength={200} />
      <Button label={w.save} loading={saving} onPress={save} />
    </Card>
  );
}

export function WardAmbassadorCard({ ward }: { ward: number | null }) {
  const w = useT().wardWalk;
  const router = useRouter();
  const [list, setList] = useState<WardAmbassador[] | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getWardAmbassadors()
        .then((a) => active && setList(a))
        .catch(() => active && setList(undefined));
      return () => {
        active = false;
      };
    }, []),
  );

  if (list === undefined || ward == null) return null;

  if (list.length === 0) {
    return (
      <Card onPress={() => router.push('/ambassador')} accessibilityLabel={w.noneTitle(ward)} style={styles.card}>
        <AppText variant="overline" tone="points">
          {w.overline}
        </AppText>
        <AppText variant="bodyStrong">{w.noneTitle(ward)}</AppText>
        <AppText variant="caption" tone="muted">
          {w.noneBody}
        </AppText>
      </Card>
    );
  }

  const meFirst = list[0].isMe;
  const overline = meFirst && list.length === 1 ? w.youAre(list[0].ward) : list.length > 1 ? w.overlineMany : w.overline;
  return (
    <Card onPress={() => router.push('/ambassador')} accessibilityLabel={overline} style={styles.card}>
      <AppText variant="overline" tone="points">
        {overline}
      </AppText>
      {list.map((amb, i) => {
        const line = amb.days.length && amb.place ? w.leads(amb.isMe ? w.you : amb.name, dayList(amb.days, w), amb.time) : null;
        return (
          <View key={`${amb.name}-${i}`} style={[styles.row, i > 0 && styles.rowGap]}>
            <View style={styles.avatar}>
              <AppText variant="heading" tone="points">
                {(amb.name || '?').slice(0, 1).toUpperCase()}
              </AppText>
            </View>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{line ?? (amb.isMe ? w.setYours : w.name(amb.name))}</AppText>
              {line ? (
                <AppText variant="caption" tone="muted">
                  {amb.place}
                  {amb.note ? ` · ${amb.note}` : ''}
                </AppText>
              ) : null}
            </View>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  editor: { gap: space.sm, marginTop: space.lg },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  day: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  dayOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayOnText: { color: colors.textOnDark, fontWeight: '700' },
  card: { gap: 4, marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowGap: { marginTop: space.sm },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.pointsSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1, gap: 2 },
});
