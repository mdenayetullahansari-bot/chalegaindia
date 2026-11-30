import React from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { supabase } from '@/lib/supabase';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  LoadingState,
  Screen,
  ScreenHeader,
  colors,
  palette,
  radius,
  space,
} from '@/ui';

export default function GardenCertificate() {
  const router = useRouter();

  const [certificateId, setCertificateId] = React.useState<string | null>(null);
  const [issuedAt, setIssuedAt] = React.useState<string | null>(null);
  const [profileName, setProfileName] = React.useState('GardenVerse Home Gardener');
  const [loading, setLoading] = React.useState(true);
  const [errorMessage, setErrorMessage] = React.useState('');
  const [reloadKey, setReloadKey] = React.useState(0);

  React.useEffect(() => {
    let mounted = true;

    const load = async () => {
      setLoading(true);
      setErrorMessage('');

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      // A failed lookup (e.g. offline) is not the same as being signed out.
      if (userError && userError.name !== 'AuthSessionMissingError') {
        if (mounted) {
          setErrorMessage('We couldn’t reach the server. Check your connection and try again.');
          setLoading(false);
        }
        return;
      }

      if (!user) {
        if (mounted) {
          setErrorMessage('Please sign in to access your GardenVerse certificate.');
          setLoading(false);
        }
        return;
      }

      const [{ data: profile }, { data, error }] = await Promise.all([
        supabase.from('profiles').select('full_name, username').eq('id', user.id).maybeSingle(),
        supabase.rpc('issue_garden_certificate'),
      ]);

      if (!mounted) return;

      const name =
        profile?.full_name?.trim() || profile?.username?.trim() || 'GardenVerse Home Gardener';

      setProfileName(name);

      if (error) {
        const message = error.message || '';
        if (message.toLowerCase().includes('complete all 6')) {
          setErrorMessage('Complete all 6 GardenVerse Learn & Grow lessons first.');
        } else {
          setErrorMessage('Your certificate could not be issued yet. Please try again.');
        }
        setLoading(false);
        return;
      }

      if (!data?.certificate_id) {
        setErrorMessage('Your certificate could not be issued yet. Please try again.');
        setLoading(false);
        return;
      }

      setCertificateId(data.certificate_id);
      // Show the server's issue date only if it provides one; never assume a year.
      const issued = data.issued_at ?? data.created_at ?? null;
      setIssuedAt(typeof issued === 'string' ? issued : null);
      setLoading(false);
    };

    load();

    return () => {
      mounted = false;
    };
  }, [reloadKey]);

  const shareCertificate = async () => {
    if (!certificateId) return;

    await Share.share({
      message:
        '🌱 I completed the GardenVerse Learn & Grow training!\n\n' +
        'Certificate: GardenVerse Home Gardener\n' +
        `Certificate ID: ${certificateId}\n\n` +
        'Powered by CHALEGA KOLKATA',
    });
  };

  const header = <ScreenHeader title="Certificate" subtitle="GardenVerse" fallbackHref="/garden-learn" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Checking your certificate…" />
      </Screen>
    );
  }

  if (errorMessage || !certificateId) {
    const notEligible = errorMessage.includes('Complete all');
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon={notEligible ? 'lock-closed-outline' : 'cloud-offline-outline'}
            title="Certificate not ready yet"
            message={errorMessage || 'Complete all 6 GardenVerse Learn & Grow lessons first.'}
            actionLabel={notEligible ? 'Continue Learn & Grow' : 'Try again'}
            onAction={() =>
              notEligible ? router.replace('/garden-learn') : setReloadKey((k) => k + 1)
            }
          />
        </Card>
      </Screen>
    );
  }

  const issuedLabel = (() => {
    if (!issuedAt) return null;
    const d = new Date(issuedAt);
    return Number.isNaN(d.getTime())
      ? null
      : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  })();

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <View style={styles.certificate} accessibilityLabel={`Certificate of completion awarded to ${profileName}`}>
        <View style={styles.seal}>
          <Ionicons name="leaf" size={28} color={palette.white} />
        </View>

        <AppText variant="overline" tone="success" align="center" style={styles.mt16}>
          Chalega GardenVerse
        </AppText>
        <AppText variant="heading" align="center" style={styles.mt4}>
          Certificate of Completion
        </AppText>

        <View style={styles.rule} />

        <AppText tone="muted" align="center">
          This certificate is proudly awarded to
        </AppText>
        <AppText variant="title" align="center" style={styles.name}>
          {profileName}
        </AppText>
        <AppText tone="muted" align="center">
          for successfully completing the
        </AppText>
        <AppText variant="subheading" tone="success" align="center" style={styles.mt4}>
          LEARN & GROW
        </AppText>
        <AppText tone="muted" align="center" style={styles.mt4}>
          beginner gardening training programme and learning the fundamentals of plant care,
          growing and composting.
        </AppText>

        <View style={styles.badge}>
          <Ionicons name="ribbon" size={16} color={colors.success} />
          <AppText variant="caption" tone="success" style={styles.bold}>
            HOME GARDENER
          </AppText>
        </View>

        <View style={styles.details}>
          <View style={styles.flex}>
            <AppText variant="overline" tone="muted">
              Certificate ID
            </AppText>
            <AppText variant="bodyStrong" selectable>
              {certificateId}
            </AppText>
          </View>
          {issuedLabel ? (
            <View style={styles.right}>
              <AppText variant="overline" tone="muted">
                Issued
              </AppText>
              <AppText variant="bodyStrong">{issuedLabel}</AppText>
            </View>
          ) : null}
        </View>
      </View>

      <Button
        label="Share certificate"
        icon="share-social"
        fullWidth
        onPress={shareCertificate}
        style={styles.mt16}
        disabled={Platform.OS === 'web' && typeof navigator !== 'undefined' && !('share' in navigator)}
      />
      <AppText variant="caption" tone="subtle" align="center" style={styles.mt8}>
        Share your achievement with friends and family.
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt16: { marginTop: space.lg },
  certificate: {
    alignItems: 'center',
    padding: space.xxl,
    borderRadius: radius.xl,
    borderWidth: 2,
    borderColor: colors.success,
    backgroundColor: colors.surface,
  },
  seal: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rule: {
    width: 64,
    height: 2,
    backgroundColor: colors.success,
    marginVertical: space.lg,
    borderRadius: 1,
  },
  name: { marginVertical: space.sm },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: space.lg,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.successSoft,
  },
  details: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    gap: space.md,
    marginTop: space.xl,
    paddingTop: space.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  right: { alignItems: 'flex-end' },
});
