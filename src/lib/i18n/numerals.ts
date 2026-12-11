/**
 * Bengali numerals (daily-use plan, idea 14: "Bengali numerals as a choice").
 *
 * With the app in বাংলা, the person can show numbers as ০১২৩৪৫৬৭৮৯ instead of
 * 0123456789 (More → Language). The choice is kept on this phone and is off
 * by default.
 *
 * Only what is shown changes: AppText swaps the digits as it draws text, so
 * the language files, stored values, tel: links and maths keep 0–9. Text
 * people copy (AppText with `selectable`: order numbers, codes) and anything
 * marked `latinDigits` stays in 0–9, so it can be pasted or read out to support.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { useLanguage } from './index';

export type Numerals = 'latin' | 'bengali';

const STORAGE_KEY = 'app.numerals.v1';
const BENGALI_DIGITS = '০১২৩৪৫৬৭৮৯';

let current: Numerals = 'latin';
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

/** 0–9 → ০–৯. Everything else is left as it is. */
export function toBengaliDigits(text: string): string {
  return text.replace(/[0-9]/g, (d) => BENGALI_DIGITS[d.charCodeAt(0) - 48]);
}

/** Reads the saved choice. Called once at startup, beside hydrateLanguage(). */
export async function hydrateNumerals(): Promise<Numerals> {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    if ((saved === 'latin' || saved === 'bengali') && saved !== current) {
      current = saved;
      emit();
    }
  } catch (e) {
    console.log('Could not read numerals:', e);
  }
  return current;
}

export async function setNumerals(next: Numerals): Promise<void> {
  if (next === current) return;
  current = next;
  emit();
  try {
    await AsyncStorage.setItem(STORAGE_KEY, next);
  } catch (e) {
    console.log('Could not save numerals:', e);
  }
}

export function getNumerals(): Numerals {
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useNumerals(): Numerals {
  return useSyncExternalStore(subscribe, getNumerals, getNumerals);
}

/** True when shown numbers should use Bengali digits: app in বাংলা and the choice is on. */
export function useBengaliDigits(): boolean {
  const language = useLanguage();
  const numerals = useNumerals();
  return language === 'bn' && numerals === 'bengali';
}
