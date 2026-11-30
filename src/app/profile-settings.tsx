import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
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
          'Sign in required',
          'Please sign in to edit your Chalega profile.',
          [{ text: 'OK', onPress: () => router.replace('/auth') }]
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
      notify('Name required', 'Please enter your full name.');
      return;
    }

    if (cleanedName.length < 2) {
      notify(
        'Name too short',
        'Please enter at least 2 characters for your name.'
      );
      return;
    }

    if (!cleanedUsername) {
      notify(
        'Username required',
        'Please choose a username.'
      );
      return;
    }

    if (!/^[a-z0-9._]{3,30}$/.test(cleanedUsername)) {
      notify(
        'Invalid username',
        'Use 3-30 characters: lowercase letters, numbers, dots or underscores.'
      );
      return;
    }

    if (!Number.isFinite(ageNumber) || !Number.isInteger(ageNumber)) {
      notify(
        'Age required',
        'Please enter your age as a whole number.'
      );
      return;
    }

    if (ageNumber < 18 || ageNumber > 100) {
      notify(
        'Invalid age',
        'Your age must be between 18 and 100.'
      );
      return;
    }

    if (!gender) {
      notify(
        'Gender required',
        'Please select Women or Men so we can place you in the correct competition category.'
      );
      return;
    }

    if (
      !Number.isFinite(goalNumber) ||
      !Number.isInteger(goalNumber)
    ) {
      notify(
        'Invalid step goal',
        'Please enter a whole number for your daily step goal.'
      );
      return;
    }

    if (goalNumber < 1000 || goalNumber > 50000) {
      notify(
        'Invalid step goal',
        'Your daily step goal must be between 1,000 and 50,000 steps.'
      );
      return;
    }

    try {
      setSaving(true);

      const {
        data: { session },
      } = await supabase.auth.getSession();

      const user = session?.user;

      if (!user) {
        notify(
          'Sign in required',
          'Your session has expired. Please sign in again.'
        );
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
            ? 'That username is already being used. Please choose another one.'
            : error.message ||
              'We could not save your profile.';

        notify('Could not save profile', message);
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

      setFormMessage({ text: 'Your profile has been updated.', error: false });
      if (Platform.OS === 'web') {
        setTimeout(() => router.back(), 900);
      } else {
        Alert.alert(
          'Profile Updated',
          'Your Chalega profile has been updated successfully.',
          [{ text: 'Done', onPress: () => router.back() }]
        );
      }
    } catch (error) {
      console.warn(
        '[PROFILE SETTINGS] Unexpected save error:',
        error
      );
      notify(
        'Something went wrong',
        'We could not save your profile. Please try again.'
      );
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

  const header = <ScreenHeader title="Profile settings" fallbackHref="/profile" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading your profile…" />
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState
            title="We couldn’t load your profile"
            message="Check your connection and try again."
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
              label={saving ? 'Saving…' : 'Save profile'}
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
          About you
        </AppText>
        <Card>
          <TextField
            label="Full name"
            value={fullName}
            onChangeText={setFullName}
            placeholder="Your full name"
            autoCapitalize="words"
            autoCorrect={false}
            autoComplete="name"
          />
          <TextField
            label="Username"
            value={username}
            onChangeText={setUsername}
            placeholder="choose_a_name"
            prefix="@"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={30}
            hint="3–30 characters: lowercase letters, numbers, dots or underscores."
          />
          <TextField
            label="Area / locality (optional)"
            value={area}
            onChangeText={setArea}
            placeholder="e.g. Park Street"
            autoCapitalize="words"
            autoCorrect={false}
          />
        </Card>

        {/* Competition */}
        <AppText variant="heading" accessibilityRole="header" style={styles.section}>
          Competition category
        </AppText>
        <AppText variant="caption" tone="muted" style={styles.sectionHint}>
          Your age and category place you in the right walking competition, for example Women 30–44
          or Men 45–59.
        </AppText>
        <Card>
          <TextField
            label="Age"
            value={age}
            onChangeText={setAge}
            placeholder="e.g. 35"
            keyboardType="number-pad"
            maxLength={3}
            hint="You must be between 18 and 100."
          />
          <View style={styles.options} accessibilityRole="radiogroup">
            <RadioOption
              title="Women"
              description="Women’s competition"
              icon="woman"
              selected={gender === 'women'}
              onPress={() => setGender('women')}
            />
            <RadioOption
              title="Men"
              description="Men’s competition"
              icon="man"
              selected={gender === 'men'}
              onPress={() => setGender('men')}
            />
          </View>
        </Card>

        {/* Goal */}
        <AppText variant="heading" accessibilityRole="header" style={styles.section}>
          Daily step goal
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
            label="Or enter your own"
            value={dailyGoal}
            onChangeText={setDailyGoal}
            placeholder="4000"
            keyboardType="number-pad"
            maxLength={5}
            hint="Between 1,000 and 50,000 steps per day."
          />
        </Card>

        {/* Ward */}
        <Card variant="hero" onPress={openWardFinder} accessibilityLabel="Find and verify your KMC ward" style={styles.ward}>
          <View style={styles.row}>
            <View style={styles.wardIcon}>
              <Ionicons name="location" size={22} color={palette.midnight} />
            </View>
            <View style={styles.flex}>
              <AppText variant="subheading" tone="onDark">
                Find and verify your ward
              </AppText>
              <AppText variant="caption" tone="onDarkMuted">
                Uses your current location to find your KMC ward. Your exact location isn’t stored.
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={palette.onDark2} />
          </View>
        </Card>

        <AppText variant="caption" tone="subtle" align="center" style={styles.note}>
          Your points, walking history and activity don’t change when you edit your profile.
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
