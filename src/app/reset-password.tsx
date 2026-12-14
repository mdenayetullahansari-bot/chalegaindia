import React, { useEffect, useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { getStrings, useT } from '@/lib/i18n';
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

/** Text for messages set from the recovery flow, read when they show. */
const rp = () => getStrings().resetPassword;

// --- Recovery logic below is unchanged. ---

export default function ResetPasswordScreen() {
  const router = useRouter();
  const w = useT().resetPassword;
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  function showMessage(text: string, isError = false) {
    setMessage(text);
    setError(isError);

    if (Platform.OS !== 'web') {
      Alert.alert(isError ? rp().errorTitle : 'Chalega', text);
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
        throw new Error(rp().noSession);
      }

      setReady(true);
      showMessage(rp().verified);
    } catch (err: any) {
      console.error('RESET PASSWORD ERROR:', err);
      const message =
        err?.message ||
        rp().linkFailed;

      showMessage(
        message.includes('expired') || message.includes('invalid')
          ? rp().expired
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
        showMessage(rp().verified);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read the recovery link once, on mount
  }, []);

  async function handleUpdatePassword() {
    setMessage('');
    setError(false);

    if (newPassword.length < 6) {
      showMessage(rp().tooShort, true);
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
      showMessage(rp().changed);

      setTimeout(() => {
        router.replace('/auth');
      }, 900);
    } catch (err: any) {
      console.error('UPDATE PASSWORD ERROR:', err);
      showMessage(
        err?.message ||
          rp().changeFailed,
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
            source={require('../../assets/images/logo-216.png')}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="Chalega Kolkata"
          />
          <AppText variant="overline" tone="primary" style={styles.mt12}>
            Chalega Kolkata
          </AppText>
          <AppText variant="title" align="center" accessibilityRole="header" style={styles.mt4}>
            {w.title}
          </AppText>
          <AppText tone="muted" align="center" style={styles.mt4}>
            {ready ? w.verifiedSub : w.checkingSub}
          </AppText>
        </View>

        <Card>
          {loading ? <LoadingState label={w.verifying} /> : null}

          {!loading && ready ? (
            <TextField
              label={w.newPassword}
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder={w.placeholder}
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
            <Button label={w.change} fullWidth onPress={handleUpdatePassword} />
          ) : null}

          {!loading && !ready ? (
            <Button
              label={w.back}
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
