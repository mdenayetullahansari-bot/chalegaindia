import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import {
  SkillCategory,
  SkillProviderPublic,
  createSkillRequest,
  errorMessage,
  formatPrice,
  getSkillCategories,
  getSkillProvider,
  reportSkillProvider,
} from '@/services/skillsService';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconBadge,
  LoadingState,
  RadioOption,
  Screen,
  ScreenHeader,
  SectionHeader,
  Stat,
  TextField,
  colors,
  space,
} from '@/ui';
import type { IconName } from '@/ui';

type Day = 'today' | 'tomorrow' | 'weekend' | 'flexible';
type Slot = 'morning' | 'afternoon' | 'evening';

const SLOT_HOUR: Record<Slot, number> = { morning: 9, afternoon: 14, evening: 18 };

/** Turn the simple day/time choice into a preferred time (null when flexible). */
const preferredTime = (day: Day, slot: Slot): string | null => {
  if (day === 'flexible') return null;
  const d = new Date();
  if (day === 'tomorrow') d.setDate(d.getDate() + 1);
  if (day === 'weekend') {
    const toSaturday = (6 - d.getDay() + 7) % 7;
    d.setDate(d.getDate() + (toSaturday === 0 && d.getHours() >= SLOT_HOUR[slot] ? 7 : toSaturday));
  }
  d.setHours(SLOT_HOUR[slot], 0, 0, 0);
  // "Today" in a slot that has already passed means the next day.
  if (d.getTime() < Date.now()) d.setDate(d.getDate() + 1);
  return d.toISOString();
};

export default function SkillProviderScreen() {
  if (!FEATURES.wardSkills) return <FeatureUnavailable title="Ward Skills" />;
  return <SkillProviderDetail />;
}

function SkillProviderDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [provider, setProvider] = useState<SkillProviderPublic | null>(null);
  const [category, setCategory] = useState<SkillCategory | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');

  const [mode, setMode] = useState<'view' | 'book' | 'report' | 'sent' | 'reported'>('view');
  const [description, setDescription] = useState('');
  const [area, setArea] = useState('');
  const [phone, setPhone] = useState('');
  const [day, setDay] = useState<Day>('flexible');
  const [slot, setSlot] = useState<Slot>('morning');
  const [reason, setReason] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) {
      setState('missing');
      return;
    }
    try {
      const [p, cats] = await Promise.all([getSkillProvider(String(id)), getSkillCategories()]);
      if (!p) {
        setState('missing');
        return;
      }
      setProvider(p);
      setCategory(cats.find((c) => c.id === p.category_id) ?? null);
      setState('ready');
    } catch (error) {
      console.log('Ward Skills: provider load failed', error);
      setState('error');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const phoneOk = /^[0-9+ ]{10,15}$/.test(phone.trim());
  const descriptionOk = description.trim().length >= 5;
  const areaOk = area.trim().length >= 2;

  const sendRequest = async () => {
    setAttempted(true);
    setFormError(null);
    if (!provider || !descriptionOk || !areaOk || !phoneOk) return;
    setBusy(true);
    try {
      await createSkillRequest({
        providerId: provider.id,
        description: description.trim(),
        preferredAt: preferredTime(day, slot),
        area: area.trim(),
        phone: phone.trim(),
      });
      setMode('sent');
    } catch (error) {
      setFormError(errorMessage(error, 'We couldn’t send your request. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const sendReport = async () => {
    setAttempted(true);
    setFormError(null);
    if (!provider || reason.trim().length < 5) return;
    setBusy(true);
    try {
      await reportSkillProvider(provider.id, null, reason.trim());
      setMode('reported');
    } catch (error) {
      setFormError(errorMessage(error, 'We couldn’t send your report. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <ScreenHeader
      title={provider?.display_name ?? 'Provider'}
      subtitle={category?.name_en}
      fallbackHref="/skills"
    />
  );

  if (state === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading profile…" />
      </Screen>
    );
  }

  if (state !== 'ready' || !provider) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          {state === 'error' ? (
            <ErrorState title="We couldn’t load this profile" onRetry={() => { setState('loading'); load(); }} />
          ) : (
            <EmptyState
              icon="person-outline"
              title="Provider not available"
              message="This profile isn’t listed right now."
              actionLabel="Back to Ward Skills"
              onAction={() => router.replace('/skills')}
            />
          )}
        </Card>
      </Screen>
    );
  }

  if (mode === 'sent' || mode === 'reported') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState
            icon="checkmark-circle"
            title={mode === 'sent' ? 'Request sent' : 'Report sent'}
            message={
              mode === 'sent'
                ? `${provider.display_name} will accept, decline or send a quote. Their phone number appears in My bookings once they accept.`
                : 'Thank you. The Chalega team will review it.'
            }
            actionLabel={mode === 'sent' ? 'Open My bookings' : 'Back to Ward Skills'}
            onAction={() => router.replace(mode === 'sent' ? '/skill-requests' : '/skills')}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        edges={['top', 'bottom']}
        header={header}
        footer={
          provider.is_mine ? null : (
            <View style={styles.footer}>
              {mode === 'view' ? (
                <Button label="Request booking" icon="calendar" fullWidth onPress={() => { setAttempted(false); setMode('book'); }} />
              ) : (
                <View style={styles.footerRow}>
                  <Button label="Cancel" variant="secondary" onPress={() => { setMode('view'); setFormError(null); }} style={styles.flex} />
                  <Button
                    label={mode === 'book' ? 'Send request' : 'Send report'}
                    variant={mode === 'report' ? 'danger' : 'primary'}
                    loading={busy}
                    onPress={mode === 'book' ? sendRequest : sendReport}
                    style={styles.flex}
                  />
                </View>
              )}
            </View>
          )
        }
      >
        <Card>
          <View style={styles.row}>
            <IconBadge name={(category?.icon as IconName) ?? 'person'} tone="primary" size="lg" />
            <View style={styles.flex}>
              <AppText variant="heading">{provider.display_name}</AppText>
              <AppText variant="caption" tone="muted">
                {category ? `${category.name_en} · ${category.name_bn}` : 'Skill'}
              </AppText>
              <AppText variant="caption" tone="muted">
                {[provider.area, provider.ward_id ? `Ward ${provider.ward_id}` : null].filter(Boolean).join(' · ') ||
                  'Kolkata'}
              </AppText>
            </View>
          </View>
          {provider.bio ? <AppText style={styles.mt12}>{provider.bio}</AppText> : null}
        </Card>

        <View style={[styles.statRow, styles.mt12]}>
          <Stat label="Price" value={formatPrice(provider).replace('From ', 'From\n')} icon="pricetag" tone="points" />
          <Stat
            label="Rating"
            value={provider.rating_count > 0 ? `★ ${provider.rating_avg.toFixed(1)}` : 'New'}
            hint={provider.rating_count > 0 ? `${provider.rating_count} reviews` : undefined}
            icon="star"
            tone="streak"
          />
          <Stat label="Jobs done" value={String(provider.jobs_done)} icon="checkmark-done" tone="success" />
        </View>

        {provider.availability ? (
          <Card style={styles.mt12}>
            <AppText variant="overline" tone="muted">
              Usually available
            </AppText>
            <AppText style={styles.mt4}>{provider.availability}</AppText>
          </Card>
        ) : null}

        {provider.is_mine ? (
          <Card variant="muted" style={styles.mt12}>
            <AppText variant="caption" tone="muted">
              This is your own profile, as neighbours see it.
            </AppText>
          </Card>
        ) : null}

        {mode === 'book' ? (
          <>
            <SectionHeader title="Request a booking" />
            <Card>
              <TextField
                label="What do you need? *"
                value={description}
                onChangeText={setDescription}
                multiline
                textAlignVertical="top"
                placeholder="e.g. Paint 2 rooms, about 400 sq ft each"
                error={attempted && !descriptionOk ? 'Please describe the job (at least 5 characters)' : null}
              />
              <TextField
                label="Your area or landmark *"
                value={area}
                onChangeText={setArea}
                icon="location-outline"
                hint="Your full address is never shown before the provider accepts."
                error={attempted && !areaOk ? 'Please enter your area' : null}
              />
              <TextField
                label="Your phone number *"
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                icon="call-outline"
                hint="Shared with the provider only after they accept."
                error={attempted && !phoneOk ? 'Please enter a valid phone number' : null}
              />
            </Card>

            <SectionHeader title="When?" />
            <View style={styles.options}>
              {(
                [
                  ['flexible', 'Flexible', 'Agree a time with the provider'],
                  ['today', 'Today', undefined],
                  ['tomorrow', 'Tomorrow', undefined],
                  ['weekend', 'This weekend', 'Saturday'],
                ] as [Day, string, string | undefined][]
              ).map(([value, title, description]) => (
                <RadioOption key={value} title={title} description={description} selected={day === value} onPress={() => setDay(value)} />
              ))}
            </View>
            {day !== 'flexible' ? (
              <View style={[styles.options, styles.mt12]}>
                {(
                  [
                    ['morning', 'Morning', 'Around 9 am'],
                    ['afternoon', 'Afternoon', 'Around 2 pm'],
                    ['evening', 'Evening', 'Around 6 pm'],
                  ] as [Slot, string, string][]
                ).map(([value, title, description]) => (
                  <RadioOption key={value} title={title} description={description} selected={slot === value} onPress={() => setSlot(value)} />
                ))}
              </View>
            ) : null}
          </>
        ) : null}

        {mode === 'report' ? (
          <>
            <SectionHeader title="Report a problem" />
            <Card>
              <TextField
                label="What happened? *"
                value={reason}
                onChangeText={setReason}
                multiline
                textAlignVertical="top"
                error={attempted && reason.trim().length < 5 ? 'Please describe the problem' : null}
              />
              <AppText variant="caption" tone="muted">
                In an emergency, call 112. Reports go to the Chalega team.
              </AppText>
            </Card>
          </>
        ) : null}

        {formError ? (
          <AppText variant="caption" tone="danger" style={styles.mt12}>
            {formError}
          </AppText>
        ) : null}

        {mode === 'view' && !provider.is_mine ? (
          <Button
            label="Report a problem"
            icon="flag-outline"
            variant="ghost"
            onPress={() => { setAttempted(false); setMode('report'); }}
            style={styles.mt24}
          />
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  statRow: { flexDirection: 'row', gap: space.sm },
  options: { gap: space.sm },
  mt4: { marginTop: space.xs },
  mt12: { marginTop: space.md },
  mt24: { marginTop: space.xxl },
  footer: { paddingHorizontal: space.gutter, paddingVertical: space.md },
  footerRow: { flexDirection: 'row', gap: space.md },
});
