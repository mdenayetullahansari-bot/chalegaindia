import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { supabase } from '@/lib/supabase';
import { isChalegaAdmin } from '@/services/adminService';
import { notify } from '@/components/admin/adminDialogs';
import { getStrings, useT } from '@/lib/i18n';
import { AdminIntro, AdminStatus, SoftEmpty, adminStyles } from '@/components/admin/AdminParts';
import { AppText, Button, Card, EmptyState, ErrorState, LoadingState, Screen, ScreenHeader, SectionHeader, Stat, colors, radius, space, tones } from '@/ui';

type Competition = { id: string; name: string; status: string; starts_at: string; ends_at: string; first_place_points: number; second_place_points: number; third_place_points: number; rules_version: string | null };
type WardRow = { rank: number; ward_id: number; active_participants: number; verified_steps: number; average_verified_steps: number; activity_score: number };
type Distribution = { points_amount: number; status: string; issued_at: string | null };

/** Text for messages from handlers, read when they show. */
const ac = () => getStrings().adminCompetitions;

export default function AdminCompetitions() {
  const t = useT();
  const w = t.adminCompetitions;
  const [admin, setAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [working, setWorking] = useState('');
  const [c, setC] = useState<Competition | null>(null);
  const [wards, setWards] = useState<WardRow[]>([]);
  const [dists, setDists] = useState<Distribution[]>([]);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const ok = await isChalegaAdmin();
      setAdmin(ok);
      if (!ok) return;
      const { data, error } = await supabase
        .from('competitions')
        .select('id,name,status,starts_at,ends_at,first_place_points,second_place_points,third_place_points,rules_version')
        .eq('rules_version', 'ward-championship-v1')
        .order('starts_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      setC(data as Competition | null);
      if (!data) {
        setWards([]);
        setDists([]);
        return;
      }
      const { data: w, error: e1 } = await supabase.rpc('get_ward_competition_leaderboard', { p_competition_id: data.id });
      if (e1) throw e1;
      setWards(Array.isArray(w) ? (w as WardRow[]) : []);
      const { data: ds, error: e2 } = await supabase.from('ward_competition_prize_distributions').select('points_amount,status,issued_at').eq('competition_id', data.id);
      if (!e2) setDists(Array.isArray(ds) ? (ds as Distribution[]) : []);
    } catch (e) {
      console.log('[ADMIN COMPETITIONS]', e);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const action = async (a: string) => {
    if (!c) return;
    try {
      setWorking(a);
      const { error } = await supabase.rpc('admin_manage_competition', { p_competition_id: c.id, p_action: a, p_rank: null });
      if (error) throw error;
      notify(ac().doneBody, ac().doneTitle);
      await load();
    } catch (e) {
      console.log('[ADMIN COMPETITIONS ACTION]', e);
      notify(ac().failBody, ac().failTitle);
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

  if (loadError) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <ErrorState title={w.loadError} message={w.loadErrorBody} onRetry={load} />
      </Screen>
    );
  }

  if (!admin) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <EmptyState icon="lock-closed" title={w.accessTitle} message={w.accessBody} />
      </Screen>
    );
  }

  const issued = dists.filter((x) => x.status === 'issued').length;
  const pending = dists.filter((x) => x.status !== 'issued').length;
  const steps = [
    { key: 'prepare', label: w.prepare, icon: 'analytics-outline' as const, when: 'active' },
    { key: 'confirm', label: w.confirm, icon: 'trophy-outline' as const, when: 'under_review' },
    { key: 'distribute', label: w.distribute, icon: 'gift-outline' as const, when: 'confirmed' },
  ];

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={false} onRefresh={load}>
      <AdminIntro eyebrow={w.eyebrow} title={w.introTitle} subtitle={w.introSub} />

      {!c ? (
        <Card>
          <EmptyState icon="trophy-outline" title={w.noneTitle} message={w.noneBody} />
        </Card>
      ) : (
        <>
          <Card variant="hero">
            <View style={adminStyles.head}>
              <View style={adminStyles.flex}>
                <AppText variant="overline" tone="onDarkMuted">
                  {w.current}
                </AppText>
                <AppText variant="heading" tone="onDark">
                  {c.name}
                </AppText>
              </View>
              <AdminStatus status={c.status} />
            </View>
            <View style={styles.prizes}>
              {[c.first_place_points, c.second_place_points, c.third_place_points].map((p, idx) => (
                <View key={idx} style={styles.prize}>
                  <AppText variant="caption" tone="onDarkMuted">
                    {t.competitions.places[idx]}
                  </AppText>
                  <AppText variant="bodyStrong" tone="onDark">
                    {w.pts(Number(p).toLocaleString('en-IN'))}
                  </AppText>
                </View>
              ))}
            </View>
          </Card>

          <SectionHeader title={w.finalisation} />
          <Card>
            {steps.map((s, idx) => {
              const ready = c.status === s.when;
              return (
                <View key={s.key} style={[styles.step, idx > 0 && styles.stepDivider]}>
                  <View style={[styles.stepNum, ready && { backgroundColor: tones.primary.bg }]}>
                    <AppText variant="caption" tone={ready ? 'primary' : 'muted'} style={styles.bold}>
                      {idx + 1}
                    </AppText>
                  </View>
                  <View style={adminStyles.flex}>
                    <Button
                      label={s.label}
                      icon={s.icon}
                      size="sm"
                      variant={ready ? 'primary' : 'secondary'}
                      fullWidth
                      disabled={!!working || !ready}
                      loading={working === s.key}
                      onPress={() => action(s.key)}
                    />
                  </View>
                </View>
              );
            })}
            <View style={[styles.note, { backgroundColor: tones.info.bg }]}>
              <Ionicons name="shield-checkmark" size={16} color={tones.info.fg} />
              <AppText variant="caption" style={adminStyles.flex}>
                {w.note}
              </AppText>
            </View>
          </Card>

          <SectionHeader title={w.podium} />
          {wards.length === 0 ? (
            <SoftEmpty text={w.noResults} />
          ) : (
            <Card padded={false}>
              {wards.slice(0, 3).map((r, idx) => (
                <View key={r.ward_id} style={[styles.row, idx > 0 && styles.stepDivider]}>
                  <View style={styles.rank}>
                    <AppText variant="bodyStrong" tone="points">
                      {r.rank}
                    </AppText>
                  </View>
                  <View style={adminStyles.flex}>
                    <AppText variant="bodyStrong">{t.competitions.ward(r.ward_id)}</AppText>
                    <AppText variant="caption" tone="muted">
                      {w.wardLine(r.active_participants, Number(r.verified_steps).toLocaleString('en-IN'))}
                    </AppText>
                  </View>
                </View>
              ))}
            </Card>
          )}

          <SectionHeader title={w.prizeTitle} />
          {dists.length ? (
            <View style={adminStyles.statRow}>
              <Stat label={w.issued} icon="checkmark-done" tone="success" value={String(issued)} />
              <Stat label={w.pending} icon="time" tone="warning" value={String(pending)} />
            </View>
          ) : (
            <SoftEmpty text={w.noDists} />
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  bold: { fontWeight: '700' },
  prizes: { flexDirection: 'row', gap: space.sm, marginTop: space.lg },
  prize: { flex: 1, padding: space.md, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.1)' },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  stepDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  stepNum: { width: 28, height: 28, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginTop: space.md, padding: space.md, borderRadius: radius.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  rank: { width: 34, height: 34, borderRadius: radius.md, backgroundColor: tones.points.bg, alignItems: 'center', justifyContent: 'center' },
});
