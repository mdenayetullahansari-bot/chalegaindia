/**
 * Full-screen camera that reads one product barcode (EAN-13, EAN-8, UPC-A,
 * UPC-E) and hands the digits back. Used by the food diary.
 *
 * Imports expo-camera, whose native module must be in the app binary. Load
 * this file only through `loadBarcodeScanner()` in
 * `src/lib/barcodeScanner.ts`, which checks for the module first, so an
 * older build (or an over-the-air update on one) never crashes.
 *
 * The camera is mounted only while the modal is open, and it stops after the
 * first valid read. Nothing is recorded or uploaded: only the digits leave
 * this screen.
 */
import React, { useRef, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';

import { AppText, Button, colors, radius, space, touch } from '@/ui';

export type BarcodeScannerModalProps = {
  visible: boolean;
  onClose: () => void;
  /** Called once with 8–14 digits. The modal does not close itself. */
  onScanned: (code: string) => void;
};

const PRODUCT_CODE = /^[0-9]{8,14}$/;

export function BarcodeScannerModal({ visible, onClose, onScanned }: BarcodeScannerModalProps) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {visible ? <ScannerBody onClose={onClose} onScanned={onScanned} /> : null}
    </Modal>
  );
}

function ScannerBody({ onClose, onScanned }: Omit<BarcodeScannerModalProps, 'visible'>) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const done = useRef(false);

  const handleScan = ({ data }: BarcodeScanningResult) => {
    if (done.current) return;
    const code = data.replace(/[^0-9]/g, '');
    if (!PRODUCT_CODE.test(code)) return;
    done.current = true;
    onScanned(code);
  };

  let body: React.ReactNode;
  if (!permission) {
    body = <Message text="Checking camera permission…" />;
  } else if (!permission.granted) {
    body = (
      <View style={styles.center}>
        <Ionicons name="camera-outline" size={40} color={colors.textOnDark} />
        <AppText variant="subheading" tone="onDark" style={styles.centerText}>
          Allow the camera to scan barcodes
        </AppText>
        <AppText variant="caption" tone="onDarkMuted" style={styles.centerText}>
          The camera is used only on this screen to read the barcode. No photos are taken or uploaded.
        </AppText>
        {permission.canAskAgain ? (
          <Button label="Allow camera" variant="onDark" onPress={requestPermission} style={styles.mt16} />
        ) : (
          <>
            <AppText variant="caption" tone="onDarkMuted" style={styles.centerText}>
              Camera access is turned off for this app. You can turn it on in Settings, or type the digits instead.
            </AppText>
            <Button label="Open Settings" variant="onDark" onPress={() => Linking.openSettings()} style={styles.mt16} />
          </>
        )}
      </View>
    );
  } else {
    body = (
      <View style={styles.fill}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
          onBarcodeScanned={handleScan}
        />
        <View style={styles.overlay} pointerEvents="none">
          <View style={styles.frame} />
          <AppText variant="bodyStrong" tone="onDark" style={styles.centerText}>
            Point at the barcode on the pack
          </AppText>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {body}
      <SafeAreaView style={styles.topBar} edges={['top']} pointerEvents="box-none">
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close scanner" hitSlop={8} style={styles.roundButton}>
          <Ionicons name="close" size={24} color={colors.textOnDark} />
        </Pressable>
        {permission?.granted ? (
          <Pressable
            onPress={() => setTorch((t) => !t)}
            accessibilityRole="button"
            accessibilityLabel={torch ? 'Turn torch off' : 'Turn torch on'}
            hitSlop={8}
            style={styles.roundButton}>
            <Ionicons name={torch ? 'flashlight' : 'flashlight-outline'} size={22} color={colors.textOnDark} />
          </Pressable>
        ) : null}
      </SafeAreaView>
    </View>
  );
}

function Message({ text }: { text: string }) {
  return (
    <View style={styles.center}>
      <AppText variant="caption" tone="onDarkMuted">
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.hero },
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl },
  centerText: { textAlign: 'center', marginTop: space.md },
  mt16: { marginTop: space.lg, alignSelf: 'center' },
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: space.xxl },
  frame: {
    width: '85%',
    height: 160,
    borderRadius: radius.lg,
    borderWidth: 3,
    borderColor: colors.primaryOnDark,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
  },
  roundButton: {
    width: touch.min,
    height: touch.min,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
});
