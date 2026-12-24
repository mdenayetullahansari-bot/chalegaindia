/**
 * Me: "Find a feature". Searches every screen that used to live in More by
 * its title and description, in the person's language.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import { FEATURES } from '@/lib/features';
import { useT, type Strings } from '@/lib/i18n';
import { Card, EmptyState, ListRow } from '@/ui';
import type { IconName, Tone } from '@/ui';

type Feature = { title: string; sub: string; icon: IconName; tone: Tone; href: Href; show?: boolean };

function featureIndex(t: Strings, isAdmin: boolean): Feature[] {
  const m = t.more;
  const all: Feature[] = [
    { title: t.weekStory.title, sub: t.weekStory.menuSub, icon: 'calendar', tone: 'info', href: '/week-story' },
    { title: m.rewards, sub: m.rewardsSub, icon: 'gift', tone: 'points', href: '/rewards' },
    { title: m.pointsActivity, sub: m.pointsActivitySub, icon: 'time', tone: 'neutral', href: '/points-activity' },
    { title: m.missions, sub: m.missionsSub, icon: 'flag', tone: 'primary', href: '/missions' },
    { title: m.competitions, sub: m.competitionsSub, icon: 'trophy', tone: 'streak', href: '/competitions?from=more' },
    { title: m.fairScore, sub: m.fairScoreSub, icon: 'podium', tone: 'info', href: '/fair-score' },
    { title: m.friends, sub: m.friendsSub, icon: 'people', tone: 'points', href: '/friends' },
    { title: m.recordWalk, sub: m.recordWalkSub, icon: 'navigate', tone: 'success', href: '/record-walk' },
    { title: m.fitnessCheck, sub: m.fitnessCheckSub, icon: 'pulse', tone: 'info', href: '/fitness-check' },
    { title: m.maidanChallenge, sub: m.maidanChallengeSub, icon: 'flag', tone: 'success', href: '/maidan-challenge' },
    { title: m.communityDay, sub: m.communityDaySub, icon: 'sunny', tone: 'streak', href: '/community-day' },
    { title: m.ambassador, sub: m.ambassadorSub, icon: 'ribbon', tone: 'points', href: '/ambassador' },
    { title: t.sell.meRow, sub: t.sell.meRowSub, icon: 'storefront', tone: 'streak', href: '/sell' },
    { title: t.sell.shopsTitle, sub: t.sell.shopsSub, icon: 'storefront', tone: 'points', href: '/shops' },
    { title: m.festivalWalks, sub: m.festivalWalksSub, icon: 'sparkles', tone: 'streak', href: '/festival-walks' },
    { title: m.causes, sub: m.causesSub, icon: 'heart', tone: 'danger', href: '/causes' },
    { title: m.bodol, sub: m.bodolSub, icon: 'swap-horizontal', tone: 'points', href: '/bodol' },
    { title: m.maidanLegends, sub: m.maidanLegendsSub, icon: 'trophy-outline', tone: 'streak', href: '/maidan-legends' },
    { title: m.wardVsWard, sub: m.wardVsWardSub, icon: 'map', tone: 'info', href: '/ward-vs-ward' },
    { title: t.watch.title, sub: t.watch.rowSub, icon: 'watch', tone: 'neutral', href: '/connect-watch' },
    { title: t.nudges.title, sub: t.nudges.rowSub, icon: 'notifications', tone: 'primary', href: '/walk-nudges' },
    { title: m.garden, sub: m.gardenSub, icon: 'leaf', tone: 'success', href: '/garden' },
    { title: m.ward, sub: m.wardSub, icon: 'location', tone: 'info', href: '/kmc-ward' },
    { title: m.refer, sub: m.referSub, icon: 'people', tone: 'primary', href: '/referral' },
    { title: m.pif, sub: m.pifSub, icon: 'heart-circle', tone: 'success', href: '/pay-it-forward', show: FEATURES.payItForward && FEATURES.shopping },
    { title: m.skills, sub: m.skillsSub, icon: 'construct', tone: 'points', href: '/skills', show: FEATURES.wardSkills },
    { title: m.bazaar, sub: m.bazaarSub, icon: 'pricetags', tone: 'info', href: '/bazaar-prices', show: FEATURES.bazaarPrices },
    { title: t.trails.title, sub: t.trails.moreSub, icon: 'map', tone: 'streak', href: '/heritage-trails' },
    { title: m.walkGroups, sub: m.walkGroupsSub, icon: 'walk', tone: 'success', href: '/walk-groups' },
    { title: m.family, sub: m.familySub, icon: 'people', tone: 'danger', href: '/family-circle' },
    { title: t.festivals.title, sub: t.festivals.moreSub, icon: 'sparkles', tone: 'streak', href: '/festivals' },
    { title: m.events, sub: m.eventsSub, icon: 'calendar', tone: 'primary', href: '/events' },
    { title: m.challenges, sub: m.challengesSub, icon: 'trophy', tone: 'points', href: '/challenges' },
    { title: m.sos, sub: m.sosSub, icon: 'alert-circle', tone: 'danger', href: '/sos' },
    { title: m.elder, sub: m.elderSub, icon: 'heart-circle', tone: 'danger', href: '/elder-checkin' },
    { title: m.orders, sub: m.ordersSub, icon: 'receipt', tone: 'neutral', href: '/customer-orders', show: FEATURES.shopping },
    { title: m.market, sub: m.marketSub, icon: 'basket', tone: 'primary', href: '/community-market', show: FEATURES.shopping },
    { title: m.kitchens, sub: m.kitchensSub, icon: 'restaurant', tone: 'points', href: '/home-kitchens', show: FEATURES.shopping },
    { title: m.healthShop, sub: m.healthShopSub, icon: 'bag-handle', tone: 'primary', href: '/shop', show: FEATURES.shopping || FEATURES.shoppingPreview },
    { title: m.delivery, sub: m.deliverySub, icon: 'bicycle', tone: 'success', href: '/delivery-dashboard' },
    { title: m.partnerships, sub: m.partnershipsSub, icon: 'business', tone: 'info', href: '/partner' },
    { title: m.adminDashboard, sub: m.adminDashboardSub, icon: 'grid', tone: 'neutral', href: '/admin', show: isAdmin },
    { title: m.profileSettings, sub: m.profileSettingsSub, icon: 'settings', tone: 'neutral', href: '/profile-settings' },
    { title: t.language.title, sub: t.language.rowSubtitle, icon: 'language', tone: 'info', href: '/language' },
    { title: m.backup, sub: m.backupSub, icon: 'cloud-download', tone: 'neutral', href: '/health-backup' },
    { title: m.privacy, sub: m.privacySub, icon: 'shield-checkmark', tone: 'neutral', href: '/privacy' },
    { title: m.help, sub: m.helpSub, icon: 'help-buoy', tone: 'info', href: '/help' },
    { title: m.deleteAccount, sub: m.deleteAccountSub, icon: 'trash', tone: 'danger', href: '/delete-account' },
  ];
  return all.filter((f) => f.show !== false);
}

export function FeatureSearch({ query, isAdmin }: { query: string; isAdmin: boolean }) {
  const t = useT();
  const router = useRouter();
  const q = query.trim().toLowerCase();
  const results = featureIndex(t, isAdmin).filter(
    (f) => f.title.toLowerCase().includes(q) || f.sub.toLowerCase().includes(q),
  );

  if (results.length === 0) {
    return <EmptyState icon="search" title={t.me.noResults} message={t.me.noResultsBody} />;
  }
  return (
    <Card padded={false} style={styles.card}>
      {results.map((f, i) => (
        <ListRow
          key={`${f.title}-${i}`}
          divider={i > 0}
          icon={f.icon}
          tone={f.tone}
          title={f.title}
          subtitle={f.sub}
          onPress={() => router.push(f.href)}
        />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({ card: { marginTop: 4 } });
