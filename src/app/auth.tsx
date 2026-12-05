import React, { useEffect, useState } from 'react';

import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import * as Linking from 'expo-linking';

import {
  useRouter,
} from 'expo-router';

import { supabase } from '@/lib/supabase';
import { startGuestSession } from '@/lib/guest-session';
import {
  applyPendingReferral,
  captureReferralCode,
  savePendingReferralCode,
} from '@/services/referralService';
import {
  AppText,
  Button,
  Card,
  Screen,
  TextField,
  colors,
  radius,
  space,
  tones,
} from '@/ui';

// --- Auth logic below (state → handleUpdatePassword) is unchanged. ---

export default function AuthScreen() {
  const router = useRouter();
  const [isLogin, setIsLogin] = useState(false);
  const [isRecovery, setIsRecovery] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Email confirmation by code. Some email apps open links in the background
  // to scan them, which uses up the one-time link before the person taps it
  // ("link expired"). The same email carries a code, which can't be used up
  // that way.
  const [confirmEmail, setConfirmEmail] = useState<string | null>(null);
  const [code, setCode] = useState('');

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState<
    'success' | 'error' | ''
  >('');

  function showMessage(
    text: string,
    type: 'success' | 'error'
  ) {
    setMessage(text);
    setMessageType(type);

    if (Platform.OS !== 'web') {
      Alert.alert(
        type === 'success' ? 'Chalega' : 'Error',
        text
      );
    }
  }

  async function handleGuestSession() {
    try {
      setLoading(true);
      await startGuestSession();
      router.replace('/');
    } catch {
      showMessage(
        'We could not start guest mode. Please try again.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }

  function getAuthRedirectUrl(path = '/auth') {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const host = window.location.hostname;
      const isLocal =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '0.0.0.0';

      // Never let a Vercel preview deployment become the recovery callback.
      // Password-reset emails must always return to the stable public Chalega URL.
      const baseUrl = isLocal
        ? window.location.origin
        : 'https://chalegaindia.vercel.app';

      return `${baseUrl}${path}`;
    }

    return Linking.createURL(path);
  }

  async function handleAuthUrl(url: string | null) {
    if (!url) return;

    try {
      // Only the path: the query and #fragment can hold sign-in tokens.
      console.log('AUTH DEEP LINK:', url.split(/[?#]/)[0]);

      const parsed = Linking.parse(url);
      let params: Record<string, any> = parsed.queryParams || {};
      let hash = url.includes('#') ? url.split('#')[1] : '';

      // On web, read the browser URL directly as well. Supabase recovery
      // links can arrive as query/hash parameters before Expo Linking sees them.
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const browserUrl = window.location.href;
        const browserQuery = new URLSearchParams(window.location.search);
        const browserHash = window.location.hash.replace(/^#/, '');

        params = {
          ...params,
          ...Object.fromEntries(browserQuery.entries()),
        };

        if (browserHash) {
          hash = browserHash;
          const hashParams = new URLSearchParams(browserHash);
          for (const [key, value] of hashParams.entries()) {
            if (!(key in params)) params[key] = value;
          }
        }
      }

      const referralParam = params.ref
        ? String(params.ref)
        : '';

      if (referralParam) {
        await captureReferralCode(referralParam);
        console.log(
          'REFERRAL CODE CAPTURED:',
          referralParam
        );
      }

      if (String(params.type || '') === 'recovery') {
        setIsRecovery(true);
        setIsLogin(false);
        setMessage('');
        setMessageType('');
      }

      // Supabase's normal native/PKCE email flow returns a one-time code.
      const code = params.code ? String(params.code) : '';

      if (code) {
        setLoading(true);

        const { error } =
          await supabase.auth.exchangeCodeForSession(code);

        if (error) {
          throw error;
        }

        if (String(params.type || '') === 'recovery') {
          setIsRecovery(true);
          setIsLogin(false);
          showMessage(
            'Email verified. Please choose a new password.',
            'success'
          );
        } else {
          showMessage(
            'Email confirmed successfully. Welcome to Chalega!',
            'success'
          );
        }

        return;
      }

      // Compatibility with Supabase links that return tokens in the URL hash.
      if (hash) {
        const hashParams = new URLSearchParams(hash);
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        const type = hashParams.get('type');

        if (accessToken && refreshToken) {
          setLoading(true);

          const { error } =
            await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });

          if (error) {
            throw error;
          }

          if (type === 'recovery') {
            setIsRecovery(true);
            setIsLogin(false);
            showMessage(
              'Email verified. Please choose a new password.',
              'success'
            );
          } else {
            showMessage(
              'Email confirmed successfully. Welcome to Chalega!',
              'success'
            );
          }
        }
      }
    } catch (error: any) {
      console.error('AUTH DEEP LINK ERROR:', error);

      showMessage(
        error?.message ||
          'This email link could not be completed. Please try again.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let mounted = true;

    Linking.getInitialURL().then((url) => {
      if (mounted && url) {
        handleAuthUrl(url);
      }
    });

    const subscription = Linking.addEventListener(
      'url',
      ({ url }) => {
        handleAuthUrl(url);
      }
    );

    const {
      data: { subscription: authSubscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      console.log('AUTH STATE EVENT:', event);

      if (event === 'PASSWORD_RECOVERY') {
        setIsRecovery(true);
        setIsLogin(false);
        setMessage('');
        setMessageType('');
      }

      if (session?.user) {
        setTimeout(() => {
          void applyPendingReferral()
            .then((result) => {
              if (result) {
                console.log(
                  'REFERRAL RECORDED:',
                  result.referralId
                );
              }
            })
            .catch((error) => {
              console.log(
                'REFERRAL RECORDING SKIPPED:',
                error?.message || error
              );
            });
        }, 0);
      }
    });

    return () => {
      mounted = false;
      subscription.remove();
      authSubscription.unsubscribe();
    };
  }, []);

  async function handleAuth() {
    console.log('AUTH BUTTON PRESSED');

    setMessage('');
    setMessageType('');

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password) {
      showMessage(
        'Please enter your email and password.',
        'error'
      );
      return;
    }

    if (!isLogin && !cleanName) {
      showMessage(
        'Please enter your name.',
        'error'
      );
      return;
    }

    if (password.length < 6) {
      showMessage(
        'Your password must contain at least 6 characters.',
        'error'
      );
      return;
    }

    try {
      setLoading(true);

      console.log(
        'Starting Supabase authentication...'
      );

      if (isLogin) {
        console.log(
          'Attempting login:',
          cleanEmail
        );

        const { data, error } =
          await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password,
          });

        console.log('Login result:', {
          signedIn: Boolean(data.user),
          error: error?.message,
        });

        if (error) {
          if (/email not confirmed/i.test(error.message)) {
            setConfirmEmail(cleanEmail);
            setCode('');
            setMessage(
              'Please confirm your email first. Enter the code from our email, or tap “Send a new code”.'
            );
            setMessageType('error');
            return;
          }
          throw error;
        }

        showMessage(
          'Login successful. Welcome back to Chalega!',
          'success'
        );

        router.replace('/');
        return;
      }

      console.log(
        'Attempting signup:',
        cleanEmail
      );

      const cleanReferralCode = referralCode.trim().toUpperCase();

      if (cleanReferralCode) {
        await savePendingReferralCode(cleanReferralCode);
      }

      const { data, error } =
        await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: getAuthRedirectUrl('/auth'),
            data: {
              full_name: cleanName,
            },
          },
        });

      console.log('Signup result:', {
        user: data.user?.email,
        session: !!data.session,
        error: error?.message,
      });

      if (error) {
        throw error;
      }

      if (data.session) {
        showMessage(
          'Account created successfully! You are now logged in.',
          'success'
        );
      } else {
        setConfirmEmail(cleanEmail);
        setCode('');
        setMessage(
          `We sent a code to ${cleanEmail}. Enter it below to confirm your account.`
        );
        setMessageType('success');
      }
    } catch (error: any) {
      console.error(
        'AUTH ERROR:',
        error
      );

      showMessage(
        error?.message ||
          'Something went wrong. Please try again.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPassword() {
    const cleanEmail = email.trim().toLowerCase();

    setMessage('');
    setMessageType('');

    if (!cleanEmail) {
      showMessage(
        'Enter your email address first.',
        'error'
      );
      return;
    }

    try {
      setLoading(true);

      const redirectTo = getAuthRedirectUrl('/reset-password');

      console.log(
        'Password recovery redirect:',
        redirectTo
      );

      const { error } =
        await supabase.auth.resetPasswordForEmail(
          cleanEmail,
          {
            redirectTo,
          }
        );

      if (error) {
        throw error;
      }

      showMessage(
        'Password reset email sent. Open the newest Chalega email and use that link. Older reset links are single-use and may no longer work.',
        'success'
      );
    } catch (error: any) {
      console.error(
        'PASSWORD RECOVERY ERROR:',
        error
      );

      showMessage(
        error?.message ||
          'Unable to send the password reset email right now.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdatePassword() {
    setMessage('');
    setMessageType('');

    if (newPassword.length < 6) {
      showMessage(
        'Your new password must contain at least 6 characters.',
        'error'
      );
      return;
    }

    try {
      setLoading(true);

      const { error } =
        await supabase.auth.updateUser({
          password: newPassword,
        });

      if (error) {
        throw error;
      }

      setNewPassword('');
      setPassword('');
      setIsRecovery(false);
      setIsLogin(true);

      showMessage(
        'Password changed successfully. You can now log in with your new password.',
        'success'
      );
    } catch (error: any) {
      console.error(
        'UPDATE PASSWORD ERROR:',
        error
      );

      showMessage(
        error?.message ||
          'Unable to change your password. Please open the reset email again.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmCode() {
    const token = code.replace(/\D/g, '');
    if (!confirmEmail) return;
    if (token.length < 6) {
      setMessage('Enter the code from the email.');
      setMessageType('error');
      return;
    }
    setLoading(true);
    setMessage('');
    setMessageType('');
    try {
      let { error } = await supabase.auth.verifyOtp({ email: confirmEmail, token, type: 'email' });
      if (error) {
        // Older sign-up codes are checked as type "signup".
        ({ error } = await supabase.auth.verifyOtp({ email: confirmEmail, token, type: 'signup' }));
      }
      if (error) {
        setMessage(
          /expired|invalid/i.test(error.message)
            ? 'That code is wrong or has expired. Check it, or send a new code.'
            : error.message
        );
        setMessageType('error');
        return;
      }
      // Signed in: the root layout opens the app.
      setConfirmEmail(null);
      setCode('');
    } catch {
      setMessage('We couldn’t check the code. Check your connection and try again.');
      setMessageType('error');
    } finally {
      setLoading(false);
    }
  }

  async function handleResendCode() {
    if (!confirmEmail) return;
    setLoading(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: confirmEmail,
        options: { emailRedirectTo: getAuthRedirectUrl('/auth') },
      });
      if (error) {
        setMessage(
          /rate|seconds|too many/i.test(error.message)
            ? 'Please wait a minute before asking for another code.'
            : error.message
        );
        setMessageType('error');
        return;
      }
      setMessage(`We sent a new code to ${confirmEmail}.`);
      setMessageType('success');
    } catch {
      setMessage('We couldn’t send a new code. Check your connection and try again.');
      setMessageType('error');
    } finally {
      setLoading(false);
    }
  }

  /* ---------------------------------------------------------------- */
  /* UI — presentation only.                                          */
  /* ---------------------------------------------------------------- */

  const banner =
    message !== '' ? (
      <View
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[
          styles.banner,
          { backgroundColor: messageType === 'success' ? tones.success.bg : tones.danger.bg },
        ]}
      >
        <Ionicons
          name={messageType === 'success' ? 'checkmark-circle' : 'alert-circle'}
          size={20}
          color={messageType === 'success' ? tones.success.fg : tones.danger.fg}
        />
        <AppText
          variant="caption"
          tone={messageType === 'success' ? 'success' : 'danger'}
          style={styles.bannerText}
        >
          {message}
        </AppText>
      </View>
    ) : null;

  const brandBlock = (title: string, subtitle: string) => (
    <View style={styles.brandBlock}>
      <Image
        source={require('../../assets/images/icon.png')}
        style={styles.logo}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
        accessibilityLabel="Chalega Kolkata"
      />
      <AppText variant="overline" tone="primary" style={styles.mt12}>
        Chalega Kolkata
      </AppText>
      <AppText variant="title" align="center" accessibilityRole="header" style={styles.mt4}>
        {title}
      </AppText>
      <AppText tone="muted" align="center" style={styles.mt4}>
        {subtitle}
      </AppText>
    </View>
  );

  if (isRecovery) {
    return (
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Screen edges={['top', 'bottom']} contentStyle={styles.content}>
          {brandBlock('Set a new password', 'Choose a new password for your Chalega account.')}
          <Card>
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
            {banner}
            <Button
              label={loading ? 'Please wait…' : 'Change password'}
              loading={loading}
              disabled={loading}
              fullWidth
              onPress={handleUpdatePassword}
            />
          </Card>
        </Screen>
      </KeyboardAvoidingView>
    );
  }

  if (confirmEmail) {
    return (
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Screen edges={['top', 'bottom']} contentStyle={styles.content}>
          {brandBlock('Confirm your email', 'Enter the code we emailed you.')}
          <Card>
            <TextField
              label="Code from the email"
              value={code}
              onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 10))}
              placeholder="123456"
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={10}
              editable={!loading}
            />
            {banner}
            <Button
              label={loading ? 'Please wait…' : 'Confirm'}
              loading={loading}
              disabled={loading}
              fullWidth
              onPress={handleConfirmCode}
            />
            <View style={styles.mt12}>
              <Button
                label="Send a new code"
                variant="secondary"
                fullWidth
                disabled={loading}
                onPress={handleResendCode}
              />
            </View>
            <View style={styles.mt8}>
              <Button
                label="Use a different email"
                variant="ghost"
                fullWidth
                disabled={loading}
                onPress={() => {
                  setConfirmEmail(null);
                  setCode('');
                  setMessage('');
                  setMessageType('');
                }}
              />
            </View>
          </Card>
          <AppText variant="caption" tone="subtle" align="center" style={styles.footer}>
            Can’t find it? Check your spam folder. Tapping the link in the email also works.
          </AppText>
        </Screen>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} contentStyle={styles.content}>
        {brandBlock(
          isLogin ? 'Welcome back' : 'Join Chalega',
          isLogin
            ? 'Sign in and continue your healthy journey.'
            : 'Walk more. Live better. Grow together in Kolkata.',
        )}

        {/* Mode switch */}
        <View style={styles.segment} accessibilityRole="tablist">
          {[
            { key: false, label: 'Create account' },
            { key: true, label: 'Sign in' },
          ].map((tab) => {
            const selected = isLogin === tab.key;
            return (
              <Pressable
                key={tab.label}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => {
                  if (selected) return;
                  setIsLogin(tab.key);
                  setPassword('');
                  setReferralCode('');
                  setMessage('');
                  setMessageType('');
                }}
                style={[styles.segmentItem, selected && styles.segmentSelected]}
              >
                <AppText
                  variant="caption"
                  style={[styles.bold, { color: selected ? colors.text : colors.textMuted }]}
                >
                  {tab.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        <Card>
          {!isLogin ? (
            <TextField
              label="Your name"
              value={name}
              onChangeText={setName}
              placeholder="Full name"
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
            />
          ) : null}

          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
          />

          <TextField
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder="At least 6 characters"
            password
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            textContentType={isLogin ? 'password' : 'newPassword'}
          />

          {!isLogin ? (
            <TextField
              label="Referral code (optional)"
              value={referralCode}
              onChangeText={setReferralCode}
              placeholder="e.g. CHALEGA123"
              autoCapitalize="characters"
              autoCorrect={false}
            />
          ) : null}

          {isLogin ? (
            <Pressable
              onPress={handleForgotPassword}
              disabled={loading}
              accessibilityRole="button"
              hitSlop={8}
              style={styles.forgot}
            >
              <AppText variant="caption" tone="primary" style={styles.bold}>
                Forgot password?
              </AppText>
            </Pressable>
          ) : null}

          {banner}

          <Button
            label={loading ? 'Please wait…' : isLogin ? 'Sign in' : 'Create account'}
            loading={loading}
            disabled={loading}
            fullWidth
            onPress={handleAuth}
          />

          {!isLogin ? (
            <AppText variant="caption" tone="subtle" align="center" style={styles.mt12}>
              By creating an account, you agree to our{' '}
              <AppText variant="caption" tone="primary" style={styles.bold} accessibilityRole="link" onPress={() => router.push('/terms')}>
                Terms of use
              </AppText>{' '}
              and{' '}
              <AppText variant="caption" tone="primary" style={styles.bold} accessibilityRole="link" onPress={() => router.push('/privacy')}>
                Privacy policy
              </AppText>
              .
            </AppText>
          ) : null}
        </Card>

        {!isLogin ? (
          <>
            <View style={styles.orRow}>
              <View style={styles.orLine} />
              <AppText variant="caption" tone="subtle">
                or
              </AppText>
              <View style={styles.orLine} />
            </View>
            <Button
              label="Explore the app first"
              variant="secondary"
              icon="compass-outline"
              fullWidth
              disabled={loading}
              onPress={handleGuestSession}
            />
            <AppText variant="caption" tone="subtle" align="center" style={styles.mt8}>
              No account needed. You can create one later.
            </AppText>
          </>
        ) : null}

        <AppText variant="caption" tone="subtle" align="center" style={styles.footer}>
          Your profile, steps, points and achievements stay connected to your account.
        </AppText>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  content: { paddingTop: space.xxl },
  brandBlock: { alignItems: 'center', marginBottom: space.xl },
  logo: { width: 72, height: 72, borderRadius: radius.xl },
  segment: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    marginBottom: space.lg,
  },
  segmentItem: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  segmentSelected: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  forgot: { alignSelf: 'flex-end', marginTop: -space.sm, marginBottom: space.lg, minHeight: 32, justifyContent: 'center' },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    marginBottom: space.lg,
  },
  bannerText: { flex: 1 },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginVertical: space.xl },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong },
  footer: { marginTop: space.xxl },
});
