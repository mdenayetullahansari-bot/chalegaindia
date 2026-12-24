/**
 * App language (launch item 2: Bengali).
 *
 * The person picks English, বাংলা, हिन्दी or اردو in More → Language; the choice is kept on
 * this phone. Screens read their text with useT(), e.g. `t.tabs.home`.
 * Text is moved into en.ts / bn.ts screen by screen; screens not moved yet
 * stay in English. bn.ts, hi.ts and ur.ts must have every key en.ts has (the type checks it).
 * Urdu is written right to left: AppText sets the direction for it (isRtl).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { bn } from './bn';
import { en, type Strings } from './en';
import { hi } from './hi';
import { ur } from './ur';

export type Language = 'en' | 'bn' | 'hi' | 'ur';
export type { Strings };

const STORAGE_KEY = 'app.language.v1';
const DICTIONARIES: Record<Language, Strings> = { en, bn, hi, ur };

/** Languages written right to left. */
export const isRtl = (language: Language): boolean => language === 'ur';

let current: Language = 'en';
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

/** Reads the saved choice. Called once at startup. */
export async function hydrateLanguage(): Promise<Language> {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    if ((saved === 'en' || saved === 'bn' || saved === 'hi' || saved === 'ur') && saved !== current) {
      current = saved;
      emit();
    }
  } catch (e) {
    console.log('Could not read language:', e);
  }
  return current;
}

export async function setLanguage(next: Language): Promise<void> {
  if (next === current) return;
  current = next;
  emit();
  try {
    await AsyncStorage.setItem(STORAGE_KEY, next);
  } catch (e) {
    console.log('Could not save language:', e);
  }
}

export function getLanguage(): Language {
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, getLanguage, getLanguage);
}

/** The text for the current language, outside React (alerts from services). */
export function getStrings(): Strings {
  return DICTIONARIES[current];
}

/** The text for the current language. */
export function useT(): Strings {
  return DICTIONARIES[useLanguage()];
}
