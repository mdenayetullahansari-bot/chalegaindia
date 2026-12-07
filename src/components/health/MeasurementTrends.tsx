import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { BodyMeasurement } from '@/services/healthProfileService';
import { AppText, Card, colors, radius, space } from '@/ui';
import { useT } from '@/lib/i18n';
import type { Strings } from '@/lib/i18n/en';

/**
 * Weight and blood-pressure trends drawn with plain Views (no chart
 * library). Shows the most recent readings, oldest on the left.
 * Purely visual: it never fills in missing readings.
 */

const MAX_POINTS = 14;
const CHART_HEIGHT = 120;

/** "7 Dec" in the app language. */
const shortDate = (iso: string, t: Strings) => {
  const d = new Date(iso);
  return `${d.getDate()} ${t.dates.monthsShort[d.getMonth()]}`;
};

const fmtKg = (n: number) => String(Math.round(n * 10) / 10);

/** Percentage (0–100) of value between lo and hi. */
const pct = (value: number, lo: number, hi: number) =>
  hi > lo ? Math.max(0, Math.min(100, ((value - lo) / (hi - lo)) * 100)) : 50;

function AxisLabels({ top, bottom }: { top: string; bottom: string }) {
  return (
    <View style={styles.axis}>
      <AppText variant="caption" tone="subtle" style={styles.tabular}>
        {top}
      </AppText>
      <AppText variant="caption" tone="subtle" style={styles.tabular}>
        {bottom}
      </AppText>
    </View>
  );
}

function DateLabels({ first, last }: { first: string; last: string }) {
  return (
    <View style={styles.dates}>
      <AppText variant="caption" tone="subtle">
        {first}
      </AppText>
      <AppText variant="caption" tone="subtle">
        {last}
      </AppText>
    </View>
  );
}

function WeightTrend({ points }: { points: BodyMeasurement[] }) {
  const t = useT();
  const values = points.map((p) => p.weight_kg as number);
  const min = Math.min(...values);
  const max = Math.max(...values);
  // Pad the range so small changes are visible but flat lines stay centred.
  const padding = Math.max(1, (max - min) * 0.2);
  const lo = min - padding;
  const hi = max + padding;

  const first = points[0];
  const last = points[points.length - 1];
  const change = (last.weight_kg as number) - (first.weight_kg as number);
  const changeText =
    Math.abs(change) < 0.05
      ? t.measure.noChange(shortDate(first.measured_at, t))
      : t.measure.changeSince(change > 0 ? '+' : '−', fmtKg(Math.abs(change)), shortDate(first.measured_at, t));

  return (
    <Card>
      <View style={styles.titleRow}>
        <AppText variant="subheading">{t.measure.trendWeight}</AppText>
        <AppText variant="caption" tone="muted">
          {changeText}
        </AppText>
      </View>
      <View
        style={styles.chartRow}
        accessible
        accessibilityLabel={t.measure.weightA11y(
          points.length,
          fmtKg(values[0]),
          shortDate(first.measured_at, t),
          fmtKg(values[values.length - 1]),
          shortDate(last.measured_at, t),
        )}
      >
        <AxisLabels top={t.measure.axisKg(fmtKg(hi))} bottom={t.measure.axisKg(fmtKg(lo))} />
        <View style={styles.plot}>
          <View style={[styles.gridLine, { top: 0 }]} />
          <View style={[styles.gridLine, { bottom: 0 }]} />
          {points.map((p, i) => {
            const isLast = i === points.length - 1;
            return (
              <View key={p.id} style={styles.col}>
                <View
                  style={[
                    styles.stem,
                    { height: `${pct(p.weight_kg as number, lo, hi)}%` },
                    isLast && styles.stemLast,
                  ]}
                >
                  <View style={[styles.dot, isLast ? styles.dotLast : styles.dotWeight]} />
                </View>
              </View>
            );
          })}
        </View>
      </View>
      <DateLabels first={shortDate(first.measured_at, t)} last={shortDate(last.measured_at, t)} />
    </Card>
  );
}

