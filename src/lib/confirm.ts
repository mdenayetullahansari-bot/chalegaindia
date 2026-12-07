import { Alert, Platform } from 'react-native';

import { getStrings } from '@/lib/i18n';

const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';

/**
 * Confirm a destructive action on phones and web. Alert buttons do nothing
 * on web, so the browser's own dialog is used there.
 */
export function confirmDestructive(options: {
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
}): void {
  const ui = getStrings().ui;
  const { title, message, confirmLabel = ui.delete, onConfirm } = options;

  if (isWeb) {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }

  Alert.alert(
    title,
    message,
    [
      { text: ui.cancel, style: 'cancel' },
      { text: confirmLabel, style: 'destructive', onPress: onConfirm },
    ],
    { cancelable: true },
  );
}

/** Show a short notice on phones and web. */
export function showNotice(title: string, message: string): void {
  if (isWeb) {
    window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}
