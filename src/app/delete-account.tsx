import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { LEGAL_CONTACT } from '@/lib/legal';
import { supabase } from '@/lib/supabase';
import { deleteMyAccount, wipeThisPhoneForAccount } from '@/services/accountService';
import { AppText, Button, Card, Screen, ScreenHeader, TextField, colors, space } from '@/ui';

const CONFIRM_WORD = 'DELETE';

/**
 * Delete my account. Required by Google Play and the App Store. The person
 * types DELETE to confirm; the server refuses while something is still open
 * (an order, a delivery, unpaid earnings) and says what.
 */
export default function DeleteAccountScreen() {
  if (!FEATURES.accountDeletion) return <FeatureUnavailable title="Delete my account" />;
  return <DeleteAccount />;
}

function DeleteAccount() {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const confirmed = typed.trim().toUpperCase() === CONFIRM_WORD;

  const remove = async () => {
    if (!confirmed || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await deleteMyAccount();
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      await wipeThisPhoneForAccount();
      // Signing out makes the root layout show the sign-in screen; navigating
      // there here as well fails, because that navigator is already gone.
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    } catch {
      setMessage('Your account could not be deleted. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        edges={['top', 'bottom']}
        header={<ScreenHeader title="Delete my account" subtitle="This can’t be undone" fallbackHref="/more" />}
      >
        <Card>
          <AppText variant="bodyStrong">What is deleted</AppText>
          <Point text="Your account, profile and sign-in" />
          <Point text="Your steps, points, rewards, missions and competition entries" />
          <Point text="Your family circles, challenges, events and other community activity" />
          <Point text="Your kitchen, shop or delivery partner profile, if you have one" />
          <Point text="Everything the app keeps on this phone for your account: sleep, journal, medical records and documents, medicines and reminders" />
        </Card>

        <Card style={styles.mt12}>
          <AppText variant="bodyStrong">What is kept</AppText>
          <AppText variant="body" tone="muted" style={styles.mt8}>
            Records of orders, payments and payouts are kept as tax and accounting law requires, with your name, phone
            number, address and location removed.
          </AppText>
        </Card>

        <Card variant="muted" style={styles.mt12}>
          <View style={styles.row}>
            <Ionicons name="information-circle-outline" size={20} color={colors.textMuted} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              If you have an order or delivery in progress, or earnings still to be paid, finish those first.
              {LEGAL_CONTACT.email ? ` Questions? Email ${LEGAL_CONTACT.email}.` : ''}
            </AppText>
          </View>
        </Card>

        <Card style={styles.mt12}>
          <TextField
            label={`Type ${CONFIRM_WORD} to confirm`}
            value={typed}
            onChangeText={setTyped}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder={CONFIRM_WORD}
            editable={!busy}
          />
          {message ? (
            <AppText variant="caption" tone="danger" style={styles.mt8}>
              {message}
            </AppText>
          ) : null}
          <View style={styles.mt12}>
            <Button
              label="Delete my account"
              icon="trash-outline"
              variant="danger"
              fullWidth
              loading={busy}
              disabled={!confirmed || busy}
              onPress={remove}
            />
          </View>
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
}

function Point({ text }: { text: string }) {
  return (
    <View style={styles.point}>
      <AppText variant="body" tone="muted">
        •
      </AppText>
      <AppText variant="body" tone="muted" style={styles.flex}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  point: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
});
