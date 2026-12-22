/**
 * Admin: who's active. How many people used Chalega in the last 5 minutes,
 * hour, day, week and month, and who was seen in the last 7 days, with the
 * last screen and what their profile is missing. Refreshes every minute.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { AdminIntro, SoftEmpty } from '@/components/admin/AdminParts';
import { getStrings, useT } from '@/lib/i18n';
import { adminActiveUsers, type ActivePerson, type ActiveSummary } from '@/services/presenceService';
import { errorMessage } from '@/services/skillsService';
import { AppText, Card, ErrorState, LoadingState, Screen, ScreenHeader, StatusPill, colors, radius, space } from '@/ui';

const REFRESH_MS = 60_000;

function ago(iso: string, now: number): string {
  const w = getStrings().adminActive;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const min = Math.max(0, Math.round((now - t) / 60_000));
  if (min < 1) return w.justNow;
  if (min < 60) return w.minutesAgo(min);
  const h = Math.round(min / 60);
  if (h < 24) return w.hoursAgo(h);
  return w.daysAgo(Math.round(h / 24));
}

function Tile({ value, label, hot }: { value: number; label: string; hot?: boolean }) {
  return (
    <View style={[styles.tile, hot && value > 0 && styles.tileHot]}>
      <AppText variant="metric" style={styles.tileValue}>
        {value.toLocaleString('en-IN')}
      </AppText>
      <AppText variant="caption" tone="muted" align="center">
        {label}
      </AppText>
    </View>
  );
}

function PersonRow({ p, now, divider }: { p: ActivePerson; now: number; divider: boolean }) {
  const w = useT().adminActive;
  const minutes = (now - Date.parse(p.lastSeen)) / 60_000;
  const live = minutes <= 5;
  const missing = [
    !p.name ? w.missingName : null,
    p.ward === null ? w.missingWard : null,
    !p.ageGender ? w.missingAge : null,
    !p.notifications ? w.missingPush : null,
  ].filter(Boolean) as string[];
  return (
    <View style={[styles.row, divider && styles.divider]}>
      <View style={[styles.dot, { backgroundColor: live ? colors.success : minutes <= 60 ? colors.points : colors.border }]} />
      <View style={styles.flex}>
        <AppText variant="bodyStrong">{p.name ?? w.noName}</AppText>
        <AppText variant="caption" tone="muted">
          {[ago(p.lastSeen, now), p.screen ? w.on(p.screen) : null, p.stepsToday !== null ? w.steps(p.stepsToday) : null, p.ward !== null ? w.ward(p.ward) : null]
            .filter(Boolean)
            .join(' · ')}
        </AppText>
        {missing.length > 0 ? (
          <AppText variant="caption" tone="points">
            {w.missing(missing.join(', '))}
          </AppText>
        ) : null}
      </View>
      {p.version ? <StatusPill label={`${p.platform ?? ''} ${p.version}`.trim()} /> : null}
    </View>
  );
}

export default function AdminActive() {
  const w = useT().adminActive;
  const [data, setData] = useState<ActiveSummary | null>(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    try {
      setError('');
      setData(await adminActiveUsers());
      setNow(Date.now());
    } catch (e) {
      setError(errorMessage(e, getStrings().adminActive.loadFailed));
    }
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/admin" />;

  if (!data && !error) {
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
      ) : data ? (
        <>
          <View style={styles.tiles}>
            <Tile value={data.last5Min} label={w.last5Min} hot />
            <Tile value={data.lastHour} label={w.lastHour} />
            <Tile value={data.today} label={w.today} />
          </View>
          <View style={[styles.tiles, styles.mtSm]}>
            <Tile value={data.last7Days} label={w.last7Days} />
            <Tile value={data.last30Days} label={w.last30Days} />
            <Tile value={data.total} label={w.total} />
          </View>
          <View style={[styles.refresh, styles.mt]}>
            <Ionicons name="refresh" size={14} color={colors.textSubtle} />
            <AppText variant="caption" tone="subtle">
              {w.updated(new Date(now).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }))}
            </AppText>
          </View>
          <AppText variant="heading" accessibilityRole="header" style={styles.section}>
            {w.listTitle}
          </AppText>
          {data.people.length === 0 ? (
            <SoftEmpty text={w.empty} />
          ) : (
            <Card padded={false}>
              {data.people.map((p, i) => (
                <PersonRow key={`${p.lastSeen}-${i}`} p={p} now={now} divider={i > 0} />
              ))}
            </Card>
          )}
          <AppText variant="caption" tone="muted" style={styles.mt}>
            {w.howItWorks}
          </AppText>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: space.sm },
  tile: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tileHot: { borderColor: colors.success, backgroundColor: colors.successSoft },
  tileValue: { fontSize: 26, lineHeight: 32 },
  mt: { marginTop: space.lg },
  mtSm: { marginTop: space.sm },
  refresh: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  section: { marginTop: space.xl, marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  dot: { width: 10, height: 10, borderRadius: 5 },
  flex: { flex: 1, gap: 2 },
});
