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
import { getStrings, useT } from '@/lib/i18n';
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

/** Text for messages set from the auth flow, read when they show. */
const au = () => getStrings().auth;

// --- Auth logic below (state → handleUpdatePassword) is unchanged. ---

export default function AuthScreen() {
  const router = useRouter();
  const t = useT();
  const w = t.auth;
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
        type === 'success' ? 'Chalega' : au().errorTitle,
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
        au().guestFailed,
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
            au().emailVerified,
            'success'
          );
        } else {
          showMessage(
            au().emailConfirmed,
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
              au().emailVerified,
              'success'
            );
          } else {
            showMessage(
              au().emailConfirmed,
              'success'
            );
          }
        }
      }
    } catch (error: any) {
      console.error('AUTH DEEP LINK ERROR:', error);

      showMessage(
        error?.message ||
          au().linkFailed,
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- set up the link and auth listeners once, on mount
  }, []);

  async function handleAuth() {
    console.log('AUTH BUTTON PRESSED');

    setMessage('');
    setMessageType('');

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password) {
      showMessage(
        au().enterBoth,
        'error'
      );
      return;
    }

    if (!isLogin && !cleanName) {
      showMessage(
        au().enterName,
        'error'
      );
      return;
    }

    if (password.length < 6) {
      showMessage(
        au().passwordShort,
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
          // Supabase's message is English-only and doesn't say what to do.
          // Most often the person never created an account.
          if (
            (error as { code?: string }).code === 'invalid_credentials' ||
            /invalid login credentials/i.test(error.message)
          ) {
            showMessage(au().wrongLogin, 'error');
            return;
          }
          if (/email not confirmed/i.test(error.message)) {
            setConfirmEmail(cleanEmail);
            setCode('');
            setMessage(
              au().confirmFirst
            );
            setMessageType('error');
            return;
          }
          throw error;
        }

        showMessage(
          au().loginOk,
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
        if (
          (error as { code?: string }).code === 'user_already_exists' ||
          /already registered/i.test(error.message)
        ) {
          setIsLogin(true);
          showMessage(au().alreadyRegistered, 'error');
          return;
        }
        throw error;
      }

      if (data.session) {
        showMessage(
          au().accountCreated,
          'success'
        );
      } else {
        setConfirmEmail(cleanEmail);
        setCode('');
        setMessage(
          au().codeSent(cleanEmail)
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
          au().somethingWrong,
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
        au().enterEmailFirst,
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
        au().resetSent,
        'success'
      );
    } catch (error: any) {
      console.error(
        'PASSWORD RECOVERY ERROR:',
        error
      );

      showMessage(
        error?.message ||
          au().resetFailed,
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
        au().newPasswordShort,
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
        au().passwordChanged,
        'success'
      );
    } catch (error: any) {
      console.error(
        'UPDATE PASSWORD ERROR:',
        error
      );

      showMessage(
        error?.message ||
          au().changeFailed,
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
      setMessage(au().enterCode);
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
            ? au().codeWrong
            : error.message
        );
        setMessageType('error');
        return;
      }
      // Signed in: the root layout opens the app.
      setConfirmEmail(null);
      setCode('');
    } catch {
      setMessage(au().codeCheckFailed);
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
            ? au().waitMinute
            : error.message
        );
        setMessageType('error');
        return;
      }
      setMessage(au().newCodeSent(confirmEmail));
      setMessageType('success');
    } catch {
      setMessage(au().newCodeFailed);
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
        source={require('../../assets/images/logo-216.png')}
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
          {brandBlock(w.newTitle, w.newSub)}
          <Card>
            <TextField
              label={w.newPassword}
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder={w.atLeast6}
              password
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
            />
            {banner}
            <Button
              label={loading ? w.pleaseWait : w.changePassword}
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
          {brandBlock(w.confirmTitle, w.confirmSub)}
          <Card>
            <TextField
              label={w.codeLabel}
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
              label={loading ? w.pleaseWait : w.confirm}
              loading={loading}
              disabled={loading}
              fullWidth
              onPress={handleConfirmCode}
            />
            <View style={styles.mt12}>
              <Button
                label={w.sendNewCode}
                variant="secondary"
                fullWidth
                disabled={loading}
                onPress={handleResendCode}
              />
            </View>
            <View style={styles.mt8}>
              <Button
                label={w.differentEmail}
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
            {w.spamNote}
          </AppText>
        </Screen>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} contentStyle={styles.content}>
        {brandBlock(
          isLogin ? w.welcomeBack : w.join,
          isLogin
            ? w.welcomeBackSub
            : w.joinSub,
        )}

        {/* Mode switch */}
        <View style={styles.segment} accessibilityRole="tablist">
          {[
            { key: false, label: w.createAccount },
            { key: true, label: w.signIn },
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
              label={w.yourName}
              value={name}
              onChangeText={setName}
              placeholder={w.fullName}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
            />
          ) : null}

          <TextField
            label={w.email}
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
            label={w.password}
            value={password}
            onChangeText={setPassword}
            placeholder={w.atLeast6}
            password
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            textContentType={isLogin ? 'password' : 'newPassword'}
          />

          {!isLogin ? (
            <TextField
              label={w.referral}
              value={referralCode}
              onChangeText={setReferralCode}
              placeholder={w.referralPlaceholder}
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
                {w.forgot}
              </AppText>
            </Pressable>
          ) : null}

          {banner}

          <Button
            label={loading ? w.pleaseWait : isLogin ? w.signIn : w.createAccount}
            loading={loading}
            disabled={loading}
            fullWidth
            onPress={handleAuth}
          />

          {!isLogin ? (
            <AppText variant="caption" tone="subtle" align="center" style={styles.mt12}>
              {w.agreePrefix}{' '}
              <AppText variant="caption" tone="primary" style={styles.bold} accessibilityRole="link" onPress={() => router.push('/terms')}>
                {t.legal.termsTitle}
              </AppText>{' '}
              {w.and}{' '}
              <AppText variant="caption" tone="primary" style={styles.bold} accessibilityRole="link" onPress={() => router.push('/privacy')}>
                {t.legal.privacyTitle}
              </AppText>
              {w.agreeSuffix}
            </AppText>
          ) : null}
        </Card>

        {!isLogin ? (
          <>
            <View style={styles.orRow}>
              <View style={styles.orLine} />
              <AppText variant="caption" tone="subtle">
                {w.or}
              </AppText>
              <View style={styles.orLine} />
            </View>
            <Button
              label={w.explore}
              variant="secondary"
              icon="compass-outline"
              fullWidth
              disabled={loading}
              onPress={handleGuestSession}
            />
            <AppText variant="caption" tone="subtle" align="center" style={styles.mt8}>
              {w.noAccountNeeded}
            </AppText>
          </>
        ) : null}

        <AppText variant="caption" tone="subtle" align="center" style={styles.footer}>
          {w.footer}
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
