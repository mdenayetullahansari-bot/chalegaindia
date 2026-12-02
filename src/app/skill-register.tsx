import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { supabase } from '@/lib/supabase';
import {
  MySkillProvider,
  SkillCategory,
  errorMessage,
  getMySkillProvider,
  getMyWardId,
  getSkillCategories,
  saveMySkillProvider,
} from '@/services/skillsService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  RadioOption,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  TextField,
  colors,
  space,
} from '@/ui';

const STATUS_COPY: Record<MySkillProvider['status'], { label: string; tone: 'warning' | 'success' | 'danger' | 'neutral'; text: string }> = {
  pending: {
    label: 'Under review',
    tone: 'warning',
    text: 'The Chalega team checks every profile before it appears to neighbours. This usually takes 1–2 days.',
  },
  approved: {
    label: 'Live',
    tone: 'success',
    text: 'Neighbours can find and book you. Changing your skill category sends the profile back for review.',
  },
  rejected: {
    label: 'Needs changes',
    tone: 'danger',
    text: 'Please update your profile using the note below, then save to send it for review again.',
  },
  suspended: {
    label: 'Suspended',
    tone: 'neutral',
    text: 'Your profile is hidden. Please contact Chalega support.',
  },
};

export default function SkillRegisterScreen() {
  if (!FEATURES.wardSkills) return <FeatureUnavailable title="Offer your skills" fallbackHref="/skills" />;
  return <SkillRegisterForm />;
}

