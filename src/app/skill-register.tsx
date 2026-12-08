import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { getStrings, useLanguage, useT } from '@/lib/i18n';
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

/** Pill colour per status. Label and text come from t.skillRegister.status. */
const STATUS_TONE: Record<MySkillProvider['status'], 'warning' | 'success' | 'danger' | 'neutral'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  suspended: 'neutral',
};

export default function SkillRegisterScreen() {
  const t = useT();
  if (!FEATURES.wardSkills) return <FeatureUnavailable title={t.skillRegister.offerTitle} fallbackHref="/skills" />;
  return <SkillRegisterForm />;
}

function SkillRegisterForm() {
  const router = useRouter();
  const t = useT();
  const w = t.skillRegister;
  const lang = useLanguage();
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
    displayName: displayName.trim().length < 2 ? w.nameError : null,
    category: !categoryId ? w.categoryError : null,
    ward: wardId !== null && (!Number.isInteger(wardId) || wardId < 1 || wardId > 209) ? w.wardError : null,
    price: price !== null && (!Number.isInteger(price) || price < 0) ? w.priceError : null,
    phone: !/^[0-9+ ]{10,15}$/.test(phone.trim()) ? w.phoneError : null,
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
      setSaveError(errorMessage(error, getStrings().skillRegister.saveFailed));
    } finally {
      setSaving(false);
    }
  };

  const header = (
    <ScreenHeader
      title={existing ? w.profileTitle : w.offerTitle}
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
          <ErrorState title={w.loadError} onRetry={() => { setState('loading'); load(); }} />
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
            title={w.guestTitle}
            message={w.guestBody}
            actionLabel={w.createAccount}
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
            title={w.savedTitle}
            message={
              existing?.status === 'approved' && existing.category_id === categoryId ? w.savedLive : w.savedReview
            }
            actionLabel={w.backToSkills}
            onAction={() => router.replace('/skills')}
          />
        </Card>
      </Screen>
    );
  }

  const statusText: Record<MySkillProvider['status'], string> = {
    pending: w.status.pendingText,
    approved: w.status.approvedText,
    rejected: w.status.rejectedText,
    suspended: w.status.suspendedText,
  };
  const status = existing
    ? { label: w.status[existing.status], tone: STATUS_TONE[existing.status], text: statusText[existing.status] }
    : null;
  // Same rule as the Ward Skills list; the other name is shown underneath.
  const catTitle = (c: SkillCategory) =>
    lang === 'bn' ? c.name_bn || c.name_en : (t.skills.categoryNames[c.name_en] ?? c.name_en);

  return (
    <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        edges={['top', 'bottom']}
        header={header}
        footer={
          <View style={styles.footer}>
            <Button
              label={existing ? w.saveChanges : w.sendForReview}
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
              <AppText variant="subheading">{w.profileStatus}</AppText>
              <StatusPill label={status.label} tone={status.tone} />
            </View>
            <AppText variant="caption" tone="muted" style={styles.mt8}>
              {status.text}
            </AppText>
            {existing?.admin_note ? (
              <AppText variant="caption" style={styles.mt8}>
                {w.adminNote(existing.admin_note)}
              </AppText>
            ) : null}
          </Card>
        ) : (
          <Card variant="hero">
            <AppText variant="title" tone="onDark">
              {w.heroTitle}
            </AppText>
            <AppText tone="onDarkMuted" style={styles.mt8}>
              {w.heroBody}
            </AppText>
          </Card>
        )}

        <SectionHeader title={w.aboutYou} />
        <Card>
          <TextField
            label={w.nameLabel}
            value={displayName}
            onChangeText={setDisplayName}
            autoCapitalize="words"
            error={show(errors.displayName)}
          />
          <TextField
            label={w.phoneLabel}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            icon="call-outline"
            hint={w.phoneHint}
            error={show(errors.phone)}
          />
          <TextField
            label={w.bioLabel}
            value={bio}
            onChangeText={setBio}
            multiline
            textAlignVertical="top"
            placeholder={w.bioPlaceholder}
            maxLength={600}
          />
        </Card>

        <SectionHeader title={w.yourSkill} />
        <View style={styles.options}>
          {categories.map((c) => (
            <RadioOption
              key={c.id}
              title={catTitle(c)}
              description={catTitle(c) === c.name_en ? c.name_bn : c.name_en}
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

        <SectionHeader title={w.whereWhen} />
        <Card>
          <TextField
            label={w.wardLabel}
            value={wardText}
            onChangeText={setWardText}
            keyboardType="number-pad"
            hint={w.wardHint}
            error={show(errors.ward)}
          />
          <TextField
            label={w.areaLabel}
            value={area}
            onChangeText={setArea}
            icon="location-outline"
            placeholder={w.areaPlaceholder}
          />
          <TextField
            label={w.availabilityLabel}
            value={availability}
            onChangeText={setAvailability}
            placeholder={w.availabilityPlaceholder}
          />
        </Card>

        <SectionHeader title={w.priceGuide} />
        <Card>
          <TextField
            label={w.priceLabel}
            value={priceText}
            onChangeText={setPriceText}
            keyboardType="number-pad"
            prefix="₹"
            hint={w.priceHint}
            error={show(errors.price)}
          />
          <TextField
            label={w.unitLabel}
            value={priceUnit}
            onChangeText={setPriceUnit}
            placeholder={w.unitPlaceholder}
          />
        </Card>

        {saveError ? (
          <AppText variant="caption" tone="danger" style={styles.mt12}>
            {saveError}
          </AppText>
        ) : null}
        {attempted && !valid ? (
          <AppText variant="caption" tone="danger" style={styles.mt12}>
            {w.fixFields}
          </AppText>
        ) : null}

        <Card variant="muted" style={styles.mt24}>
          <AppText variant="caption" tone="muted">
            {w.disclaimer}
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
