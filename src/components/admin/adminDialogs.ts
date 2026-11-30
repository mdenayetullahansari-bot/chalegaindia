import { Alert, Platform } from 'react-native';

/**
 * Admin confirmations, prompts and notices that work on web *and* native.
 *
 * The admin screens used `window.confirm` / `window.prompt` / `alert`. In
 * React Native `window` exists but those functions don't, so actions threw
 * on phones. On web these helpers call exactly the same browser APIs.
 */

const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';

export function confirmAction(message: string, confirmLabel = 'Confirm'): Promise<boolean> {
  if (isWeb) return Promise.resolve(window.confirm(message));
  return new Promise((resolve) => {
    Alert.alert('Please confirm', message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmLabel, onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

/**
 * Ask for optional text. Resolves to null if cancelled.
 * Android has no native text prompt, so it asks for confirmation and
 * returns '' — callers already fall back to a default reason for ''.
 */
export function promptText(message: string): Promise<string | null> {
  if (isWeb) return Promise.resolve(window.prompt(message));
  if (Platform.OS === 'ios') {
    return new Promise((resolve) => {
      Alert.prompt(message, undefined, [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
        { text: 'Submit', onPress: (value?: string) => resolve(value ?? '') },
      ]);
    });
  }
  return confirmAction(`${message}\n\nA standard reason will be recorded.`, 'Continue').then((ok) =>
    ok ? '' : null,
  );
}

export function notify(message: string, title = 'Admin') {
  if (isWeb) {
    window.alert(message);
    return;
  }
  Alert.alert(title, message);
}
