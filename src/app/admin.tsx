import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import { getAdminBusinessOverview, AdminBusinessOverview } from '@/services/adminBusinessService';
import { getAdminDeliveryPayouts, isChalegaAdmin } from '@/services/adminService';
import { AdminIntro, money } from '@/components/admin/AdminParts';
import { FEATURES } from '@/lib/features';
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

const SECTIONS: { title: string; items: { icon: IconName; tone: Tone; title: string; sub: string; path: Href }[] }[] = [
  {
    title: 'Orders & delivery',
    items: [
      { icon: 'receipt', tone: 'primary', title: 'Orders & delivery', sub: 'Every order with payment and delivery status; assign partners', path: '/admin-orders' },
      { icon: 'alert-circle', tone: 'warning', title: 'Order problems', sub: 'Problems customers reported; reply and resolve', path: '/admin-order-issues' },
      { icon: 'bicycle', tone: 'primary', title: 'Delivery partners', sub: 'Approve partners and review performance', path: '/admin-delivery-partners' },
      { icon: 'cash', tone: 'points', title: 'Delivery payouts', sub: 'Review and settle partner payouts', path: '/admin-payouts' },
    ],
  },
  {
    title: 'Community commerce',
    items: [
      { icon: 'leaf', tone: 'success', title: 'Community growers', sub: 'Approve growers, listings and grower earnings', path: '/admin-community' },
      { icon: 'restaurant', tone: 'points', title: 'Home kitchens', sub: 'FSSAI, hygiene, menus and kitchen orders', path: '/admin-home-kitchens' },
      { icon: 'briefcase', tone: 'info', title: 'Partner applications', sub: 'Business and community partnership requests', path: '/admin-partner-applications' },
      ...(FEATURES.payItForward
        ? [{ icon: 'heart-circle' as IconName, tone: 'success' as Tone, title: 'Pay It Forward', sub: 'Record donations, verify households, deliver baskets', path: '/admin-pif' as Href }]
        : []),
      ...(FEATURES.remoteCatalog
        ? [{ icon: 'pricetags' as IconName, tone: 'info' as Tone, title: 'Today’s prices', sub: 'Change product prices and switch items on or off', path: '/admin-prices' as Href }]
        : []),
      ...(FEATURES.wardSkills
        ? [{ icon: 'construct' as IconName, tone: 'points' as Tone, title: 'Ward Skills', sub: 'Approve skill providers and handle reports', path: '/admin-skills' as Href }]
        : []),
      ...(FEATURES.walkGroups
        ? [{ icon: 'walk' as IconName, tone: 'success' as Tone, title: 'Walk groups', sub: 'Approve community walk groups', path: '/admin-walk-groups' as Href }]
        : []),
      ...(FEATURES.communityEvents
        ? [{ icon: 'calendar' as IconName, tone: 'info' as Tone, title: 'Community events', sub: 'Publish free health camps, walks and talks', path: '/admin-events' as Href }]
        : []),
    ],
  },
  {
    title: 'People & performance',
    items: [
      { icon: 'people', tone: 'primary', title: 'Customers', sub: 'Customer accounts and points', path: '/admin-customers' },
      { icon: 'stats-chart', tone: 'info', title: 'Business overview', sub: 'Revenue, orders, delivery network and payouts', path: '/admin-business' },
      { icon: 'trophy', tone: 'streak', title: 'Competition control', sub: 'Finalise Ward Championship results and prizes', path: '/admin-competitions' },
    ],
  },
];

export default function Admin() {
  const router = useRouter();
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
      setError(e?.message || 'Could not load the admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const header = <ScreenHeader title="Chalega admin" subtitle="Operations" fallbackHref="/more" />;

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']} header={header} scroll={false}>
        <LoadingState label="Loading admin…" />
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <ErrorState title="We couldn’t load the admin dashboard" message={error} onRetry={load} />
        </Card>
      </Screen>
    );
  }

  if (!admin) {
    return (
      <Screen edges={['top', 'bottom']} header={header}>
        <Card>
          <EmptyState icon="lock-closed-outline" title="Admin access required" message="This area is restricted to authorised Chalega administrators." />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} header={header} refreshing={false} onRefresh={load}>
      <AdminIntro eyebrow="Administration" title="Operations dashboard" subtitle="Customers, orders, delivery, partners and business performance." />

      <View style={styles.stats}>
        <Stat label="Orders" icon="receipt" tone="primary" value={(d?.order_count || 0).toLocaleString('en-IN')} onPress={() => router.push('/admin-orders')} />
        <Stat label="Customers" icon="people" tone="info" value={(d?.customer_count || 0).toLocaleString('en-IN')} onPress={() => router.push('/admin-customers')} />
        <Stat label="To pay" icon="cash" tone="points" value={money(p)} onPress={() => router.push('/admin-payouts')} />
      </View>

      {SECTIONS.map((section) => (
        <View key={section.title}>
          <SectionHeader title={section.title} />
          <Card padded={false}>
            {section.items.map((item, i) => (
              <ListRow
                key={item.title}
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
