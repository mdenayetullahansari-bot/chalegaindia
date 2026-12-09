import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useT } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  LoadingState,
  RadioOption,
  Screen,
  ScreenHeader,
  TextField,
  colors,
  palette,
  radius,
  space,
  tones,
} from '@/ui';

const WALKING_DATA_KEY = 'chalega_walking_data';
const GOAL_PRESETS = ['4000', '6000', '8000', '10000'];

type Gender = 'women' | 'men';

export default function ProfileSettingsScreen() {
  const w = useT().profileSettings;
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState<Gender | ''>('');
  const [area, setArea] = useState('');
  const [dailyGoal, setDailyGoal] = useState('4000');
  const [loadError, setLoadError] = useState(false);
  const [formMessage, setFormMessage] = useState<{ text: string; error: boolean } | null>(null);

  // Shows feedback on screen (web has no native alerts) and as an Alert on mobile.
  const notify = (title: string, text: string, isError = true) => {
    setFormMessage({ text, error: isError });
    if (Platform.OS !== 'web') Alert.alert(title, text);
  };

  useEffect(() => {
    loadProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once, on mount
  }, []);

  const loadProfile = async () => {
    try {
      setLoading(true);
      setLoadError(false);

      const {
        data: { session },
      } = await supabase.auth.getSession();

      const user = session?.user;

      if (!user) {
        Alert.alert(
          w.signInTitle,
          w.signInBody,
          [{ text: w.ok, onPress: () => router.replace('/auth') }]
        );
        return;
      }

      const { data, error } = await supabase
        .from('profiles')
        .select(
          'full_name, username, age, gender, area, daily_step_goal'
        )
        .eq('id', user.id)
        .maybeSingle();

      if (error) {
        console.warn('[PROFILE SETTINGS] Load error:', error.message);
        setLoadError(true);
        return;
      }

      setFullName(
        data?.full_name?.trim() ||
          user.user_metadata?.full_name ||
          ''
      );
      setUsername(data?.username?.trim() || '');
      setAge(data?.age != null ? String(data.age) : '');

      const savedGender = String(data?.gender || '').toLowerCase();
      setGender(
        savedGender === 'women' || savedGender === 'men'
          ? savedGender
          : ''
      );

      setArea(data?.area?.trim() || '');
      setDailyGoal(String(data?.daily_step_goal || 4000));
    } catch (error) {
      console.warn('[PROFILE SETTINGS] Unexpected load error:', error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (saving) return;
    setFormMessage(null);

    const cleanedName = fullName.trim();
    const cleanedUsername = username
      .trim()
      .replace(/^@/, '')
      .toLowerCase();
    const cleanedAge = age.trim();
    const ageNumber = Number(cleanedAge);
    const cleanedArea = area.trim();
    const goalNumber = Number(
      dailyGoal.replace(/,/g, '').trim()
    );

    if (!cleanedName) {
      notify(w.nameRequired, w.nameRequiredBody);
      return;
    }

    if (cleanedName.length < 2) {
      notify(w.nameShort, w.nameShortBody);
      return;
    }

    if (!cleanedUsername) {
      notify(w.usernameRequired, w.usernameRequiredBody);
      return;
    }

    if (!/^[a-z0-9._]{3,30}$/.test(cleanedUsername)) {
      notify(w.usernameInvalid, w.usernameInvalidBody);
      return;
    }

    if (!Number.isFinite(ageNumber) || !Number.isInteger(ageNumber)) {
      notify(w.ageRequired, w.ageRequiredBody);
      return;
    }

    if (ageNumber < 18 || ageNumber > 100) {
      notify(w.ageInvalid, w.ageInvalidBody);
      return;
    }

    if (!gender) {
      notify(w.genderRequired, w.genderRequiredBody);
      return;
    }

    if (
      !Number.isFinite(goalNumber) ||
      !Number.isInteger(goalNumber)
    ) {
      notify(w.goalInvalid, w.goalWholeBody);
      return;
    }

    if (goalNumber < 1000 || goalNumber > 50000) {
      notify(w.goalInvalid, w.goalRangeBody);
      return;
    }

    try {
      setSaving(true);

      const {
        data: { session },
      } = await supabase.auth.getSession();

      const user = session?.user;

      if (!user) {
        notify(w.signInTitle, w.sessionExpired);
        return;
      }

      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: cleanedName,
          username: cleanedUsername,
          age: ageNumber,
          gender,
          area: cleanedArea || null,
          daily_step_goal: goalNumber,
        })
        .eq('id', user.id);

      if (error) {
        console.warn('[PROFILE SETTINGS] Save error:', error);

        const message =
          error.code === '23505'
            ? w.usernameTaken
            : error.message ||
              w.couldNotSave;

        notify(w.couldNotSaveTitle, message);
        return;
      }

      /*
       * Keep the local walking cache aligned with the saved profile goal.
       *
       * Profile Settings is the source for the user's chosen daily goal,
       * while walking data is the local cache consumed by the walking,
       * Home, and Competition screens. Preserve steps, streak, week history,
       * and date; only update the goal.
       */
      try {
        const savedWalkingData =
          await AsyncStorage.getItem(WALKING_DATA_KEY);

        if (savedWalkingData) {
          const walkingData = JSON.parse(savedWalkingData);

          await AsyncStorage.setItem(
            WALKING_DATA_KEY,
            JSON.stringify({
              ...walkingData,
              goal: goalNumber,
            })
          );
        }
      } catch (syncError) {
        console.warn(
          '[PROFILE SETTINGS] Could not sync local walking goal:',
          syncError
        );
      }

      setFormMessage({ text: w.updatedBanner, error: false });
      if (Platform.OS === 'web') {
        setTimeout(() => router.back(), 900);
      } else {
        Alert.alert(
          w.updatedTitle,
          w.updatedBody,
          [{ text: w.done, onPress: () => router.back() }]
        );
      }
    } catch (error) {
      console.warn(
        '[PROFILE SETTINGS] Unexpected save error:',
        error
      );
      notify(w.wrongTitle, w.wrongBody);
    } finally {
      setSaving(false);
    }
  };

  const openWardFinder = () => {
    router.push('/kmc-ward');
  };

  /* ---------------------------------------------------------------- */
  /* UI — presentation only. Validation and save logic above.         */
  /* ---------------------------------------------------------------- */

  const header = <ScreenHeader title={w.title} fallbackHref="/profile" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState
            title={w.loadError}
            message={w.loadErrorBody}
            onRetry={loadProfile}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        edges={['top', 'bottom']}
        header={header}
        footer={
          <View style={styles.footerBar}>
            <Button
              label={saving ? w.saving : w.save}
              icon="checkmark"
              loading={saving}
              disabled={saving}
              fullWidth
              onPress={handleSave}
            />
          </View>
        }
      >
        {formMessage ? (
          <View
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[
              styles.banner,
              { backgroundColor: formMessage.error ? tones.danger.bg : tones.success.bg },
            ]}
          >
            <Ionicons
              name={formMessage.error ? 'alert-circle' : 'checkmark-circle'}
              size={20}
              color={formMessage.error ? tones.danger.fg : tones.success.fg}
            />
            <AppText variant="caption" tone={formMessage.error ? 'danger' : 'success'} style={styles.flex}>
              {formMessage.text}
            </AppText>
          </View>
        ) : null}

        {/* About you */}
        <AppText variant="heading" accessibilityRole="header" style={styles.sectionFirst}>
          {w.aboutYou}
        </AppText>
        <Card>
          <TextField
            label={w.fullName}
            value={fullName}
            onChangeText={setFullName}
            placeholder={w.fullNamePh}
            autoCapitalize="words"
            autoCorrect={false}
            autoComplete="name"
          />
          <TextField
            label={w.username}
            value={username}
            onChangeText={setUsername}
            placeholder="choose_a_name"
            prefix="@"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={30}
            hint={w.usernameHint}
          />
          <TextField
            label={w.area}
            value={area}
            onChangeText={setArea}
            placeholder={w.areaPh}
            autoCapitalize="words"
            autoCorrect={false}
          />
        </Card>

        {/* Competition */}
        <AppText variant="heading" accessibilityRole="header" style={styles.section}>
          {w.category}
        </AppText>
        <AppText variant="caption" tone="muted" style={styles.sectionHint}>
          {w.categoryHint}
        </AppText>
        <Card>
          <TextField
            label={w.age}
            value={age}
            onChangeText={setAge}
            placeholder={w.agePh}
            keyboardType="number-pad"
            maxLength={3}
            hint={w.ageHint}
          />
          <View style={styles.options} accessibilityRole="radiogroup">
            <RadioOption
              title={w.women}
              description={w.womenSub}
              icon="woman"
              selected={gender === 'women'}
              onPress={() => setGender('women')}
            />
            <RadioOption
              title={w.men}
              description={w.menSub}
              icon="man"
              selected={gender === 'men'}
              onPress={() => setGender('men')}
            />
          </View>
        </Card>

        {/* Goal */}
        <AppText variant="heading" accessibilityRole="header" style={styles.section}>
          {w.goal}
        </AppText>
        <Card>
          <View style={styles.presets} accessibilityRole="radiogroup">
            {GOAL_PRESETS.map((value) => {
              const selected = dailyGoal === value;
              return (
                <Pressable
                  key={value}
                  onPress={() => setDailyGoal(value)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  aria-checked={selected}
                  style={({ pressed }) => [
                    styles.preset,
                    selected && styles.presetSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <AppText
                    variant="caption"
                    style={[styles.bold, { color: selected ? colors.primary : colors.text }]}
                  >
                    {Number(value).toLocaleString('en-IN')}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <TextField
            label={w.ownGoal}
            value={dailyGoal}
            onChangeText={setDailyGoal}
            placeholder="4000"
            keyboardType="number-pad"
            maxLength={5}
            hint={w.goalHint}
          />
        </Card>

        {/* Ward */}
        <Card variant="hero" onPress={openWardFinder} accessibilityLabel={w.wardA11y} style={styles.ward}>
          <View style={styles.row}>
            <View style={styles.wardIcon}>
              <Ionicons name="location" size={22} color={palette.midnight} />
            </View>
            <View style={styles.flex}>
              <AppText variant="subheading" tone="onDark">
                {w.wardTitle}
              </AppText>
              <AppText variant="caption" tone="onDarkMuted">
                {w.wardBody}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={palette.onDark2} />
          </View>
        </Card>

        <AppText variant="caption" tone="subtle" align="center" style={styles.note}>
          {w.note}
        </AppText>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  pressed: { opacity: 0.75 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    marginBottom: space.lg,
  },
  sectionFirst: { marginBottom: space.md },
  section: { marginTop: space.xxl, marginBottom: space.md },
  sectionHint: { marginTop: -space.sm, marginBottom: space.md },
  options: { gap: space.sm },
  presets: { flexDirection: 'row', gap: space.sm, marginBottom: space.lg },
  preset: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  presetSelected: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primarySoft },
  ward: { marginTop: space.xxl },
  wardIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: palette.limeBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: { marginTop: space.xl },
  footerBar: {
    paddingHorizontal: space.gutter,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
