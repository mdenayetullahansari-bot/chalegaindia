/**
 * Loads the camera barcode scanner only when the app binary has the
 * expo-camera native module.
 *
 * expo-camera throws as soon as it is imported if its native module is
 * missing. That happens on builds made before expo-camera was added, and when
 * an over-the-air JS update reaches such a build. In those cases this returns
 * null and the food diary keeps the typed-digits field only.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

import type { BarcodeScannerModal } from '@/components/health/BarcodeScannerModal';

let cached: typeof BarcodeScannerModal | null | undefined;

export function loadBarcodeScanner(): typeof BarcodeScannerModal | null {
  if (cached !== undefined) return cached;
  cached = null;
  if (Platform.OS === 'web') return cached;
  try {
    if (requireOptionalNativeModule('ExpoCamera')) {
      // Required lazily so expo-camera is never evaluated without its native module.
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy load: the native module may be missing
      cached = (require('@/components/health/BarcodeScannerModal') as typeof import('@/components/health/BarcodeScannerModal'))
        .BarcodeScannerModal;
    }
  } catch (e) {
    console.log('Barcode scanner unavailable:', e);
    cached = null;
  }
  return cached;
}
