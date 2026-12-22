/**
 * Elder mode: a simpler, large-text Home screen. Kept on this phone only,
 * so a grandparent's phone can stay in Elder mode while the family's do not.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

const KEY = 'home.elderMode.v1';
const listeners = new Set<(on: boolean) => void>();
let current: boolean | null = null;

export async function getElderMode(): Promise<boolean> {
  if (current !== null) return current;
  try {
    current = (await AsyncStorage.getItem(KEY)) === 'on';
  } catch {
    current = false;
  }
  return current;
}

export async function setElderMode(on: boolean): Promise<void> {
  current = on;
  listeners.forEach((l) => l(on));
  try {
    if (on) await AsyncStorage.setItem(KEY, 'on');
    else await AsyncStorage.removeItem(KEY);
  } catch {
    // Kept for this session even if it couldn't be saved.
  }
}

/** Live Elder mode setting; null while loading. */
export function useElderMode(): boolean | null {
  const [on, setOn] = useState<boolean | null>(current);
  useEffect(() => {
    let alive = true;
    void getElderMode().then((v) => alive && setOn(v));
    listeners.add(setOn);
    return () => {
      alive = false;
      listeners.delete(setOn);
    };
  }, []);
  return on;
}
