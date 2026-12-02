import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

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

const PARTNERSHIP_OPTIONS: {
  value: PartnerApplicationInput['partnershipType'];
  label: string;
  description: string;
}[] = [
  {
    value: 'sponsor_missions',
    label: 'Sponsor missions',
    description: 'Fund daily healthy actions that earn people points.',
  },
  {
    value: 'sponsor_challenges',
    label: 'Sponsor challenges',
    description: 'Back walking competitions and ward championships.',
  },
  {
    value: 'offer_rewards',
    label: 'Offer rewards',
    description: 'Let people redeem Chalega Points at your business.',
  },
  {
    value: 'health_wellness',
    label: 'Health and wellness',
    description: 'Health camps, check-ups, fitness or nutrition programmes.',
  },
  {
    value: 'community_partner',
    label: 'Community partner',
    description: 'Clubs, schools, NGOs and local organisations.',
  },
];

export default function PartnerScreen() {
  const router = useRouter();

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
    attempted && !value.trim() ? `${label} is required` : null;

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
          : 'We could not submit your application right now. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const header = (
    <ScreenHeader title="Partner with us" subtitle="Chalega Kolkata" fallbackHref="/more" />
  );

  if (submitted) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="checkmark-circle"
            title="Application received"
            message="Thank you for your interest in partnering with Chalega Kolkata. Our team will get in touch with you."
            actionLabel="Done"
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
              label="Submit application"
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
            Build healthier communities together
          </AppText>
          <AppText tone="onDarkMuted" style={styles.mt8}>
            Sponsor missions, support challenges, offer rewards or run community
            programmes with Chalega Kolkata.
          </AppText>
        </Card>

        <SectionHeader title="Business details" />
        <Card>
          <TextField
            label="Business or organisation name *"
            value={businessName}
            onChangeText={setBusinessName}
            autoCapitalize="words"
            error={required(businessName, 'Business name')}
          />
          <TextField
            label="Contact person *"
            value={contactName}
            onChangeText={setContactName}
            autoCapitalize="words"
            error={required(contactName, 'Contact person')}
          />
          <TextField
            label="Phone number *"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            icon="call-outline"
            error={required(phone, 'Phone number')}
          />
          <TextField
            label="Email address *"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            icon="mail-outline"
            error={required(email, 'Email address')}
          />
          <TextField
            label="City or area"
            value={cityArea}
            onChangeText={setCityArea}
            autoCapitalize="words"
            icon="location-outline"
          />
        </Card>

        <SectionHeader title="How would you like to partner?" />
        <View style={styles.options}>
          {PARTNERSHIP_OPTIONS.map((option) => (
            <RadioOption
              key={option.value}
              title={option.label}
              description={option.description}
              selected={partnershipType === option.value}
              onPress={() => setPartnershipType(option.value)}
            />
          ))}
        </View>

        <SectionHeader title="Tell us more" />
        <Card>
          <TextField
            label="Your idea or partnership (optional)"
            value={message}
            onChangeText={setMessage}
            multiline
            textAlignVertical="top"
          />
        </Card>

        {submitError ? (
          <Card variant="muted" style={styles.mt12}>
            <AppText tone="danger" variant="bodyStrong">
              Could not submit
            </AppText>
            <AppText variant="caption" tone="muted" style={styles.mt4}>
              {submitError}
            </AppText>
          </Card>
        ) : null}

        {attempted && !submitError && (!businessName.trim() || !contactName.trim() || !phone.trim() || !email.trim()) ? (
          <AppText variant="caption" tone="danger" style={styles.mt12}>
            Please fill in the required fields marked *.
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