function SkillRegisterForm() {
  const router = useRouter();
  const [categories, setCategories] = useState<SkillCategory[]>([]);
  const [existing, setExisting] = useState<MySkillProvider | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  const [displayName, setDisplayName] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [wardText, setWardText] = useState('');
  const [area, setArea] = useState('');
  const [bio, setBio] = useState('');
  const [priceText, setPriceText] = useState('');
  const [priceUnit, setPriceUnit] = useState('');
  const [availability, setAvailability] = useState('');
  const [phone, setPhone] = useState('');

  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setIsGuest(!user || Boolean(user.is_anonymous));

      const [cats, mine, ward] = await Promise.all([
        getSkillCategories(),
        getMySkillProvider(),
        getMyWardId(),
      ]);
      setCategories(cats);
      setExisting(mine);

      if (mine) {
        setDisplayName(mine.display_name);
        setCategoryId(mine.category_id);
        setWardText(mine.ward_id ? String(mine.ward_id) : '');
        setArea(mine.area ?? '');
        setBio(mine.bio ?? '');
        setPriceText(mine.price_from != null ? String(mine.price_from) : '');
        setPriceUnit(mine.price_unit ?? '');
        setAvailability(mine.availability ?? '');
        setPhone(mine.phone);
      } else if (ward) {
        setWardText(String(ward));
      }
      setState('ready');
    } catch (error) {
      console.log('Ward Skills: register load failed', error);
      setState('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const wardId = wardText.trim() ? Number(wardText.trim()) : null;
  const price = priceText.trim() ? Number(priceText.trim()) : null;

  const errors = {
    displayName: displayName.trim().length < 2 ? 'Please enter your name or business name' : null,
    category: !categoryId ? 'Please choose your skill' : null,
    ward: wardId !== null && (!Number.isInteger(wardId) || wardId < 1 || wardId > 209) ? 'Ward must be a number from 1 to 209' : null,
    price: price !== null && (!Number.isInteger(price) || price < 0) ? 'Enter a whole amount in rupees' : null,
    phone: !/^[0-9+ ]{10,15}$/.test(phone.trim()) ? 'Please enter a valid phone number' : null,
  };
  const valid = Object.values(errors).every((e) => e === null);
  const show = (e: string | null) => (attempted ? e : null);

  const save = async () => {
    setAttempted(true);
    setSaveError(null);
    if (!valid || !categoryId) return;
    setSaving(true);
    try {
      await saveMySkillProvider({
        displayName: displayName.trim(),
        categoryId,
        wardId,
        area: area.trim(),
        bio: bio.trim(),
        priceFrom: price,
        priceUnit: priceUnit.trim(),
        availability: availability.trim(),
        phone: phone.trim(),
      });
      setSaved(true);
    } catch (error) {
      setSaveError(errorMessage(error, 'We couldn’t save your profile. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const header = (
    <ScreenHeader
      title={existing ? 'Your skill profile' : 'Offer your skills'}
      subtitle="Ward Skills"
      fallbackHref="/skills"
    />
  );

  if (state === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState />
      </Screen>
    );
  }

  if (state === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title="We couldn’t load your profile" onRetry={() => { setState('loading'); load(); }} />
        </Card>
      </Screen>
    );
  }

  if (isGuest) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="person-add"
            title="Create an account first"
            message="To offer your skills, neighbours need to know who you are. Create a free account, then come back."
            actionLabel="Create account"
            onAction={() => router.push('/auth')}
          />
        </Card>
      </Screen>
    );
  }

  if (saved) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="checkmark-circle"
            title="Profile saved"
            message={
              existing?.status === 'approved' && existing.category_id === categoryId
                ? 'Your changes are live.'
                : 'Thank you. The Chalega team will review your profile before it appears to neighbours.'
            }
            actionLabel="Back to Ward Skills"
            onAction={() => router.replace('/skills')}
          />
        </Card>
      </Screen>
    );
  }

  const status = existing ? STATUS_COPY[existing.status] : null;

  return (
    <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        edges={['top', 'bottom']}
        header={header}
        footer={
          <View style={styles.footer}>
            <Button
              label={existing ? 'Save changes' : 'Send for review'}
              icon="checkmark"
              loading={saving}
              fullWidth
              disabled={existing?.status === 'suspended'}
              onPress={save}
            />
          </View>
        }
      >
        {status ? (
          <Card>
            <View style={styles.rowBetween}>
              <AppText variant="subheading">Profile status</AppText>
              <StatusPill label={status.label} tone={status.tone} />
            </View>
            <AppText variant="caption" tone="muted" style={styles.mt8}>
              {status.text}
            </AppText>
            {existing?.admin_note ? (
              <AppText variant="caption" style={styles.mt8}>
                Note from Chalega: {existing.admin_note}
              </AppText>
            ) : null}
          </Card>
        ) : (
          <Card variant="hero">
            <AppText variant="title" tone="onDark">
              Earn by helping neighbours
            </AppText>
            <AppText tone="onDarkMuted" style={styles.mt8}>
              List your skill once. Neighbours send you requests; you accept, decline or send a
              quote. Customers pay you directly. Chalega takes no commission in this first version.
            </AppText>
          </Card>
        )}

        <SectionHeader title="About you" />
        <Card>
          <TextField
            label="Your name or business name *"
            value={displayName}
            onChangeText={setDisplayName}
            autoCapitalize="words"
            error={show(errors.displayName)}
          />
          <TextField
            label="Phone number *"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            icon="call-outline"
            hint="Shown to a customer only after you accept their request."
            error={show(errors.phone)}
          />
          <TextField
            label="About your work"
            value={bio}
            onChangeText={setBio}
            multiline
            textAlignVertical="top"
            placeholder="e.g. 15 years cooking biryani for weddings and pujos"
            maxLength={600}
          />
        </Card>

        <SectionHeader title="Your skill *" />
        <View style={styles.options}>
          {categories.map((c) => (
            <RadioOption
              key={c.id}
              title={c.name_en}
              description={c.name_bn}
              selected={categoryId === c.id}
              onPress={() => setCategoryId(c.id)}
            />
          ))}
        </View>
        {show(errors.category) ? (
          <AppText variant="caption" tone="danger" style={styles.mt8}>
            {errors.category}
          </AppText>
        ) : null}

        <SectionHeader title="Where and when" />
        <Card>
          <TextField
            label="KMC ward number"
            value={wardText}
            onChangeText={setWardText}
            keyboardType="number-pad"
            hint="Neighbours in your ward see you first."
            error={show(errors.ward)}
          />
          <TextField
            label="Area or neighbourhood"
            value={area}
            onChangeText={setArea}
            icon="location-outline"
            placeholder="e.g. Entally, near Padmapukur"
          />
          <TextField
            label="Usually available"
            value={availability}
            onChangeText={setAvailability}
            placeholder="e.g. Weekdays after 5 pm, all day Sunday"
          />
        </Card>

        <SectionHeader title="Price guide" />
        <Card>
          <TextField
            label="Starting price (₹)"
            value={priceText}
            onChangeText={setPriceText}
            keyboardType="number-pad"
            prefix="₹"
            hint="Leave empty for “Price on request”."
            error={show(errors.price)}
          />
          <TextField
            label="Per"
            value={priceUnit}
            onChangeText={setPriceUnit}
            placeholder="e.g. per room, per visit, per kg biryani"
          />
        </Card>

        {saveError ? (
          <AppText variant="caption" tone="danger" style={styles.mt12}>
            {saveError}
          </AppText>
        ) : null}
        {attempted && !valid ? (
          <AppText variant="caption" tone="danger" style={styles.mt12}>
            Please fix the fields marked above.
          </AppText>
        ) : null}

        <Card variant="muted" style={styles.mt24}>
          <AppText variant="caption" tone="muted">
            Photos of your work are coming in a later update. By offering your skills you confirm
            the details are true and that you work for yourself, not for Chalega.
          </AppText>
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1, backgroundColor: colors.background },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  options: { gap: space.sm },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt24: { marginTop: space.xxl },
  footer: { paddingHorizontal: space.gutter, paddingVertical: space.md },
});
