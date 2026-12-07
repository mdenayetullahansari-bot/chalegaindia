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
import { useT } from '@/lib/i18n';

/**
 * BMI and healthy-weight check — calculated on the device, never stored.
 *
 * Uses the lower BMI cut-offs recommended for Asian adults (WHO expert
 * consultation, 2004) and the Indian consensus waist thresholds, because
 * the standard international cut-offs under-estimate risk for South Asians.
 */

type Band = { id: 'under' | 'healthy' | 'over' | 'obese'; tone: Tone; min: number; max: number };

/** Labels and notes are in t.bmi.bands. */
const BANDS: Band[] = [
  { id: 'under', tone: 'info', min: 0, max: 18.5 },
  { id: 'healthy', tone: 'success', min: 18.5, max: 23 },
  { id: 'over', tone: 'warning', min: 23, max: 25 },
  { id: 'obese', tone: 'danger', min: 25, max: 100 },
];

type Sex = 'women' | 'men';

const parse = (v: string) => {
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

export default function BmiScreen() {
  const t = useT();
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [waist, setWaist] = useState('');
  const [sex, setSex] = useState<Sex | null>(null);

  const h = parse(height);
  const w = parse(weight);
  const wc = parse(waist);

  const heightError = height && !(h >= 100 && h <= 230) ? t.bmi.heightError : null;
  const weightError = weight && !(w >= 25 && w <= 300) ? t.bmi.weightError : null;
  const waistError = waist && !(wc >= 40 && wc <= 200) ? t.bmi.waistError : null;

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
  const band = result ? t.bmi.bands[result.band.id] : null;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} header={<ScreenHeader title={t.bmi.title} subtitle={t.bmi.subtitle} fallbackHref="/explore" />}>
        <Card>
          <View style={styles.twoCol}>
            <View style={styles.flex}>
              <TextField label={t.bmi.heightLabel} value={height} onChangeText={setHeight} keyboardType="decimal-pad" placeholder={t.bmi.heightPlaceholder} maxLength={5} error={heightError} />
            </View>
            <View style={styles.flex}>
              <TextField label={t.bmi.weightLabel} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder={t.bmi.weightPlaceholder} maxLength={5} error={weightError} />
            </View>
          </View>
          <AppText variant="caption" tone="subtle">
            {t.bmi.privacy}
          </AppText>
        </Card>

        {result && band ? (
          <Card style={styles.mt16}>
            <View style={styles.rowBetween}>
              <View>
                <AppText variant="overline" tone="muted">
                  {t.bmi.yourBmi}
                </AppText>
                <AppText variant="metric" style={styles.tabular}>
                  {result.bmi}
                </AppText>
              </View>
              <StatusPill label={band.label} tone={result.band.tone} />
            </View>

            {/* Scale */}
            <View style={styles.scale} accessible accessibilityLabel={t.bmi.scaleA11y(result.bmi, band.label)}>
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
              {band.note} {t.bmi.healthyBefore}{' '}
              <AppText style={styles.bold}>{t.bmi.kgRange(result.low, result.high)}</AppText>
              {t.bmi.healthyAfter}
            </AppText>
          </Card>
        ) : null}

        {/* Waist */}
        <SectionHeader title={t.bmi.waistTitle} />
        <Card>
          <AppText variant="caption" tone="muted" style={styles.mb12}>
            {t.bmi.waistIntro}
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
                    {s === 'women' ? t.bmi.woman : t.bmi.man}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <TextField label={t.bmi.waistLabel} value={waist} onChangeText={setWaist} keyboardType="decimal-pad" placeholder={t.bmi.waistPlaceholder} maxLength={5} error={waistError} />
          {waistResult ? (
            <View style={[styles.waistResult, { backgroundColor: waistResult.over ? tones.warning.bg : tones.success.bg }]}>
              <Ionicons
                name={waistResult.over ? 'alert-circle' : 'checkmark-circle'}
                size={20}
                color={waistResult.over ? tones.warning.fg : tones.success.fg}
              />
              <AppText variant="caption" style={styles.flex}>
                {waistResult.over ? t.bmi.waistOver(waistResult.limit) : t.bmi.waistUnder(waistResult.limit, sex === 'men')}
              </AppText>
            </View>
          ) : null}
        </Card>

        <Card variant="muted" style={styles.mt16}>
          <View style={styles.row}>
            <Ionicons name="information-circle-outline" size={20} color={colors.textMuted} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              {t.bmi.disclaimer}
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
