import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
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
  space,
} from '@/ui';

type Profile = { name: string; area: string };

export default function MoreScreen() {
  const router = useRouter();
  const [guestMode, setGuestMode] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [signingOut, setSigningOut] = useState(false);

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
            name: data?.full_name || data?.username || 'Your profile',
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
      Alert.alert('Sign out failed', error.message);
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
    Alert.alert('Sign out?', 'You can sign back in at any time.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: doSignOut },
    ]);
  };

  return (
    <Screen>
      <PageTitle eyebrow="Chalega Kolkata" title="More" />

      {/* Identity */}
      {guestMode ? (
        <Card style={styles.guest}>
          <View style={styles.row}>
            <IconBadge name="person-add" tone="streak" />
            <View style={styles.flex}>
              <AppText variant="subheading">You’re exploring as a guest</AppText>
              <AppText variant="caption" tone="muted" style={styles.mt4}>
                Create a free account to save your progress and earn Chalega
                Points. Your current progress stays on this device.
              </AppText>
            </View>
          </View>
          <Button
            label="Create free account"
            onPress={createAccount}
            fullWidth
            style={styles.mt16}
          />
        </Card>
      ) : (
        <Card
          onPress={() => goTo('/profile')}
          accessibilityLabel="Open your profile"
          style={styles.profile}
        >
          <View style={styles.row}>
            <IconBadge name="person" tone="primary" size="lg" />
            <View style={styles.flex}>
              <AppText variant="subheading" numberOfLines={1}>
                {profile?.name ?? 'Your profile'}
              </AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>
                {profile?.area ? `${profile.area} · ` : ''}Progress, goals and ward
              </AppText>
            </View>
          </View>
        </Card>
      )}

      <SectionHeader title="Points & progress" />
      <Card padded={false}>
        <ListRow
          icon="gift"
          tone="points"
          title="Rewards"
          subtitle="Use your Chalega Points"
          onPress={() => goTo('/rewards')}
        />
        <ListRow
          divider
          icon="time"
          tone="points"
          title="Points activity"
          subtitle="Everything you’ve earned and spent"
          onPress={() => goTo('/points-activity')}
        />
        <ListRow
          divider
          icon="flag"
          tone="primary"
          title="Daily missions"
          subtitle="Healthy actions that earn points"
          onPress={() => goTo('/missions')}
        />
        <ListRow
          divider
          icon="trophy"
          tone="streak"
          title="Competitions"
          subtitle="Walk, compete and climb the podium"
          onPress={() => goTo('/competitions?from=more')}
        />
      </Card>

      <SectionHeader title="Community" />
      <Card padded={false}>
        <ListRow
          icon="leaf"
          tone="success"
          title="GardenVerse · Learn & Grow"
          subtitle="Lessons and your home garden"
          onPress={() => goTo('/garden')}
        />
        <ListRow
          divider
          icon="location"
          tone="info"
          title="My KMC Ward"
          subtitle="Your ward and local activity"
          onPress={() => goTo('/kmc-ward')}
        />
        <ListRow
          divider
          icon="people"
          tone="success"
          title="Refer & grow"
          subtitle="Invite friends and family to join"
          onPress={() => goTo('/referral')}
        />
        {FEATURES.payItForward ? (
          <ListRow
            divider
            icon="heart-circle"
            tone="success"
            title="Pay It Forward"
            subtitle="Baskets for neighbours in need"
            onPress={() => goTo('/pay-it-forward')}
          />
        ) : null}
        {FEATURES.wardSkills ? (
          <ListRow
            divider
            icon="construct"
            tone="points"
            title="Ward Skills"
            subtitle="Book skilled neighbours, or offer your own"
            onPress={() => goTo('/skills')}
          />
        ) : null}
        {FEATURES.walkGroups ? (
          <ListRow
            divider
            icon="walk"
            tone="primary"
            title="Walk groups"
            subtitle="Morning and evening walks near you"
            onPress={() => goTo('/walk-groups')}
          />
        ) : null}
        {FEATURES.familyCircle ? (
          <ListRow
            divider
            icon="people"
            tone="primary"
            title="Family Health Circle"
            subtitle="See your family’s steps and cheer each other on"
            onPress={() => goTo('/family-circle')}
          />
        ) : null}
        {FEATURES.communityEvents ? (
          <ListRow
            divider
            icon="calendar"
            tone="info"
            title="Community events"
            subtitle="Free health camps, walks, yoga and talks"
            onPress={() => goTo('/events')}
          />
        ) : null}
        {FEATURES.communityChallenges ? (
          <ListRow
            divider
            icon="trophy"
            tone="warning"
            title="Community challenges"
            subtitle="Weekly and monthly goals, together"
            onPress={() => goTo('/challenges')}
          />
        ) : null}
        {FEATURES.elderCheckIn ? (
          <ListRow
            divider
            icon="heart-circle"
            tone="danger"
            title="Bhalo Achhen?"
            subtitle="Daily check-in for elders and family"
            onPress={() => goTo('/elder-checkin')}
          />
        ) : null}
        <ListRow
          divider
          icon="chatbubbles"
          tone="neutral"
          title="Chalega Circle"
          subtitle="Connect and walk together"
          trailing={<StatusPill label="Coming soon" />}
        />
      </Card>

      <SectionHeader title="Shopping" />
      <Card padded={false}>
        <ListRow
          icon="receipt"
          tone="neutral"
          title="My orders"
          subtitle="Track and review your orders"
          onPress={() => goTo('/customer-orders')}
        />
        <ListRow
          divider
          icon="basket"
          tone="primary"
          title="Community Market"
          subtitle="Produce grown by Kolkata residents"
          onPress={() => goTo('/community-market')}
        />
        {FEATURES.bazaarPrices ? (
          <ListRow
            divider
            icon="pricetags"
            tone="info"
            title="Bazaar prices"
            subtitle="Today’s fish and vegetable prices from neighbours"
            onPress={() => goTo('/bazaar-prices')}
          />
        ) : null}
        <ListRow
          divider
          icon="restaurant"
          tone="points"
          title="Home Kitchens"
          subtitle="Home-cooked food from your neighbourhood"
          onPress={() => goTo('/home-kitchens')}
        />
        <ListRow
          divider
          icon="bag-handle"
          tone="primary"
          title="Health Shop"
          subtitle="Everyday products for an active lifestyle"
          onPress={() => goTo('/shop')}
        />
      </Card>

      <SectionHeader title="Earn with Chalega" />
      <Card padded={false}>
        <ListRow
          icon="bicycle"
          tone="success"
          title="Delivery partner"
          subtitle="Deliver local orders and earn"
          onPress={() => goTo('/delivery-dashboard')}
        />
        <ListRow
          divider
          icon="business"
          tone="info"
          title="Partnerships"
          subtitle="Sponsor missions and community rewards"
          onPress={() => goTo('/partner')}
        />
      </Card>

      {isAdmin ? (
        <>
          <SectionHeader title="Admin" />
          <Card padded={false}>
            <ListRow
              icon="grid"
              tone="streak"
              title="Admin dashboard"
              subtitle="Orders, delivery operations and payouts"
              onPress={() => goTo('/admin')}
            />
            <ListRow
              divider
              icon="cash"
              tone="streak"
              title="Admin payouts"
              subtitle="Review and settle partner payouts"
              onPress={() => goTo('/admin-payouts')}
            />
          </Card>
        </>
      ) : null}

      <SectionHeader title="Account" />
      <Card padded={false}>
        {!guestMode ? (
          <ListRow
            icon="settings"
            tone="neutral"
            title="Profile settings"
            subtitle="Name, area and daily goal"
            onPress={() => goTo('/profile-settings')}
          />
        ) : null}
        {Platform.OS !== 'web' ? (
          <ListRow
            divider={!guestMode}
            icon="cloud-download"
            tone="neutral"
            title="Back up health data"
            subtitle="Save or restore what's kept on this phone"
            onPress={() => goTo('/health-backup')}
          />
        ) : null}
        <ListRow
          divider={!guestMode || Platform.OS !== 'web'}
          icon="shield-checkmark"
          tone="neutral"
          title="Privacy policy"
          subtitle="What we collect and why"
          onPress={() => goTo('/privacy')}
        />
        <ListRow
          divider
          icon="document-text"
          tone="neutral"
          title="Terms of use"
          onPress={() => goTo('/terms')}
        />
        <ListRow
          divider
          icon="help-buoy"
          tone="neutral"
          title="Help & support"
          subtitle="Order problems and contacting us"
          onPress={() => goTo('/help')}
        />
        {!guestMode && FEATURES.accountDeletion ? (
          <ListRow
            divider
            icon="trash"
            tone="neutral"
            title="Delete my account"
            subtitle="Remove your account and its data"
            onPress={() => goTo('/delete-account')}
          />
        ) : null}
        <ListRow
          divider
          icon="log-out"
          title={signingOut ? 'Signing out…' : 'Sign out'}
          destructive
          chevron={false}
          onPress={signingOut ? undefined : signOut}
        />
      </Card>

      <AppText variant="caption" tone="subtle" align="center" style={styles.footer}>
        Chalega Kolkata · Move people · Healthy communities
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
