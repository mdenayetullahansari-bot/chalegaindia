import React, { useEffect, useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import {
  AppText,
  Button,
  Card,
  LoadingState,
  Screen,
  TextField,
  radius,
  space,
  tones,
} from '@/ui';

// --- Recovery logic below is unchanged. ---

export default function ResetPasswordScreen() {
  const router = useRouter();
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  function showMessage(text: string, isError = false) {
    setMessage(text);
    setError(isError);

    if (Platform.OS !== 'web') {
      Alert.alert(isError ? 'Password Reset' : 'Chalega', text);
    }
  }

  async function completeRecovery(url: string | null) {
    try {
      let query: Record<string, string> = {};
      let hash = '';

      if (url) {
        const parsed = Linking.parse(url);
        query = Object.fromEntries(
          Object.entries(parsed.queryParams || {}).map(([key, value]) => [
            key,
            String(value ?? ''),
          ])
        );
        hash = url.includes('#') ? url.split('#')[1] : '';
      }

      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const browserQuery = new URLSearchParams(window.location.search);
        query = {
          ...query,
          ...Object.fromEntries(browserQuery.entries()),
        };

        const browserHash = window.location.hash.replace(/^#/, '');
        if (browserHash) hash = browserHash;
      }

      const code = query.code;

      if (code) {
        const { error: exchangeError } =
          await supabase.auth.exchangeCodeForSession(code);

        if (exchangeError) throw exchangeError;
      }

      if (hash) {
        const hashParams = new URLSearchParams(hash);
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');

        if (accessToken && refreshToken) {
          const { error: sessionError } =
            await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });

          if (sessionError) throw sessionError;
        }
      }

      const { data } = await supabase.auth.getSession();

      if (!data.session) {
        throw new Error(
          'The reset link was opened, but the recovery session was not created. Please request a fresh reset email.'
        );
      }

      setReady(true);
      showMessage('Your reset link is verified. Choose a new password.');
    } catch (err: any) {
      console.error('RESET PASSWORD ERROR:', err);
      const message =
        err?.message ||
        'This reset link could not be completed. Please request a new one.';

      showMessage(
        message.includes('expired') || message.includes('invalid')
          ? 'This reset link has already been used or expired. Please request a fresh password-reset email and use the newest email only.'
          : message,
        true
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let mounted = true;

    const run = async () => {
      // On web, the browser URL is authoritative. Expo Linking may return
      // null even though Supabase has already redirected this tab here.
      const initialUrl =
        Platform.OS === 'web' && typeof window !== 'undefined'
          ? window.location.href
          : await Linking.getInitialURL();

      if (mounted) {
        await completeRecovery(initialUrl);
      }
    };

    run();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session) {
        setReady(true);
        setLoading(false);
        showMessage('Your reset link is verified. Choose a new password.');
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleUpdatePassword() {
    setMessage('');
    setError(false);

    if (newPassword.length < 6) {
      showMessage('Your new password must contain at least 6 characters.', true);
      return;
    }

    try {
      setLoading(true);

      const { error: updateError } =
        await supabase.auth.updateUser({
          password: newPassword,
        });

      if (updateError) throw updateError;

      await supabase.auth.signOut();

      setNewPassword('');
      setReady(false);
      showMessage('Password changed successfully. You can now log in.');

      setTimeout(() => {
        router.replace('/auth');
      }, 900);
    } catch (err: any) {
      console.error('UPDATE PASSWORD ERROR:', err);
      showMessage(
        err?.message ||
          'Unable to change the password. Please request a fresh reset email.',
        true
      );
    } finally {
      setLoading(false);
    }
  }

  /* ---------------------------------------------------------------- */
  /* UI — presentation only.                                          */
  /* ---------------------------------------------------------------- */

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} contentStyle={styles.content}>
        <View style={styles.brandBlock}>
          <Image
            source={require('../../assets/images/icon.png')}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="Chalega Kolkata"
          />
          <AppText variant="overline" tone="primary" style={styles.mt12}>
            Chalega Kolkata
          </AppText>
          <AppText variant="title" align="center" accessibilityRole="header" style={styles.mt4}>
            Reset your password
          </AppText>
          <AppText tone="muted" align="center" style={styles.mt4}>
            {ready
              ? 'Your reset link is verified. Choose a new password below.'
              : 'We’re checking the link from your password-reset email.'}
          </AppText>
        </View>

        <Card>
          {loading ? <LoadingState label="Verifying reset link…" /> : null}

          {!loading && ready ? (
            <TextField
              label="New password"
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="At least 6 characters"
              password
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
            />
          ) : null}

          {message !== '' ? (
            <View
              accessibilityRole="alert"
              style={[styles.banner, { backgroundColor: error ? tones.danger.bg : tones.success.bg }]}
            >
              <Ionicons
                name={error ? 'alert-circle' : 'checkmark-circle'}
                size={20}
                color={error ? tones.danger.fg : tones.success.fg}
              />
              <AppText variant="caption" tone={error ? 'danger' : 'success'} style={styles.flex}>
                {message}
              </AppText>
            </View>
          ) : null}

          {!loading && ready ? (
            <Button label="Change password" fullWidth onPress={handleUpdatePassword} />
          ) : null}

          {!loading && !ready ? (
            <Button
              label="Back to sign in"
              variant="secondary"
              icon="arrow-back"
              fullWidth
              onPress={() => router.replace('/auth')}
            />
          ) : null}
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mt4: { marginTop: space.xs },
  mt12: { marginTop: space.md },
  content: { paddingTop: space.xxl },
  brandBlock: { alignItems: 'center', marginBottom: space.xl },
  logo: { width: 72, height: 72, borderRadius: radius.xl },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    marginBottom: space.lg,
  },
});
