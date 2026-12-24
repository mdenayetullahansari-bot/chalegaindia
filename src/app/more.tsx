import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, View, Switch } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';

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
import {
  AppText,
  Button,
  Card,
  IconBadge,
  ListRow,
  PageTitle,
  Screen,
  SectionHeader,
  StatusPill,
  TextField,
  space,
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
      <SectionHeader title={t.more.pointsSection} />
      <Card padded={false}>
        <ListRow
          icon="gift"
          tone="points"
          title={t.more.rewards}
          subtitle={t.more.rewardsSub}
          onPress={() => goTo('/rewards')}
        />
        <ListRow
          divider
          icon="time"
          tone="points"
          title={t.more.pointsActivity}
          subtitle={t.more.pointsActivitySub}
          onPress={() => goTo('/points-activity')}
        />
        <ListRow
          divider
          icon="flag"
          tone="primary"
          title={t.more.missions}
          subtitle={t.more.missionsSub}
          onPress={() => goTo('/missions')}
        />
        <ListRow
          divider
          icon="trophy"
          tone="streak"
          title={t.more.competitions}
          subtitle={t.more.competitionsSub}
          onPress={() => goTo('/competitions?from=more')}
        />
        <ListRow
          divider
          icon="podium"
          tone="success"
          title={t.more.fairScore}
          subtitle={t.more.fairScoreSub}
          onPress={() => goTo('/fair-score')}
        />
        <ListRow
          divider
          icon="people"
          tone="primary"
          title={t.more.friends}
          subtitle={t.more.friendsSub}
          onPress={() => goTo('/friends')}
        />
        <ListRow
          divider
          icon="navigate"
          tone="primary"
          title={t.more.recordWalk}
          subtitle={t.more.recordWalkSub}
          onPress={() => goTo('/record-walk')}
        />
        <ListRow
          divider
          icon="pulse"
          tone="success"
          title={t.more.fitnessCheck}
          subtitle={t.more.fitnessCheckSub}
          onPress={() => goTo('/fitness-check')}
        />
        <ListRow
          divider
          icon="flag"
          tone="points"
          title={t.more.maidanChallenge}
          subtitle={t.more.maidanChallengeSub}
          onPress={() => goTo('/maidan-challenge')}
        />
        <ListRow
          divider
          icon="sunny"
          tone="points"
          title={t.more.communityDay}
          subtitle={t.more.communityDaySub}
          onPress={() => goTo('/community-day')}
        />
        <ListRow
          divider
          icon="ribbon"
          tone="points"
          title={t.more.ambassador}
          subtitle={t.more.ambassadorSub}
          onPress={() => goTo('/ambassador')}
        />
        <ListRow
          divider
          icon="storefront"
          tone="streak"
          title={t.sell.meRow}
          subtitle={t.sell.meRowSub}
          onPress={() => goTo('/sell')}
        />
        <ListRow
          divider
          icon="sparkles"
          tone="streak"
          title={t.more.festivalWalks}
          subtitle={t.more.festivalWalksSub}
          onPress={() => goTo('/festival-walks')}
        />
        <ListRow
          divider
          icon="heart"
          tone="success"
          title={t.more.causes}
          subtitle={t.more.causesSub}
          onPress={() => goTo('/causes')}
        />
        <ListRow
          divider
          icon="swap-horizontal"
          tone="points"
          title={t.more.bodol}
          subtitle={t.more.bodolSub}
          onPress={() => goTo('/bodol')}
        />
        <ListRow
          divider
          icon="trophy-outline"
          tone="streak"
          title={t.more.maidanLegends}
          subtitle={t.more.maidanLegendsSub}
          onPress={() => goTo('/maidan-legends')}
        />
        <ListRow
          divider
          icon="map"
          tone="primary"
          title={t.more.wardVsWard}
          subtitle={t.more.wardVsWardSub}
          onPress={() => goTo('/ward-vs-ward')}
        />
      </Card>

      <SectionHeader title={t.watch.moreSection} />
      <Card padded={false}>
        <ListRow
          icon="watch"
          tone="info"
          title={t.watch.title}
          subtitle={t.watch.rowSub}
          onPress={() => goTo('/connect-watch')}
        />
        <ListRow
          divider
          icon="notifications"
          tone="success"
          title={t.nudges.title}
          subtitle={t.nudges.rowSub}
          onPress={() => goTo('/walk-nudges')}
        />
      </Card>

      <SectionHeader title={t.more.communitySection} />
      <Card padded={false}>
        <ListRow
          icon="leaf"
          tone="success"
          title={t.more.garden}
          subtitle={t.more.gardenSub}
          onPress={() => goTo('/garden')}
        />
        <ListRow
          divider
          icon="location"
          tone="info"
          title={t.more.ward}
          subtitle={t.more.wardSub}
          onPress={() => goTo('/kmc-ward')}
        />
        <ListRow
          divider
          icon="people"
          tone="success"
          title={t.more.refer}
          subtitle={t.more.referSub}
          onPress={() => goTo('/referral')}
        />
        {FEATURES.payItForward && FEATURES.shopping ? (
          <ListRow
            divider
            icon="heart-circle"
            tone="success"
            title={t.more.pif}
            subtitle={t.more.pifSub}
            onPress={() => goTo('/pay-it-forward')}
          />
        ) : null}
        {FEATURES.wardSkills ? (
          <ListRow
            divider
            icon="construct"
            tone="points"
            title={t.more.skills}
            subtitle={t.more.skillsSub}
            onPress={() => goTo('/skills')}
          />
        ) : null}
        {FEATURES.bazaarPrices && !FEATURES.shopping ? (
          <ListRow
            divider
            icon="pricetags"
            tone="info"
            title={t.more.bazaar}
            subtitle={t.more.bazaarSub}
            onPress={() => goTo('/bazaar-prices')}
          />
        ) : null}
        <ListRow
          divider
          icon="map"
          tone="primary"
          title={t.trails.title}
          subtitle={t.trails.moreSub}
          onPress={() => goTo('/heritage-trails')}
        />
        {FEATURES.walkGroups ? (
          <ListRow
            divider
            icon="walk"
            tone="primary"
            title={t.more.walkGroups}
            subtitle={t.more.walkGroupsSub}
            onPress={() => goTo('/walk-groups')}
          />
        ) : null}
        {FEATURES.familyCircle ? (
          <ListRow
            divider
            icon="people"
            tone="primary"
            title={t.more.family}
            subtitle={t.more.familySub}
            onPress={() => goTo('/family-circle')}
          />
        ) : null}
        <ListRow
          divider
          icon="sparkles"
          tone="streak"
          title={t.festivals.title}
          subtitle={t.festivals.moreSub}
          onPress={() => goTo('/festivals')}
        />
        {FEATURES.communityEvents ? (
          <ListRow
            divider
            icon="calendar"
            tone="info"
            title={t.more.events}
            subtitle={t.more.eventsSub}
            onPress={() => goTo('/events')}
          />
        ) : null}
        {FEATURES.communityChallenges ? (
          <ListRow
            divider
            icon="trophy"
            tone="warning"
            title={t.more.challenges}
            subtitle={t.more.challengesSub}
            onPress={() => goTo('/challenges')}
          />
        ) : null}
        <ListRow
          divider
          icon="alert-circle"
          tone="danger"
          title={t.more.sos}
          subtitle={t.more.sosSub}
          onPress={() => goTo('/sos')}
        />
        <ListRow
          divider
          icon="text"
          tone="primary"
          title={t.more.elderMode}
          subtitle={t.more.elderModeSub}
          trailing={<Switch value={!!elderMode} onValueChange={(on) => void setElderMode(on)} accessibilityLabel={t.more.elderMode} />}
        />
        {FEATURES.elderCheckIn ? (
          <ListRow
            divider
            icon="heart-circle"
            tone="danger"
            title={t.more.elder}
            subtitle={t.more.elderSub}
            onPress={() => goTo('/elder-checkin')}
          />
        ) : null}
        <ListRow
          divider
          icon="chatbubbles"
          tone="neutral"
          title={t.more.circle}
          subtitle={t.more.circleSub}
          trailing={<StatusPill label={t.more.comingSoon} />}
        />
      </Card>

      {FEATURES.shopping ? (
        <>
          <SectionHeader title={t.more.shoppingSection} />
          <Card padded={false}>
            <ListRow
              icon="receipt"
              tone="neutral"
              title={t.more.orders}
              subtitle={t.more.ordersSub}
              onPress={() => goTo('/customer-orders')}
            />
            <ListRow
              divider
              icon="basket"
              tone="primary"
              title={t.more.market}
              subtitle={t.more.marketSub}
              onPress={() => goTo('/community-market')}
            />
            {FEATURES.bazaarPrices ? (
              <ListRow
                divider
                icon="pricetags"
                tone="info"
                title={t.more.bazaar}
                subtitle={t.more.bazaarSub}
                onPress={() => goTo('/bazaar-prices')}
              />
            ) : null}
            <ListRow
              divider
              icon="restaurant"
              tone="points"
              title={t.more.kitchens}
              subtitle={t.more.kitchensSub}
              onPress={() => goTo('/home-kitchens')}
            />
            <ListRow
              divider
              icon="bag-handle"
              tone="primary"
              title={t.more.healthShop}
              subtitle={t.more.healthShopSub}
              onPress={() => goTo('/shop')}
            />
          </Card>
        </>
      ) : null}

      {!FEATURES.shopping && FEATURES.shoppingPreview ? (
        <>
          <SectionHeader title={t.more.shoppingSection} />
          <Card padded={false}>
            <ListRow
              icon="bag-handle"
              tone="primary"
              title={t.more.healthShop}
              subtitle={t.shopSoon.bannerTitle}
              onPress={() => goTo('/shop')}
            />
            <ListRow
              divider
              icon="basket"
              tone="primary"
              title={t.more.market}
              subtitle={t.shopSoon.soonBody}
              trailing={<StatusPill label={t.shopSoon.pill} tone="streak" />}
              onPress={() => goTo('/shop-soon')}
            />
            <ListRow
              divider
              icon="restaurant"
              tone="points"
              title={t.more.kitchens}
              subtitle={t.shopSoon.soonBody}
              trailing={<StatusPill label={t.shopSoon.pill} tone="streak" />}
              onPress={() => goTo('/shop-soon')}
            />
          </Card>
        </>
      ) : null}

      <SectionHeader title={t.more.earnSection} />
      <Card padded={false}>
        {FEATURES.shopping ? (
          <ListRow
            icon="bicycle"
            tone="success"
            title={t.more.delivery}
            subtitle={t.more.deliverySub}
            onPress={() => goTo('/delivery-dashboard')}
          />
        ) : null}
        <ListRow
          divider={FEATURES.shopping}
          icon="business"
          tone="info"
          title={t.more.partnerships}
          subtitle={t.more.partnershipsSub}
          onPress={() => goTo('/partner')}
        />
      </Card>

      {isAdmin ? (
        <>
          <SectionHeader title={t.more.adminSection} />
          <Card padded={false}>
            <ListRow
              icon="grid"
              tone="streak"
              title={t.more.adminDashboard}
              subtitle={t.more.adminDashboardSub}
              onPress={() => goTo('/admin')}
            />
            <ListRow
              divider
              icon="cash"
              tone="streak"
              title={t.more.adminPayouts}
              subtitle={t.more.adminPayoutsSub}
              onPress={() => goTo('/admin-payouts')}
            />
          </Card>
        </>
      ) : null}

      <SectionHeader title={t.more.accountSection} />
      <Card padded={false}>
        {!guestMode ? (
          <ListRow
            icon="settings"
            tone="neutral"
            title={t.more.profileSettings}
            subtitle={t.more.profileSettingsSub}
            onPress={() => goTo('/profile-settings')}
          />
        ) : null}
        <ListRow
          divider={!guestMode}
          icon="language"
          tone="neutral"
          title={t.language.title}
          subtitle={t.language.rowSubtitle}
          onPress={() => goTo('/language')}
        />
        {Platform.OS !== 'web' ? (
          <ListRow
            divider
            icon="cloud-download"
            tone="neutral"
            title={t.more.backup}
            subtitle={t.more.backupSub}
            onPress={() => goTo('/health-backup')}
          />
        ) : null}
        <ListRow
          divider
          icon="information-circle"
          tone="primary"
          title={t.about.title}
          subtitle={t.about.heroTitle}
          onPress={() => goTo('/about')}
        />
        {socialLinks().map((sl) => (
          <ListRow
            key={sl.key}
            divider
            icon={sl.icon as React.ComponentProps<typeof Ionicons>['name']}
            tone="neutral"
            title={sl.label}
            subtitle={t.about.followTitle}
            onPress={() => void Linking.openURL(sl.url)}
          />
        ))}
        <ListRow
          divider
          icon="shield-checkmark"
          tone="neutral"
          title={t.more.privacy}
          subtitle={t.more.privacySub}
          onPress={() => goTo('/privacy')}
        />
        <ListRow
          divider
          icon="document-text"
          tone="neutral"
          title={t.more.terms}
          onPress={() => goTo('/terms')}
        />
        <ListRow
          divider
          icon="help-buoy"
          tone="neutral"
          title={t.more.help}
          subtitle={t.more.helpSub}
          onPress={() => goTo('/help')}
        />
        {!guestMode && FEATURES.accountDeletion ? (
          <ListRow
            divider
            icon="trash"
            tone="neutral"
            title={t.more.deleteAccount}
            subtitle={t.more.deleteAccountSub}
            onPress={() => goTo('/delete-account')}
          />
        ) : null}
        <ListRow
          divider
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
});
