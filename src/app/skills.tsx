import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { FeatureUnavailable } from '@/components/FeatureUnavailable';
import { FEATURES } from '@/lib/features';
import { useLanguage, useT } from '@/lib/i18n';
import {
  SkillCategory,
  SkillProviderPublic,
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
  const t = useT();
  if (!FEATURES.wardSkills) return <FeatureUnavailable title={t.skills.title} />;
  return <SkillsBrowse />;
}

function SkillsBrowse() {
  const router = useRouter();
  const w = useT().skills;
  const lang = useLanguage();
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
    () =>
      Object.fromEntries(
        categories.map((c) => [
          c.id,
          lang === 'bn' ? c.name_bn || c.name_en : (w.categoryNames[c.name_en] ?? c.name_en),
        ]),
      ),
    [categories, lang, w],
  );

  const pickCategory = (id: string | null) => {
    setSelected(id);
    loadProviders(id, wardId).catch(() => setState('error'));
  };

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/more" />;

  if (state === 'loading') {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (state === 'error') {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState
            title={w.errorTitle}
            message={w.errorBody}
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
          {wardId ? w.wardFirst(wardId) : w.acrossKolkata}
        </AppText>
        <AppText variant="title" tone="onDark" style={styles.mt8}>
          {w.heroTitle}
        </AppText>
        <AppText tone="onDarkMuted" style={styles.mt8}>
          {w.heroBody}
        </AppText>
      </Card>

      <Card padded={false} style={styles.mt12}>
        <ListRow
          icon="briefcase"
          tone="points"
          title={mine ? w.yourProfile : w.offer}
          subtitle={
            mine
              ? mine.status === 'approved'
                ? w.live
                : mine.status === 'pending'
                  ? w.pending
                  : mine.status === 'rejected'
                    ? w.rejected
                    : w.suspended
              : w.earn
          }
          onPress={() => router.push('/skill-register')}
        />
        <ListRow
          divider
          icon="calendar"
          tone="primary"
          title={w.bookings}
          subtitle={w.bookingsSub}
          onPress={() => router.push('/skill-requests')}
        />
      </Card>

      <SectionHeader title={w.categories} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <CategoryChip label={w.all} icon="apps" active={selected === null} onPress={() => pickCategory(null)} />
        {categories.map((c) => (
          <CategoryChip
            key={c.id}
            label={categoryName[c.id]}
            icon={c.icon as IconName}
            active={selected === c.id}
            onPress={() => pickCategory(c.id)}
          />
        ))}
      </ScrollView>

      <SectionHeader title={selected ? categoryName[selected] ?? w.providers : w.allProviders} />
      {listLoading ? (
        <Card>
          <LoadingState label={w.loadingProviders} />
        </Card>
      ) : providers.length === 0 ? (
        <Card>
          <EmptyState
            icon="people-outline"
            title={w.emptyTitle}
            message={w.emptyBody}
            actionLabel={w.offer}
            onAction={() => router.push('/skill-register')}
          />
        </Card>
      ) : (
        <View style={styles.list}>
          {providers.map((p) => (
            <Card
              key={p.id}
              onPress={() => router.push({ pathname: '/skill-provider', params: { id: p.id } })}
              accessibilityLabel={w.openLabel(p.display_name, categoryName[p.category_id] ?? '')}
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
                    {categoryName[p.category_id] ?? w.skill}
                    {p.area ? ` · ${p.area}` : ''}
                    {p.ward_id ? w.ward(p.ward_id) : ''}
                  </AppText>
                </View>
                {p.same_ward ? <StatusPill label={w.yourWard} tone="success" /> : null}
              </View>
              <View style={[styles.rowBetween, styles.mt12]}>
                <AppText variant="bodyStrong">
                  {p.price_from == null ? w.priceOnRequest : w.priceFrom(p.price_from.toLocaleString('en-IN'), p.price_unit)}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {p.rating_count > 0 ? `★ ${p.rating_avg.toFixed(1)} (${p.rating_count})` : w.newProvider}
                  {p.jobs_done > 0 ? w.jobs(p.jobs_done) : ''}
                </AppText>
              </View>
            </Card>
          ))}
        </View>
      )}

      <Card variant="muted" style={styles.mt24}>
        <AppText variant="caption" tone="muted">
          {w.note}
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
