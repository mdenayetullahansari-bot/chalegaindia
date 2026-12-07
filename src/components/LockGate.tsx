import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type { Href } from 'expo-router';

import { canShowLockedContent, isAppLockOn, isExpectedAway, lockMessage, unlock } from '@/lib/appLock';
import { useT } from '@/lib/i18n';
import { AppText, Button, Card, EmptyState, LoadingState, Screen, ScreenHeader, space } from '@/ui';

/**
 * Shows `children` only when the app lock is off or has just been unlocked.
 * Otherwise shows a locked card and asks for the phone's fingerprint, face or
 * screen lock. Locks again when the app goes to the background.
 */
export function LockGate({
  title,
  fallbackHref,
  children,
}: {
  title: string;
  fallbackHref: Href;
  children: React.ReactNode;
}) {
  const w = useT().lock;
  const [state, setState] = useState<'checking' | 'locked' | 'open'>('checking');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Whether the lock is on for this user; when it's off, leaving the app changes nothing.
  const lockOn = useRef(false);

  const tryUnlock = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await unlock();
      if (r === 'ok') setState('open');
      else setMessage(lockMessage(r));
    } finally {
      setBusy(false);
    }
  }, []);

  const check = useCallback(async () => {
    lockOn.current = await isAppLockOn();
    if (await canShowLockedContent()) {
      setState('open');
      return;
    }
    setState('locked');
    void tryUnlock();
  }, [tryUnlock]);

  useFocusEffect(
    useCallback(() => {
      void check();
    }, [check]),
  );

  // Hide the content as soon as the app goes to the background, so the app
  // switcher thumbnail and the next visit start locked.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      // Our own camera, photo picker or unlock prompt: keep the screen as it is.
      if (isExpectedAway() || !lockOn.current) return;
      if (s === 'background') setState((prev) => (prev === 'open' ? 'checking' : prev));
      if (s === 'active') void check();
    });
    return () => sub.remove();
  }, [check]);

  if (state === 'open') return <>{children}</>;

  const header = <ScreenHeader title={title} subtitle={w.subtitle} fallbackHref={fallbackHref} />;
  if (state === 'checking') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.checking} />
      </Screen>
    );
  }
  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card>
        <EmptyState
          icon="lock-closed-outline"
          title={w.lockedTitle}
          message={w.lockedBody}
        />
        <Button label={w.unlock} icon="lock-open-outline" loading={busy} onPress={tryUnlock} style={styles.mt} />
        {message ? (
          <AppText variant="caption" tone="danger" style={styles.mt}>
            {message}
          </AppText>
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  mt: { marginTop: space.md },
});
