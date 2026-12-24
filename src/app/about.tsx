/**
 * About Chalega Kolkata: the public page for the website and search engines.
 * Anyone can open it without signing in. Social links and the Play Store
 * badge come from src/lib/site.ts and only show once they are filled in.
 */
import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

import { BrandLockup } from '@/components/brand/BrandLockup';
import { useT } from '@/lib/i18n';
import { SITE, socialLinks } from '@/lib/site';
import { AppText, Button, Card, Screen, StatusPill, colors, radius, space } from '@/ui';

const FEATURE_ICONS = ['footsteps', 'trophy', 'people', 'swap-horizontal', 'medkit', 'sunny'] as const;

export default function AboutPage() {
  const t = useT();
  const a = t.about;
  const router = useRouter();
  const social = socialLinks();

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.brand}>
        <BrandLockup />
      </View>

      <Card variant="hero" style={styles.gap}>
        <AppText variant="title" tone="onDark" accessibilityRole="header">
          {a.heroTitle}
        </AppText>
        <AppText tone="onDarkMuted">{a.heroBody}</AppText>
        <Button label={a.join} variant="onDark" icon="walk" onPress={() => router.push('/auth')} />
        <Button label={a.signIn} variant="ghost" onPress={() => router.push('/auth')} />
        {SITE.playStoreUrl ? (
          <Button label={a.getAndroid} variant="secondary" icon="logo-google-playstore" onPress={() => void Linking.openURL(SITE.playStoreUrl)} />
        ) : (
          <StatusPill label={a.androidSoon} tone="streak" icon="logo-android" />
        )}
      </Card>

      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {a.featuresTitle}
      </AppText>
      <View style={styles.grid}>
        {a.features.map((f, i) => (
          <Card key={f.title} style={styles.feature}>
            <View style={styles.icon}>
              <Ionicons name={FEATURE_ICONS[i % FEATURE_ICONS.length]} size={22} color={colors.primary} />
            </View>
            <AppText variant="subheading">{f.title}</AppText>
            <AppText variant="caption" tone="muted">
              {f.body}
            </AppText>
          </Card>
        ))}
      </View>

      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {a.howTitle}
      </AppText>
      <Card style={styles.gap}>
        {a.how.map((step, i) => (
          <View key={step} style={styles.step}>
            <View style={styles.stepNo}>
              <AppText variant="bodyStrong" tone="onDark">
                {i + 1}
              </AppText>
            </View>
            <AppText style={styles.flex}>{step}</AppText>
          </View>
        ))}
      </Card>

      <Card variant="muted" style={[styles.gap, styles.mt]}>
        <AppText variant="subheading">{a.privacyTitle}</AppText>
        <AppText tone="muted">{a.privacyBody}</AppText>
      </Card>

      <AppText variant="heading" accessibilityRole="header" style={styles.section}>
        {a.faqTitle}
      </AppText>
      <Card style={styles.gap}>
        {a.faq.map((f) => (
          <View key={f.q} style={styles.faq}>
            <AppText variant="bodyStrong">{f.q}</AppText>
            <AppText tone="muted">{f.a}</AppText>
          </View>
        ))}
      </Card>

      {social.length > 0 ? (
        <>
          <AppText variant="heading" accessibilityRole="header" style={styles.section}>
            {a.followTitle}
          </AppText>
          <View style={styles.social}>
            {social.map((s) => (
              <Button
                key={s.key}
                label={s.label}
                size="sm"
                variant="secondary"
                icon={s.icon as React.ComponentProps<typeof Ionicons>['name']}
                onPress={() => void Linking.openURL(s.url)}
              />
            ))}
          </View>
        </>
      ) : null}

      <View style={styles.footer}>
        <View style={styles.links}>
          <Button label={t.more.privacy} size="sm" variant="ghost" onPress={() => router.push('/privacy')} />
          <Button label={t.more.terms} size="sm" variant="ghost" onPress={() => router.push('/terms')} />
        </View>
        <AppText variant="caption" tone="subtle" align="center">
          {a.footer}
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: 'center', marginVertical: space.lg },
  gap: { gap: space.sm },
  mt: { marginTop: space.lg },
  section: { marginTop: space.xxl, marginBottom: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  feature: { flexGrow: 1, flexBasis: 260, gap: space.xs },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xs,
  },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepNo: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
  faq: { gap: 2, paddingVertical: space.xs },
  social: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  footer: { marginTop: space.xxl, gap: space.sm, alignItems: 'center' },
  links: { flexDirection: 'row', gap: space.sm },
});