function BloodPressureTrend({ points }: { points: BodyMeasurement[] }) {
  const t = useT();
  const sys = points.map((p) => p.systolic_bp as number);
  const dia = points.map((p) => p.diastolic_bp as number);
  const lo = Math.min(60, ...dia) - 5;
  const hi = Math.max(140, ...sys) + 5;
  const first = points[0];
  const last = points[points.length - 1];

  return (
    <Card style={styles.mt12}>
      <View style={styles.titleRow}>
        <AppText variant="subheading">{t.measure.trendBp}</AppText>
        <AppText variant="caption" tone="muted" style={styles.tabular}>
          {t.measure.latestBp(last.systolic_bp as number, last.diastolic_bp as number)}
        </AppText>
      </View>
      <View
        style={styles.chartRow}
        accessible
        accessibilityLabel={t.measure.bpA11y(points.length, last.systolic_bp as number, last.diastolic_bp as number, shortDate(last.measured_at, t))}
      >
        <AxisLabels top={String(hi)} bottom={String(lo)} />
        <View style={styles.plot}>
          {/* Reference lines at 120 and 80 mmHg */}
          <View style={[styles.refLine, { bottom: `${pct(120, lo, hi)}%` }]} />
          <View style={[styles.refLine, { bottom: `${pct(80, lo, hi)}%` }]} />
          {points.map((p) => {
            const bottom = pct(p.diastolic_bp as number, lo, hi);
            const top = pct(p.systolic_bp as number, lo, hi);
            return (
              <View key={p.id} style={styles.col}>
                <View style={[styles.range, { bottom: `${bottom}%`, height: `${Math.max(top - bottom, 2)}%` }]} />
              </View>
            );
          })}
        </View>
      </View>
      <DateLabels first={shortDate(first.measured_at, t)} last={shortDate(last.measured_at, t)} />
      <AppText variant="caption" tone="subtle" style={styles.mt8}>
        {t.measure.bpNote}
      </AppText>
    </Card>
  );
}

export function MeasurementTrends({ readings }: { readings: BodyMeasurement[] }) {
  const t = useT();
  // readings arrive newest first; charts read oldest to newest.
  const weights = readings
    .filter((r) => r.weight_kg != null)
    .slice(0, MAX_POINTS)
    .reverse();
  const bps = readings
    .filter((r) => r.systolic_bp != null && r.diastolic_bp != null)
    .slice(0, MAX_POINTS)
    .reverse();

  if (weights.length < 2 && bps.length < 2) {
    return (
      <Card variant="muted">
        <AppText variant="caption" tone="muted">
          {t.measure.needTwo}
        </AppText>
      </Card>
    );
  }

  return (
    <View>
      {weights.length >= 2 ? <WeightTrend points={weights} /> : null}
      {bps.length >= 2 ? <BloodPressureTrend points={bps} /> : null}
      <AppText variant="caption" tone="subtle" style={styles.mt8}>
        {t.measure.showing(MAX_POINTS)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  chartRow: { flexDirection: 'row', gap: space.sm, marginTop: space.md, height: CHART_HEIGHT },
  axis: { justifyContent: 'space-between', minWidth: 52 },
  plot: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  gridLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  refLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: colors.border,
  },
  col: { flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  stem: {
    width: 2,
    backgroundColor: colors.infoSoft,
    alignItems: 'center',
  },
  stemLast: { backgroundColor: colors.primarySoft },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: -5 },
  dotWeight: { backgroundColor: colors.info },
  dotLast: { backgroundColor: colors.primary },
  range: {
    position: 'absolute',
    width: '60%',
    maxWidth: 14,
    borderRadius: radius.sm,
    backgroundColor: colors.info,
  },
  dates: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xs, marginLeft: 52 + space.sm },
});
