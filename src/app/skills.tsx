import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import {
  SkillCategory,
  SkillProviderPublic,
  formatPrice,
  getMySkillProvider,
  getMyWardId,
  getSkillCategories,
  listSkillProviders,
  MySkillProvider,
} from '@/services/skillsService';
import {
  AppText,
  Card,
  EmptyState,
  ErrorState,
  IconBadge,
  ListRow,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  StatusPill,
  colors,
  radius,
  space,
  tones,
} from '@/ui';
import type { IconName } from '@/ui';

export default function SkillsScreen() {
  if (!FEATURES.wardSkills) return <FeatureUnavailable title="Ward Skills" />;
  return <SkillsBrowse />;
}

function SkillsBrowse() {
  const router = useRouter();
  const [categories, setCategories] = useState<SkillCategory[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [providers, setProviders] = useState<SkillProviderPublic[]>([]);
  const [wardId, setWardId] = useState<number | null>(null);
  const [mine, setMine] = useState<MySkillProvider | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [listLoading, setListLoading] = useState(false);

  const loadProviders = useCallback(async (categoryId: string | null, ward: number | null) => {
    setListLoading(true);
    try {
      setProviders(await listSkillProviders(categoryId, ward));
    } finally {
      setListLoading(false);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const [cats, ward, myProfile] = await Promise.all([
        getSkillCategories(),
        getMyWardId(),
        getMySkillProvider().catch(() => null),
      ]);
      setCategories(cats);
      setWardId(ward);
      setMine(myProfile);
      await loadProviders(selected, ward);
      setState('ready');
    } catch (error) {
      console.log('Ward Skills: could not load', error);
      setState('error');
    }
  }, [loadProviders, selected]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const categoryName = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c.name_en])),
    [categories],
  );

  const pickCategory = (id: string | null) => {
    setSelected(id);
    loadProviders(id, wardId).catch(() => setState('error'));
  };

  const header = <ScreenHeader title="Ward Skills" subtitle="Skilled neighbours you can book" fallbackHref="/more" />;

  if (state === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Finding skilled neighbours…" />
      </Screen>
    );
  }

  if (state === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState
            title="We couldn’t load Ward Skills"
            message="Check your connection and try again."
            onRetry={() => {
              setState('loading');
              load();
            }}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header}>
      <Card variant="hero">
        <AppText variant="overline" tone="onDarkMuted">
          {wardId ? `Ward ${wardId} first` : 'Across Kolkata'}
        </AppText>
        <AppText variant="title" tone="onDark" style={styles.mt8}>
          Book a neighbour’s skill
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt8}>
          Cooks, painters, decorators, cobblers, AC repair and more. Every provider is checked by
          Chalega before they appear here. You pay them directly after the job.
        </AppText>
      </Card>

      <Card padded={false} style={styles.mt12}>
        <ListRow
          icon="briefcase"
          tone="points"
          title={mine ? 'Your skill profile' : 'Offer your skills'}
          subtitle={
            mine
              ? mine.status === 'approved'
                ? 'Live in Ward Skills'
                : mine.status === 'pending'
                  ? 'Waiting for Chalega review'
                  : mine.status === 'rejected'
                    ? 'Needs changes before it can go live'
                    : 'Suspended'
              : 'Earn by helping neighbours'
          }
          onPress={() => router.push('/skill-register')}
        />
        <ListRow
          divider
          icon="calendar"
          tone="primary"
          title="My bookings"
          subtitle="Requests you sent and received"
          onPress={() => router.push('/skill-requests')}
        />
      </Card>

      <SectionHeader title="Categories" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <CategoryChip label="All" icon="apps" active={selected === null} onPress={() => pickCategory(null)} />
        {categories.map((c) => (
          <CategoryChip
            key={c.id}
            label={c.name_en}
            icon={c.icon as IconName}
            active={selected === c.id}
            onPress={() => pickCategory(c.id)}
          />
        ))}
      </ScrollView>

      <SectionHeader title={selected ? categoryName[selected] ?? 'Providers' : 'All providers'} />
      {listLoading ? (
        <Card>
          <LoadingState label="Loading providers…" />
        </Card>
      ) : providers.length === 0 ? (
        <Card>
          <EmptyState
            icon="people-outline"
            title="No providers here yet"
            message="We’re inviting skilled people from each ward. Know someone? Ask them to offer their skills."
            actionLabel="Offer your skills"
            onAction={() => router.push('/skill-register')}
          />
        </Card>
      ) : (
        <View style={styles.list}>
          {providers.map((p) => (
            <Card
              key={p.id}
              onPress={() => router.push({ pathname: '/skill-provider', params: { id: p.id } })}
              accessibilityLabel={`${p.display_name}, ${categoryName[p.category_id] ?? ''}. Open profile`}
            >
              <View style={styles.row}>
                <IconBadge
                  name={(categories.find((c) => c.id === p.category_id)?.icon as IconName) ?? 'person'}
                  tone="primary"
                />
                <View style={styles.flex}>
                  <AppText variant="subheading" numberOfLines={1}>
                    {p.display_name}
                  </AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>
                    {categoryName[p.category_id] ?? 'Skill'}
                    {p.area ? ` · ${p.area}` : ''}
                    {p.ward_id ? ` · Ward ${p.ward_id}` : ''}
                  </AppText>
                </View>
                {p.same_ward ? <StatusPill label="Your ward" tone="success" /> : null}
              </View>
              <View style={[styles.rowBetween, styles.mt12]}>
                <AppText variant="bodyStrong">{formatPrice(p)}</AppText>
                <AppText variant="caption" tone="muted">
                  {p.rating_count > 0 ? `★ ${p.rating_avg.toFixed(1)} (${p.rating_count})` : 'New'}
                  {p.jobs_done > 0 ? ` · ${p.jobs_done} jobs` : ''}
                </AppText>
              </View>
            </Card>
          ))}
        </View>
      )}

      <Card variant="muted" style={styles.mt24}>
        <AppText variant="caption" tone="muted">
          Chalega connects you with neighbours; it does not employ them. Contact details are shared
          only after a provider accepts your request. If anything goes wrong, use “Report a problem”
          on the provider’s page.
        </AppText>
      </Card>
    </Screen>
  );
}

function CategoryChip({
  label,
  icon,
  active,
  onPress,
}: {
  label: string;
  icon: IconName;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[styles.chip, active && styles.chipActive]}
    >
      <IconBadge name={icon} tone={active ? 'primary' : 'neutral'} size="sm" />
      <AppText variant="caption" style={[styles.chipLabel, active && styles.chipLabelActive]}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  mt8: { marginTop: space.sm },
  mt12: { marginTop: space.md },
  mt24: { marginTop: space.xxl },
  list: { gap: space.md },
  chips: { gap: space.sm, paddingRight: space.lg },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 44,
    paddingVertical: space.xs,
    paddingLeft: space.xs,
    paddingRight: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: { borderColor: colors.primary, backgroundColor: tones.primary.bg },
  chipLabel: { fontWeight: '600' },
  chipLabelActive: { color: colors.primary },
});
