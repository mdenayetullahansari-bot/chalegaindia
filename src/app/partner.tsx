import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { getStrings, useT } from '@/lib/i18n';

import {
  submitMyPartnerApplication,
  type PartnerApplicationInput,
} from '@/services/partnerService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  IconBadge,
  RadioOption,
  Screen,
  ScreenHeader,
  SectionHeader,
  TextField,
  colors,
  space,
} from '@/ui';

/** Stored values, in the order shown. Labels come from t.partner.options. */
const PARTNERSHIP_OPTIONS: PartnerApplicationInput['partnershipType'][] = [
  'sponsor_missions',
  'sponsor_challenges',
  'offer_rewards',
  'health_wellness',
  'community_partner',
];

export default function PartnerScreen() {
  const router = useRouter();
  const w = useT().partner;

  const [businessName, setBusinessName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [cityArea, setCityArea] = useState('');
  const [partnershipType, setPartnershipType] =
    useState<PartnerApplicationInput['partnershipType']>('sponsor_missions');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const required = (value: string, label: string) =>
    attempted && !value.trim() ? w.required(label) : null;

  const submitApplication = async () => {
    if (submitting) return;

    setAttempted(true);
    setSubmitError(null);

    // Same required fields as before.
    if (!businessName.trim() || !contactName.trim() || !phone.trim() || !email.trim()) {
      return;
    }

    try {
      setSubmitting(true);

      const application: PartnerApplicationInput = {
        businessName,
        contactName,
        phone,
        email,
        cityArea,
        partnershipType,
        message,
      };

      await submitMyPartnerApplication(application);
      setSubmitted(true);
    } catch (error) {
      console.log('Partner application submission failed:', error);
      setSubmitError(
        error instanceof Error
          ? error.message
          : getStrings().partner.submitFailed,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const header = (
    <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/more" />
  );

  if (submitted) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="checkmark-circle"
            title={w.receivedTitle}
            message={w.receivedBody}
            actionLabel={w.done}
            onAction={() => router.back()}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Screen
        edges={['top', 'bottom']}
        header={header}
        footer={
          <View style={styles.footer}>
            <Button
              label={w.submit}
              icon="send"
              loading={submitting}
              fullWidth
              onPress={submitApplication}
            />
          </View>
        }
      >
        <Card variant="hero">
          <IconBadge name="people" tone="primary" size="lg" />
          <AppText variant="title" tone="onDark" style={styles.mt12}>
            {w.heroTitle}
          </AppText>
          <AppText tone="onDarkMuted" style={styles.mt8}>
            {w.heroBody}
          </AppText>
        </Card>

        <SectionHeader title={w.detailsSection} />
        <Card>
          <TextField
            label={w.businessLabel}
            value={businessName}
            onChangeText={setBusinessName}
            autoCapitalize="words"
            error={required(businessName, w.businessName)}
          />
          <TextField
            label={w.contactLabel}
            value={contactName}
            onChangeText={setContactName}
            autoCapitalize="words"
            error={required(contactName, w.contactName)}
          />
          <TextField
            label={w.phoneLabel}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            icon="call-outline"
            error={required(phone, w.phoneName)}
          />
          <TextField
            label={w.emailLabel}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            icon="mail-outline"
            error={required(email, w.emailName)}
          />
          <TextField
            label={w.area}
            value={cityArea}
            onChangeText={setCityArea}
            autoCapitalize="words"
            icon="location-outline"
          />
        </Card>

        <SectionHeader title={w.howSection} />
        <View style={styles.options}>
          {PARTNERSHIP_OPTIONS.map((value) => (
            <RadioOption
              key={value}
              title={w.options[value].label}
              description={w.options[value].description}
              selected={partnershipType === value}
              onPress={() => setPartnershipType(value)}
            />
          ))}
        </View>

        <SectionHeader title={w.moreSection} />
        <Card>
          <TextField
            label={w.idea}
            value={message}
            onChangeText={setMessage}
            multiline
            textAlignVertical="top"
          />
        </Card>

        {submitError ? (
          <Card variant="muted" style={styles.mt12}>
            <AppText tone="danger" variant="bodyStrong">
              {w.couldNotSubmit}
            </AppText>
            <AppText variant="caption" tone="muted" style={styles.mt4}>
              {submitError}
            </AppText>
          </Card>
        ) : null}

        {attempted && !submitError && (!businessName.trim() || !contactName.trim() || !phone.trim() || !email.trim()) ? (
          <AppText variant="caption" tone="danger" style={styles.mt12}>
            {w.fillRequired}
          </AppText>
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  mt4: { marginTop: space.xs },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  options: { gap: space.sm },
  footer: { paddingHorizontal: space.gutter, paddingVertical: space.md },
});
