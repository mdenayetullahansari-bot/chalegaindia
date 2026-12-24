import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, View, Switch } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import {
  endGuestSession,
  hydrateGuestMode,
  subscribeToGuestMode,
} from '@/lib/guest-session';
import { isChalegaAdmin } from '@/services/adminService';
import { FEATURES } from '@/lib/features';
import { supabase } from '@/lib/supabase';
import { relock } from '@/lib/appLock';
import { cancelAllReminders, restoreAllReminders } from '@/lib/reminders';
import { unregisterPush } from '@/lib/pushNotifications';
import { setElderMode, useElderMode } from '@/lib/elderMode';
import { useT } from '@/lib/i18n';
import { socialLinks } from '@/lib/site';
import { MeProgress } from '@/components/me/MeProgress';
import { FeatureSearch } from '@/components/me/FeatureSearch';
import { MeGrid, type MeTile } from '@/components/me/MeGrid';
import {
  AppText,
  Button,
  Card,
  IconBadge,
  ListRow,
  PageTitle,
  Screen,
  SectionHeader,
  TextField,
  space,
  type IconName,
  type Tone,
} from '@/ui';

type Profile = { name: string; area: string };

export default function MoreScreen() {
  const router = useRouter();
  const t = useT();
  const [guestMode, setGuestMode] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    hydrateGuestMode().then(setGuestMode);

    return subscribeToGuestMode(setGuestMode);
  }, []);

  // This tab stays mounted across sign-out and sign-in, so everything that
  // depends on who is signed in is re-read each time the tab is opened.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setSigningOut(false);

      (async () => {
        try {
          const {
            data: { user },
          } = await supabase.auth.getUser();
          if (!user) {
            if (active) {
              setProfile(null);
              setIsAdmin(false);
            }
            return;
          }
          // The session itself is the source of truth for guest mode. The
          // device flag can be lost or left behind after signing in.
          if (active) setGuestMode(Boolean(user.is_anonymous));

          isChalegaAdmin()
            .then((ok) => {
              if (active) setIsAdmin(ok);
            })
            .catch(() => {
              if (active) setIsAdmin(false);
            });
          const { data } = await supabase
            .from('profiles')
            .select('full_name, username, area')
            .eq('id', user.id)
            .maybeSingle();
          if (!active) return;
          setProfile({
            name: data?.full_name || data?.username || '',
            area: data?.area || '',
          });
        } catch (error) {
          console.log('More: could not load profile', error);
        }
      })();

      return () => {
        active = false;
      };
    }, []),
  );

  const elderMode = useElderMode();
  const goTo = (route: Href) => router.push(route);

  // Tiles for each Me section. A feature that is switched off adds nothing.
  const tile = (
    key: string,
    icon: IconName,
    tone: Tone,
    label: string,
    hint: string | undefined,
    route: Href | undefined,
    show = true,
    tag?: string,
  ): MeTile[] => (show ? [{ key, icon, tone, label, hint, tag, onPress: route ? () => goTo(route) : undefined }] : []);
  const soon = FEATURES.shopping ? undefined : t.shopSoon.pill;

  const walkTiles: MeTile[] = [
    ...tile('record', 'navigate', 'primary', t.more.recordWalk, t.more.recordWalkSub, '/record-walk'),
    ...tile('fitness', 'pulse', 'success', t.more.fitnessCheck, t.more.fitnessCheckSub, '/fitness-check'),
    ...tile('watch', 'watch', 'info', t.watch.title, t.watch.rowSub, '/connect-watch'),
    ...tile('nudges', 'notifications', 'success', t.nudges.title, t.nudges.rowSub, '/walk-nudges'),
    ...tile('maidan', 'flag', 'points', t.more.maidanChallenge, t.more.maidanChallengeSub, '/maidan-challenge'),
    ...tile('festivalWalks', 'sparkles', 'streak', t.more.festivalWalks, t.more.festivalWalksSub, '/festival-walks'),
    ...tile('trails', 'map', 'primary', t.trails.title, t.trails.moreSub, '/heritage-trails'),
    ...tile('groups', 'walk', 'primary', t.more.walkGroups, t.more.walkGroupsSub, '/walk-groups', FEATURES.walkGroups),
  ];

  const pointsTiles: MeTile[] = [
    ...tile('rewards', 'gift', 'points', t.more.rewards, t.more.rewardsSub, '/rewards'),
    ...tile('activity', 'time', 'points', t.more.pointsActivity, t.more.pointsActivitySub, '/points-activity'),
    ...tile('missions', 'flag', 'primary', t.more.missions, t.more.missionsSub, '/missions'),
    ...tile('competitions', 'trophy', 'streak', t.more.competitions, t.more.competitionsSub, '/competitions?from=more'),
    ...tile('fair', 'podium', 'success', t.more.fairScore, t.more.fairScoreSub, '/fair-score'),
    ...tile('legends', 'trophy-outline', 'streak', t.more.maidanLegends, t.more.maidanLegendsSub, '/maidan-legends'),
    ...tile('wardVsWard', 'map', 'primary', t.more.wardVsWard, t.more.wardVsWardSub, '/ward-vs-ward'),
    ...tile('friends', 'people', 'primary', t.more.friends, t.more.friendsSub, '/friends'),
  ];

  const communityTiles: MeTile[] = [
    ...tile('ward', 'location', 'info', t.more.ward, t.more.wardSub, '/kmc-ward'),
    ...tile('refer', 'person-add', 'success', t.more.refer, t.more.referSub, '/referral'),
    ...tile('family', 'people', 'primary', t.more.family, t.more.familySub, '/family-circle', FEATURES.familyCircle),
    ...tile('garden', 'leaf', 'success', t.more.garden, t.more.gardenSub, '/garden'),
    ...tile('festivals', 'sparkles', 'streak', t.festivals.title, t.festivals.moreSub, '/festivals'),
    ...tile('events', 'calendar', 'info', t.more.events, t.more.eventsSub, '/events', FEATURES.communityEvents),
    ...tile('challenges', 'trophy', 'warning', t.more.challenges, t.more.challengesSub, '/challenges', FEATURES.communityChallenges),
    ...tile('communityDay', 'sunny', 'points', t.more.communityDay, t.more.communityDaySub, '/community-day'),
    ...tile('causes', 'heart', 'success', t.more.causes, t.more.causesSub, '/causes'),
    ...tile('bodol', 'swap-horizontal', 'points', t.more.bodol, t.more.bodolSub, '/bodol'),
    ...tile('skills', 'construct', 'points', t.more.skills, t.more.skillsSub, '/skills', FEATURES.wardSkills),
    ...tile('pif', 'heart-circle', 'success', t.more.pif, t.more.pifSub, '/pay-it-forward', FEATURES.payItForward && FEATURES.shopping),
  ];

  const shopOpen = FEATURES.shopping || FEATURES.shoppingPreview;
  const shopTiles: MeTile[] = [
    ...tile('shop', 'bag-handle', 'primary', t.more.healthShop, t.more.healthShopSub, '/shop', shopOpen),
    ...tile('localShops', 'storefront', 'points', t.sell.shopsTitle, t.sell.shopsSub, '/shops', shopOpen),
    ...tile('orders', 'receipt', 'neutral', t.more.orders, t.more.ordersSub, '/customer-orders', FEATURES.shopping),
    ...tile('market', 'basket', 'primary', t.more.market, t.more.marketSub, FEATURES.shopping ? '/community-market' : '/shop-soon', shopOpen, soon),
    ...tile('kitchens', 'restaurant', 'points', t.more.kitchens, t.more.kitchensSub, FEATURES.shopping ? '/home-kitchens' : '/shop-soon', shopOpen, soon),
    ...tile('bazaar', 'pricetags', 'info', t.more.bazaar, t.more.bazaarSub, '/bazaar-prices', FEATURES.bazaarPrices),
  ];

  const earnTiles: MeTile[] = [
    ...tile('sell', 'storefront', 'streak', t.sell.meRow, t.sell.meRowSub, '/sell'),
    ...tile('ambassador', 'ribbon', 'points', t.more.ambassador, t.more.ambassadorSub, '/ambassador'),
    ...tile('delivery', 'bicycle', 'success', t.more.delivery, t.more.deliverySub, '/delivery-dashboard', FEATURES.shopping),
    ...tile('partner', 'business', 'info', t.more.partnerships, t.more.partnershipsSub, '/partner'),
  ];

  const safetyTiles: MeTile[] = [
    ...tile('sos', 'alert-circle', 'danger', t.more.sos, t.more.sosSub, '/sos'),
    ...tile('elder', 'heart-circle', 'danger', t.more.elder, t.more.elderSub, '/elder-checkin', FEATURES.elderCheckIn),
    ...tile('circle', 'chatbubbles', 'neutral', t.more.circle, t.more.circleSub, undefined, true, t.more.comingSoon),
  ];

  const adminTiles: MeTile[] = [
    ...tile('admin', 'grid', 'streak', t.more.adminDashboard, t.more.adminDashboardSub, '/admin'),
    ...tile('payouts', 'cash', 'streak', t.more.adminPayouts, t.more.adminPayoutsSub, '/admin-payouts'),
  ];

  const accountTiles: MeTile[] = [
    ...tile('settings', 'settings', 'neutral', t.more.profileSettings, t.more.profileSettingsSub, '/profile-settings', !guestMode),
    ...tile('language', 'language', 'neutral', t.language.title, t.language.rowSubtitle, '/language'),
    ...tile('backup', 'cloud-download', 'neutral', t.more.backup, t.more.backupSub, '/health-backup', Platform.OS !== 'web'),
    ...tile('help', 'help-buoy', 'neutral', t.more.help, t.more.helpSub, '/help'),
    ...tile('about', 'information-circle', 'primary', t.about.title, t.about.heroTitle, '/about'),
    ...tile('privacy', 'shield-checkmark', 'neutral', t.more.privacy, t.more.privacySub, '/privacy'),
    ...tile('terms', 'document-text', 'neutral', t.more.terms, undefined, '/terms'),
    ...tile('delete', 'trash', 'neutral', t.more.deleteAccount, t.more.deleteAccountSub, '/delete-account', !guestMode && FEATURES.accountDeletion),
    ...socialLinks().map((sl) => ({
      key: sl.key,
      icon: sl.icon as IconName,
      tone: 'neutral' as Tone,
      label: sl.label,
      hint: t.about.followTitle,
      onPress: () => void Linking.openURL(sl.url),
    })),
  ];

  const createAccount = async () => {
    await endGuestSession();
    router.replace('/auth');
  };

  const doSignOut = async () => {
    setSigningOut(true);
    // Reminders belong to one person; stop them before anyone else signs in here.
    await cancelAllReminders();
    // Stop this person's order updates on this phone (needs the session).
    await unregisterPush();
    relock();
    const { error } = await supabase.auth.signOut();
    setSigningOut(false);

    if (error) {
      void restoreAllReminders();
      Alert.alert(t.more.signOutFailed, error.message);
      return;
    }

    router.replace('/auth');
  };

  const signOut = () => {
    // Alert buttons are not supported on web; sign out directly there.
    if (Platform.OS === 'web') {
      doSignOut();
      return;
    }
    Alert.alert(t.more.signOutTitle, t.more.signOutBody, [
      { text: t.more.cancel, style: 'cancel' },
      { text: t.more.signOut, style: 'destructive', onPress: doSignOut },
    ]);
  };

  return (
    <Screen>
      <PageTitle eyebrow="Chalega Kolkata" title={t.me.title} />

      {/* Identity */}
      {guestMode ? (
        <Card style={styles.guest}>
          <View style={styles.row}>
            <IconBadge name="person-add" tone="streak" />
            <View style={styles.flex}>
              <AppText variant="subheading">{t.more.guestTitle}</AppText>
              <AppText variant="caption" tone="muted" style={styles.mt4}>
                {t.more.guestBody}
              </AppText>
            </View>
          </View>
          <Button
            label={t.more.createAccount}
            onPress={createAccount}
            fullWidth
            style={styles.mt16}
          />
        </Card>
      ) : (
        <Card
          onPress={() => goTo('/profile')}
          accessibilityLabel={t.more.openProfile}
          style={styles.profile}
        >
          <View style={styles.row}>
            <IconBadge name="person" tone="primary" size="lg" />
            <View style={styles.flex}>
              <AppText variant="subheading" numberOfLines={1}>
                {profile?.name || t.more.yourProfile}
              </AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>
                {profile?.area ? `${profile.area} · ` : ''}{t.more.profileSubtitle}
              </AppText>
            </View>
          </View>
        </Card>
      )}

      {!guestMode && profile ? <MeProgress /> : null}

      <SectionHeader title={t.me.everything} />
      <TextField
        label={t.me.findLabel}
        icon="search"
        value={query}
        onChangeText={setQuery}
        placeholder={t.me.findPlaceholder}
        autoCorrect={false}
        returnKeyType="search"
      />

      {query.trim() ? (
        <FeatureSearch query={query} isAdmin={isAdmin} />
      ) : (
      <>
      <SectionHeader title={t.more.walkSection} />
      <MeGrid tiles={walkTiles} />

      <SectionHeader title={t.more.pointsSection} />
      <MeGrid tiles={pointsTiles} />

      <SectionHeader title={t.more.communitySection} />
      <MeGrid tiles={communityTiles} />

      {shopTiles.length ? (
        <>
          <SectionHeader title={t.more.shoppingSection} />
          <MeGrid tiles={shopTiles} />
        </>
      ) : null}

      <SectionHeader title={t.more.earnSection} />
      <MeGrid tiles={earnTiles} />

      <SectionHeader title={t.more.safetySection} />
      <MeGrid tiles={safetyTiles} />
      <Card padded={false} style={styles.mt8}>
        <ListRow
          icon="text"
          tone="primary"
          title={t.more.elderMode}
          subtitle={t.more.elderModeSub}
          trailing={<Switch value={!!elderMode} onValueChange={(on) => void setElderMode(on)} accessibilityLabel={t.more.elderMode} />}
        />
      </Card>

      {isAdmin ? (
        <>
          <SectionHeader title={t.more.adminSection} />
          <MeGrid tiles={adminTiles} />
        </>
      ) : null}

      <SectionHeader title={t.more.accountSection} />
      <MeGrid tiles={accountTiles} />
      <Card padded={false} style={styles.mt8}>
        <ListRow
          icon="log-out"
          title={signingOut ? t.more.signingOut : t.more.signOut}
          destructive
          chevron={false}
          onPress={signingOut ? undefined : signOut}
        />
      </Card>
      </>
      )}

      <AppText variant="caption" tone="subtle" align="center" style={styles.footer}>
        {t.more.footer}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  mt4: { marginTop: space.xs },
  mt16: { marginTop: space.lg },
  guest: {},
  profile: {},
  footer: { marginTop: space.xxxl },
  mt8: { marginTop: space.sm },
});
