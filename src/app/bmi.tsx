import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import {
  AppText,
  Card,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  TextField,
  colors,
  radius,
  space,
  tones,
} from '@/ui';
import type { Tone } from '@/ui';

/**
 * BMI and healthy-weight check — calculated on the device, never stored.
 *
 * Uses the lower BMI cut-offs recommended for Asian adults (WHO expert
 * consultation, 2004) and the Indian consensus waist thresholds, because
 * the standard international cut-offs under-estimate risk for South Asians.
 */

type Band = { label: string; tone: Tone; min: number; max: number; note: string };

const BANDS: Band[] = [
  { label: 'Underweight', tone: 'info', min: 0, max: 18.5, note: 'Below the healthy range for your height.' },
  { label: 'Healthy range', tone: 'success', min: 18.5, max: 23, note: 'Within the healthy range for Asian adults.' },
  { label: 'Overweight', tone: 'warning', min: 23, max: 25, note: 'Above the healthy range for Asian adults.' },
  { label: 'Obesity range', tone: 'danger', min: 25, max: 100, note: 'Well above the healthy range for Asian adults.' },
];

type Sex = 'women' | 'men';

const parse = (v: string) => {
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

export default function BmiScreen() {
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [waist, setWaist] = useState('');
  const [sex, setSex] = useState<Sex | null>(null);

  const h = parse(height);
  const w = parse(weight);
  const wc = parse(waist);

  const heightError = height && !(h >= 100 && h <= 230) ? 'Enter your height in cm (100–230).' : null;
  const weightError = weight && !(w >= 25 && w <= 300) ? 'Enter your weight in kg (25–300).' : null;
  const waistError = waist && !(wc >= 40 && wc <= 200) ? 'Enter your waist in cm (40–200).' : null;

  const result = useMemo(() => {
    if (!(h >= 100 && h <= 230) || !(w >= 25 && w <= 300)) return null;
    const m = h / 100;
    const bmi = w / (m * m);
    const band = BANDS.find((b) => bmi >= b.min && bmi < b.max) ?? BANDS[BANDS.length - 1];
    const low = Math.round(18.5 * m * m);
    const high = Math.round(22.9 * m * m);
    return { bmi: Math.round(bmi * 10) / 10, band, low, high };
  }, [h, w]);

  const waistResult = useMemo(() => {
    if (!sex || !(wc >= 40 && wc <= 200)) return null;
    const limit = sex === 'men' ? 90 : 80;
    return { limit, over: wc >= limit };
  }, [sex, wc]);

  // Position of the marker on the scale (BMI 15–32 mapped to 0–100%).
  const markerPct = result ? Math.max(0, Math.min(100, ((result.bmi - 15) / (32 - 15)) * 100)) : 0;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} header={<ScreenHeader title="BMI check" subtitle="Healthy weight for your height" fallbackHref="/explore" />}>
        <Card>
          <View style={styles.twoCol}>
            <View style={styles.flex}>
              <TextField label="Height (cm)" value={height} onChangeText={setHeight} keyboardType="decimal-pad" placeholder="e.g. 165" maxLength={5} error={heightError} />
            </View>
            <View style={styles.flex}>
              <TextField label="Weight (kg)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder="e.g. 62" maxLength={5} error={weightError} />
            </View>
          </View>
          <AppText variant="caption" tone="subtle">
            Your numbers stay on this phone. Nothing is saved or shared.
          </AppText>
        </Card>

        {result ? (
          <Card style={styles.mt16}>
            <View style={styles.rowBetween}>
              <View>
                <AppText variant="overline" tone="muted">
                  Your BMI
                </AppText>
                <AppText variant="metric" style={styles.tabular}>
                  {result.bmi}
                </AppText>
              </View>
              <StatusPill label={result.band.label} tone={result.band.tone} />
            </View>

            {/* Scale */}
            <View style={styles.scale} accessible accessibilityLabel={`BMI ${result.bmi}, ${result.band.label}`}>
              <View style={[styles.seg, { flex: 3.5, backgroundColor: tones.info.bg }]} />
              <View style={[styles.seg, { flex: 4.5, backgroundColor: tones.success.bg }]} />
              <View style={[styles.seg, { flex: 2, backgroundColor: tones.warning.bg }]} />
              <View style={[styles.seg, { flex: 7, backgroundColor: tones.danger.bg }]} />
              <View style={[styles.marker, { left: `${markerPct}%` }]} />
            </View>
            <View style={styles.scaleLabels}>
              {['15', '18.5', '23', '25', '32+'].map((l) => (
                <AppText key={l} variant="caption" tone="subtle">
                  {l}
                </AppText>
              ))}
            </View>

            <AppText tone="muted" style={styles.mt12}>
              {result.band.note} For your height, a healthy weight is roughly{' '}
              <AppText style={styles.bold}>
                {result.low}–{result.high} kg
              </AppText>
              .
            </AppText>
          </Card>
        ) : null}

        {/* Waist */}
        <SectionHeader title="Waist check (optional)" />
        <Card>
          <AppText variant="caption" tone="muted" style={styles.mb12}>
            Weight carried around the waist matters too. Measure just above your hip bones after
            breathing out.
          </AppText>
          <View style={styles.sexRow} accessibilityRole="radiogroup">
            {(['women', 'men'] as Sex[]).map((s) => {
              const selected = sex === s;
              return (
                <Pressable
                  key={s}
                  onPress={() => setSex(s)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  aria-checked={selected}
                  style={[styles.sexOpt, selected && styles.sexOn]}
                >
                  <Ionicons name={s === 'women' ? 'woman' : 'man'} size={18} color={selected ? colors.primary : colors.textMuted} />
                  <AppText variant="bodyStrong" tone={selected ? 'primary' : 'default'}>
                    {s === 'women' ? 'Woman' : 'Man'}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <TextField label="Waist (cm)" value={waist} onChangeText={setWaist} keyboardType="decimal-pad" placeholder="e.g. 82" maxLength={5} error={waistError} />
          {waistResult ? (
            <View style={[styles.waistResult, { backgroundColor: waistResult.over ? tones.warning.bg : tones.success.bg }]}>
              <Ionicons
                name={waistResult.over ? 'alert-circle' : 'checkmark-circle'}
                size={20}
                color={waistResult.over ? tones.warning.fg : tones.success.fg}
              />
              <AppText variant="caption" style={styles.flex}>
                {waistResult.over
                  ? `At or above ${waistResult.limit} cm, the level where Indian guidelines suggest extra attention to waist size.`
                  : `Below ${waistResult.limit} cm, the level Indian guidelines use for ${sex === 'men' ? 'men' : 'women'}.`}
              </AppText>
            </View>
          ) : null}
        </Card>

        <Card variant="muted" style={styles.mt16}>
          <View style={styles.row}>
            <Ionicons name="information-circle-outline" size={20} color={colors.textMuted} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              BMI is a simple screening number and doesn’t account for muscle, age, pregnancy or body
              shape. It isn’t meant for children. Use it as a starting point, and speak to a
              healthcare professional about your own health.
            </AppText>
          </View>
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  tabular: { fontVariant: ['tabular-nums'] },
  mt12: { marginTop: space.md },
  mt16: { marginTop: space.lg },
  mb12: { marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  twoCol: { flexDirection: 'row', gap: space.md },
  scale: { flexDirection: 'row', height: 12, borderRadius: radius.pill, overflow: 'visible', marginTop: space.lg },
  seg: { height: '100%' },
  marker: {
    position: 'absolute',
    top: -5,
    width: 4,
    height: 22,
    marginLeft: -2,
    borderRadius: 2,
    backgroundColor: colors.text,
  },
  scaleLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xs },
  sexRow: { flexDirection: 'row', gap: space.sm, marginBottom: space.lg },
  sexOpt: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  sexOn: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primarySoft },
  waistResult: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
  },
});
