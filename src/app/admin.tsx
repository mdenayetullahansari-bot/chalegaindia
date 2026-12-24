import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import { getAdminBusinessOverview, AdminBusinessOverview } from '@/services/adminBusinessService';
import { getAdminDeliveryPayouts, isChalegaAdmin } from '@/services/adminService';
import { AdminIntro, money } from '@/components/admin/AdminParts';
import { FEATURES } from '@/lib/features';
import { getStrings, useT } from '@/lib/i18n';
import type { Strings } from '@/lib/i18n';
import {
  Card,
  EmptyState,
  ErrorState,
  ListRow,
  LoadingState,
  Screen,
  ScreenHeader,
  SectionHeader,
  Stat,
  space,
} from '@/ui';
import type { IconName, Tone } from '@/ui';

type AdminText = Strings['admin'];

const buildSections = (w: AdminText): { title: string; items: { icon: IconName; tone: Tone; title: string; sub: string; path: Href }[] }[] => [
  {
    title: w.sections.orders,
    items: [
      { icon: 'receipt', tone: 'primary', title: w.items.orders.title, sub: w.items.orders.sub, path: '/admin-orders' },
      { icon: 'alert-circle', tone: 'warning', title: w.items.issues.title, sub: w.items.issues.sub, path: '/admin-order-issues' },
      { icon: 'bicycle', tone: 'primary', title: w.items.partners.title, sub: w.items.partners.sub, path: '/admin-delivery-partners' },
      { icon: 'cash', tone: 'points', title: w.items.payouts.title, sub: w.items.payouts.sub, path: '/admin-payouts' },
    ],
  },
  {
    title: w.sections.commerce,
    items: [
      { icon: 'leaf', tone: 'success', title: w.items.growers.title, sub: w.items.growers.sub, path: '/admin-community' },
      { icon: 'restaurant', tone: 'points', title: w.items.kitchens.title, sub: w.items.kitchens.sub, path: '/admin-home-kitchens' },
      { icon: 'briefcase', tone: 'info', title: w.items.applications.title, sub: w.items.applications.sub, path: '/admin-partner-applications' },
      ...(FEATURES.payItForward
        ? [{ icon: 'heart-circle' as IconName, tone: 'success' as Tone, title: w.items.pif.title, sub: w.items.pif.sub, path: '/admin-pif' as Href }]
        : []),
      ...(FEATURES.remoteCatalog
        ? [{ icon: 'pricetags' as IconName, tone: 'info' as Tone, title: w.items.prices.title, sub: w.items.prices.sub, path: '/admin-prices' as Href }]
        : []),
      ...(FEATURES.wardSkills
        ? [{ icon: 'construct' as IconName, tone: 'points' as Tone, title: w.items.skills.title, sub: w.items.skills.sub, path: '/admin-skills' as Href }]
        : []),
      ...(FEATURES.walkGroups
        ? [{ icon: 'walk' as IconName, tone: 'success' as Tone, title: w.items.walkGroups.title, sub: w.items.walkGroups.sub, path: '/admin-walk-groups' as Href }]
        : []),
      { icon: 'navigate', tone: 'success', title: w.items.walkPlaces.title, sub: w.items.walkPlaces.sub, path: '/admin-walk-places' },
      { icon: 'storefront', tone: 'streak', title: w.items.sellers.title, sub: w.items.sellers.sub, path: '/admin-sellers' },
      { icon: 'ribbon', tone: 'points', title: w.items.ambassadors.title, sub: w.items.ambassadors.sub, path: '/admin-ambassadors' },
      { icon: 'pulse', tone: 'success', title: w.items.active.title, sub: w.items.active.sub, path: '/admin-active' },
      { icon: 'sparkles', tone: 'streak', title: w.items.festivalWalks.title, sub: w.items.festivalWalks.sub, path: '/admin-festival-walks' },
      { icon: 'sunny', tone: 'points', title: w.items.communityDays.title, sub: w.items.communityDays.sub, path: '/admin-community-days' },
      { icon: 'swap-horizontal', tone: 'primary', title: w.items.bodol.title, sub: w.items.bodol.sub, path: '/admin-bodol' },
      { icon: 'heart', tone: 'success', title: w.items.causes.title, sub: w.items.causes.sub, path: '/admin-causes' },
      { icon: 'gift', tone: 'points', title: w.items.partnerRewards.title, sub: w.items.partnerRewards.sub, path: '/admin-partner-rewards' },
      ...(FEATURES.communityEvents
        ? [{ icon: 'calendar' as IconName, tone: 'info' as Tone, title: w.items.events.title, sub: w.items.events.sub, path: '/admin-events' as Href }]
        : []),
    ],
  },
  {
    title: w.sections.people,
    items: [
      { icon: 'people', tone: 'primary', title: w.items.customers.title, sub: w.items.customers.sub, path: '/admin-customers' },
      { icon: 'stats-chart', tone: 'info', title: w.items.business.title, sub: w.items.business.sub, path: '/admin-business' },
      { icon: 'trophy', tone: 'streak', title: w.items.competitions.title, sub: w.items.competitions.sub, path: '/admin-competitions' },
    ],
  },
];

export default function Admin() {
  const router = useRouter();
  const w = useT().admin;
  const [admin, setAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [d, setD] = useState<AdminBusinessOverview | null>(null);
  const [p, setP] = useState(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const ok = await isChalegaAdmin();
      setAdmin(ok);
      if (ok) {
        const [x, ps] = await Promise.all([getAdminBusinessOverview(), getAdminDeliveryPayouts()]);
        setD(x);
        setP(ps.filter((i) => i.status === 'pending').reduce((n, i) => n + Number(i.amount || 0), 0));
      }
    } catch (e: any) {
      // A failed check is an error, not proof the user isn't an admin.
      setError(e?.message || getStrings().admin.loadFailed);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const header = <ScreenHeader title={w.title} subtitle={w.subtitle} fallbackHref="/more" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label={w.loading} />
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title={w.loadError} message={error} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  if (!admin) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState icon="lock-closed-outline" title={w.accessTitle} message={w.accessBody} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={false} onRefresh={load}>
      <AdminIntro eyebrow={w.eyebrow} title={w.introTitle} subtitle={w.introSub} />

      <View style={styles.stats}>
        <Stat label={w.orders} icon="receipt" tone="primary" value={(d?.order_count || 0).toLocaleString('en-IN')} onPress={() => router.push('/admin-orders')} />
        <Stat label={w.customers} icon="people" tone="info" value={(d?.customer_count || 0).toLocaleString('en-IN')} onPress={() => router.push('/admin-customers')} />
        <Stat label={w.toPay} icon="cash" tone="points" value={money(p)} onPress={() => router.push('/admin-payouts')} />
      </View>

      {buildSections(w).map((section) => (
        <View key={section.title}>
          <SectionHeader title={section.title} />
          <Card padded={false}>
            {section.items.map((item, i) => (
              <ListRow
                key={String(item.path)}
                divider={i > 0}
                icon={item.icon}
                tone={item.tone}
                title={item.title}
                subtitle={item.sub}
                onPress={() => router.push(item.path)}
              />
            ))}
          </Card>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: space.sm },
});
