import type { Tone } from '@/ui';

/**
 * BMI bands for Asian adults (WHO expert consultation, 2004), the same
 * cut-offs as the BMI check screen (src/app/bmi.tsx). Calculated on the
 * device only. A screening number, not a diagnosis.
 */

/** Label and note for each band are in t.bmi.bands[id]. */
export type BmiBand = { id: 'under' | 'healthy' | 'over' | 'obese'; tone: Tone; min: number; max: number };

export const BMI_BANDS: BmiBand[] = [
  { id: 'under', tone: 'info', min: 0, max: 18.5 },
  { id: 'healthy', tone: 'success', min: 18.5, max: 23 },
  { id: 'over', tone: 'warning', min: 23, max: 25 },
  { id: 'obese', tone: 'danger', min: 25, max: 100 },
];

export type BmiResult = {
  bmi: number;
  band: BmiBand;
  /** Healthy weight range for this height, in kg (BMI 18.5–22.9). */
  healthyLowKg: number;
  healthyHighKg: number;
};

/** Returns null when height or weight is missing or out of range. */
export function calculateBmi(
  heightCm: number | null | undefined,
  weightKg: number | null | undefined,
): BmiResult | null {
  if (heightCm == null || weightKg == null) return null;
  if (!(heightCm >= 50 && heightCm <= 250) || !(weightKg >= 20 && weightKg <= 300)) return null;

  const m = heightCm / 100;
  const bmi = weightKg / (m * m);
  const band = BMI_BANDS.find((b) => bmi >= b.min && bmi < b.max) ?? BMI_BANDS[BMI_BANDS.length - 1];

  return {
    bmi: Math.round(bmi * 10) / 10,
    band,
    healthyLowKg: Math.round(18.5 * m * m),
    healthyHighKg: Math.round(22.9 * m * m),
  };
}
