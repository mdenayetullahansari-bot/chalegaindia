/**
 * Find my daily goal: suggests a step goal from the last 14 days and the
 * healthy target for the person's age, with a week-by-week plan.
 */
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { useT } from '@/lib/i18n';
import { planGoal, type GoalPlan } from '@/lib/goalPlan';
import { supabase } from '@/lib/supabase';
import { AppText, Button, Card, ErrorState, LoadingState, Screen, ScreenHeader, StatusPill, colors, radius, space } from '@/ui';

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function DailyGoalScreen() {
  const router = useRouter();
  const w = useT().dailyGoal;
  const [plan, setPlan] = useState<GoalPlan | null>(null);
  const [currentGoal, setCurrentGoal] = useState(0);
  const [hasAge, setHasAge] = useState(true);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error('not signed in');
      const end = new Date();
      end.setDate(end.getDate() - 1);
      const start = new Date(end);
      start.setDate(start.getDate() - 13);
      const [{ data: rows, error: e1 }, { data: profile, error: e2 }] = await Promise.all([
        supabase
          .from('daily_steps')
          .select('step_date, steps')
          .eq('user_id', user.id)
          .gte('step_date', dateKey(start))
          .lte('step_date', dateKey(end)),
        supabase.from('profiles').select('age, daily_step_goal').eq('id', user.id).maybeSingle(),
      ]);
      if (e1) throw e1;
      if (e2) throw e2;
      const age = typeof profile?.age === 'number' ? profile.age : null;
      setHasAge(age !== null);
      setCurrentGoal(Number(profile?.daily_step_goal) || 4000);
      setPlan(planGoal((rows ?? []).map((r) => Number(r.steps) || 0), age));
    } catch (e) {
      console.warn('[DAILY GOAL] Load failed:', e);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const save = async () => {
    if (!plan) return;
    try {
      setSaving(true);
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { error } = await supabase.from('profiles').update({ daily_step_goal: plan.goal }).eq('id', user.id);
      if (error) throw error;
      setCurrentGoal(plan.goal);
      setSaved(true);
    } catch (e) {
      console.warn('[DAILY GOAL] Save failed:', e);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const header = <ScreenHeader title={w.title} fallbackHref="/walking" />;
  const fmt = (n: number) => n.toLocaleString('en-IN');

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (failed || !plan) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={w.errorTitle} message={w.errorBody} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card variant="hero" style={styles.hero}>
        <AppText variant="overline" tone="onDarkMuted">
          {w.suggested}
        </AppText>
        <AppText variant="metric" tone="onDark">
          {w.steps(fmt(plan.goal))}
        </AppText>
        <AppText tone="onDarkMuted">
          {plan.average === null ? w.noHistory : w.basedOn(fmt(plan.average))}
        </AppText>
      </Card>

      <Card style={styles.gap}>
        <AppText variant="bodyStrong">{w.targetLine(fmt(plan.target))}</AppText>
        <AppText variant="caption" tone="muted">
          {w.targetWhy}
        </AppText>
        {!hasAge ? (
          <Button label={w.addAge} variant="ghost" onPress={() => router.push('/profile-settings')} />
        ) : null}
      </Card>

      {plan.weeks.length > 1 ? (
        <Card style={[styles.gap, styles.mt16]}>
          <AppText variant="bodyStrong">{w.planTitle}</AppText>
          {plan.weeks.map((g, i) => (
            <View key={i} style={styles.weekRow}>
              <AppText variant="caption" tone="muted" style={styles.weekLabel}>
                {w.week(i + 1)}
              </AppText>
              <View style={styles.bar}>
                <View style={[styles.fill, { width: `${Math.round((g / plan.target) * 100)}%` }]} />
              </View>
              <AppText variant="caption" style={styles.weekValue}>
                {fmt(g)}
              </AppText>
            </View>
          ))}
        </Card>
      ) : null}

      {saved || currentGoal === plan.goal ? (
        <View style={styles.mt16}>
          <StatusPill label={w.isYourGoal} tone="success" icon="checkmark" />
        </View>
      ) : (
        <Button label={w.setGoal(fmt(plan.goal))} icon="flag" fullWidth loading={saving} onPress={save} style={styles.mt16} />
      )}

      <AppText variant="caption" tone="subtle" style={styles.mt16}>
        {w.safety}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { padding: space.xl, borderRadius: radius.xl, gap: space.xs, marginBottom: space.md },
  gap: { gap: space.sm },
  mt16: { marginTop: space.lg },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  weekLabel: { width: 64 },
  weekValue: { width: 56, textAlign: 'right', fontVariant: ['tabular-nums'] },
  bar: { flex: 1, height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.primary },
});
