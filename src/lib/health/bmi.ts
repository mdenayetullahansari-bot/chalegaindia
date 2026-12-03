import type { Tone } from '@/ui';

/**
 * BMI bands for Asian adults (WHO expert consultation, 2004), the same
 * cut-offs as the BMI check screen (src/app/bmi.tsx). Calculated on the
 * device only. A screening number, not a diagnosis.
 */

export type BmiBand = { label: string; tone: Tone; min: number; max: number; note: string };

export const BMI_BANDS: BmiBand[] = [
  { label: 'Underweight', tone: 'info', min: 0, max: 18.5, note: 'Below the healthy range for your height.' },
  { label: 'Healthy range', tone: 'success', min: 18.5, max: 23, note: 'Within the healthy range for Asian adults.' },
  { label: 'Overweight', tone: 'warning', min: 23, max: 25, note: 'Above the healthy range for Asian adults.' },
  { label: 'Obesity range', tone: 'danger', min: 25, max: 100, note: 'Well above the healthy range for Asian adults.' },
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
