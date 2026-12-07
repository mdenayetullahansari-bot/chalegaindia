import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { useT } from '@/lib/i18n';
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
  const t = useT();
  if (!FEATURES.accountDeletion) return <FeatureUnavailable title={t.deleteAccount.title} />;
  return <DeleteAccount />;
}

function DeleteAccount() {
  const w = useT().deleteAccount;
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
      setMessage(w.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        edges={['top', 'bottom']}
        header={<ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/more" />}
      >
        <Card>
          <AppText variant="bodyStrong">{w.deletedTitle}</AppText>
          <Point text={w.deleted1} />
          <Point text={w.deleted2} />
          <Point text={w.deleted3} />
          <Point text={w.deleted4} />
          <Point text={w.deleted5} />
        </Card>

        <Card style={styles.mt12}>
          <AppText variant="bodyStrong">{w.keptTitle}</AppText>
          <AppText variant="body" tone="muted" style={styles.mt8}>
            {w.kept}
          </AppText>
        </Card>

        <Card variant="muted" style={styles.mt12}>
          <View style={styles.row}>
            <Ionicons name="information-circle-outline" size={20} color={colors.textMuted} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              {w.finishFirst}
              {LEGAL_CONTACT.email ? w.questions(LEGAL_CONTACT.email) : ''}
            </AppText>
          </View>
        </Card>

        <Card style={styles.mt12}>
          <TextField
            label={w.typeToConfirm(CONFIRM_WORD)}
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
              label={w.title}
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
