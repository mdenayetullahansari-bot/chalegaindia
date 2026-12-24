// Must stay first: silences logs in release builds before anything runs.
import '@/lib/releaseLogging';
import '@/services/walkRecorder';
import '@/services/backgroundStepSync';

import React, {
  useEffect,
  useState,
} from 'react';

import {
  Tabs,
  Redirect,
  usePathname,
  useRouter,
} from 'expo-router';
import type { Href } from 'expo-router';

import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ActivityIndicator,
  AppState,
  Platform,
  View,
} from 'react-native';

import {
  Session,
} from '@supabase/supabase-js';

import {
  supabase,
} from '@/lib/supabase';

import {
  hydrateGuestMode,
  subscribeToGuestMode,
} from '@/lib/guest-session';

import { restoreAllReminders } from '@/lib/reminders';
import { touchPresence } from '@/services/presenceService';
import { listenForNotificationTaps, registerPushIfAllowed } from '@/lib/pushNotifications';
import { BRAND } from '@/lib/brand';
import { hydrateLanguage, useT } from '@/lib/i18n';
import { SeoHead } from '@/components/SeoHead';
import { hydrateNumerals } from '@/lib/i18n/numerals';
import { colors } from '@/ui/tokens';
import { canBrowseShop, isShoppingRoute } from '@/lib/features';

// A screen that crashes while drawing shows this instead of a blank screen.
export { CrashScreen as ErrorBoundary } from '@/components/CrashScreen';

// Make "/" always open Home, even when other routes are registered first.
export const unstable_settings = {
  initialRouteName: 'index',
};

function tabIcon(
  active: React.ComponentProps<typeof Ionicons>['name'],
  inactive: React.ComponentProps<typeof Ionicons>['name'],
) {
  return function TabIcon({ color, focused }: { color: string; focused: boolean }) {
    return <Ionicons name={focused ? active : inactive} size={23} color={color} />;
  };
}

/** Search and share tags in every page's HTML, then the app. */
export default function RootLayout() {
  return (
    <>
      <SeoHead />
      <AppLayout />
    </>
  );
}

function AppLayout() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();
  const t = useT();

  // Who's active (admin): ping on screen changes and when the app comes back.
  useEffect(() => {
    void touchPresence(pathname);
  }, [pathname]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void touchPresence(pathname);
    });
    return () => sub.remove();
  }, [pathname]);

  const [
    session,
    setSession,
  ] = useState<Session | null>(null);

  const [
    loading,
    setLoading,
  ] = useState(true);

  const [
    guestMode,
    setGuestMode,
  ] = useState(false);

  useEffect(() => {
    let mounted = true;

    const loadSession = async () => {
      const [
        {
          data,
          error,
        },
        isGuest,
      ] = await Promise.all([
        supabase.auth.getSession(),
        hydrateGuestMode(),
        hydrateLanguage(),
        hydrateNumerals(),
      ]);

      if (error) {
        console.log(
          'Supabase session error:',
          error.message
        );
      }

      if (data.session && !data.session.user.is_anonymous) {
        void registerPushIfAllowed();
      }

      if (mounted) {
        setSession(data.session);
        setGuestMode(isGuest);
        setLoading(false);
      }
    };

    loadSession();

    const {
      data: {
        subscription,
      },
    } =
      supabase.auth.onAuthStateChange(
        (
          event,
          newSession
        ) => {
          if (mounted) {
            setSession(newSession);
          }
          if (event === 'SIGNED_IN') {
            // Deferred: Supabase calls made inside this callback can deadlock.
            setTimeout(() => {
              void restoreAllReminders();
              if (newSession && !newSession.user.is_anonymous) {
                void registerPushIfAllowed();
              }
            }, 0);
          }
        }
      );

    const unsubscribeGuest =
      subscribeToGuestMode(
        setGuestMode
      );

    return () => {
      mounted = false;

      subscription.unsubscribe();
      unsubscribeGuest();
    };
  }, []);

  // Tapping an order notification opens that order.
  useEffect(
    () => listenForNotificationTaps((url) => router.push(url as Href)),
    [router],
  );

  if (loading) {
    return (
      <View
        style={
          styles.loadingContainer
        }
      >
        <ActivityIndicator
          size="large"
          color={BRAND.teal}
        />
      </View>
    );
  }

  const isDeliveryRoute =
    pathname === '/delivery-dashboard' ||
    pathname === '/delivery-partner';

  // The privacy policy and terms must be readable before signing up, and on
  // the website for the app stores.
  const isLegalRoute = pathname === '/privacy' || pathname === '/terms';
  // Invite links must show who invited you and keep the code, before sign-up.
  const isInviteRoute = pathname === '/invite';
  // The public About page is what visitors and search engines see first on the website.
  const isAboutRoute = pathname === '/about';

  if (!session && !guestMode && pathname === '/' && Platform.OS === 'web') {
    return <Redirect href="/about" />;
  }

  if (
    !session &&
    !guestMode &&
    !isDeliveryRoute &&
    !isLegalRoute &&
    !isInviteRoute &&
    !isAboutRoute &&
    pathname !== '/auth' &&
    pathname !== '/reset-password'
  ) {
    return (
      <Redirect
        href="/auth"
      />
    );
  }

  if (
    !session &&
    !guestMode &&
    !isDeliveryRoute &&
    pathname === '/auth'
  ) {
    return (
      <Tabs
        screenOptions={{
          headerShown: false,

          tabBarStyle: {
            display: 'none',
          },
        }}
      >
        <Tabs.Screen
          name="auth"
          options={{
            href: null,

          tabBarItemStyle: { display: 'none' },}}
        />
      </Tabs>
    );
  }

  // Shopping is switched off for the test: send old links and notification
  // taps for shop screens to Home.
  if (isShoppingRoute(pathname)) {
    return <Redirect href="/" />;
  }

  const isMainTab =
    pathname === '/' ||
    pathname === '/walking' ||
    pathname === '/explore' ||
    pathname === '/shop' ||
    pathname === '/more';

  return (
    <Tabs
      screenOptions={{
        headerShown: false,

        tabBarActiveTintColor:
          colors.tabActive,

        tabBarInactiveTintColor:
          colors.tabInactive,

        tabBarStyle: isMainTab
          ? {
              height:
                60 +
                insets.bottom,

              paddingTop: 6,

              paddingBottom:
                Math.max(
                  8,
                  insets.bottom
                ),

              backgroundColor:
                colors.tabBar,

              borderTopColor:
                colors.tabBarBorder,

              elevation: 0,
            }
          : {
              display: 'none',
            },

        tabBarLabelStyle: {
          // Six tabs share the width when the Bazaar is open; keep labels on one line.
          fontSize: canBrowseShop() ? 11 : 12,
          fontWeight: '600',
          marginTop: 2,
        },

        sceneStyle: {
          backgroundColor:
            colors.background,
        },

        tabBarHideOnKeyboard:
          true,

        // Hide every route from the tab bar by default. Any file in
        // src/app becomes a route, so stray files must not become tabs.
        // The five main tabs opt back in below.
        tabBarItemStyle: {
          display: 'none',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t.tabs.today,

          tabBarIcon: tabIcon('sunny', 'sunny-outline'),
          tabBarItemStyle: { display: 'flex' },
        }}
      />

      <Tabs.Screen
        name="walking"
        options={{
          title: t.tabs.walk,

          tabBarIcon: tabIcon('walk', 'walk-outline'),
          tabBarItemStyle: { display: 'flex' },
        }}
      />

      <Tabs.Screen
        name="para"
        options={{
          title: t.tabs.para,

          tabBarIcon: tabIcon('home', 'home-outline'),
          tabBarItemStyle: { display: 'flex' },
        }}
      />

      <Tabs.Screen
        name="explore"
        options={{
          title: t.tabs.health,

          tabBarIcon: tabIcon('heart', 'heart-outline'),
          tabBarItemStyle: { display: 'flex' },
        }}
      />

      <Tabs.Screen
        name="shop"
        options={{
          title: t.tabs.shop,
          href: canBrowseShop() ? undefined : null,

          // Its own tab whenever the Bazaar can be browsed (also in the preview).
          tabBarIcon: tabIcon('bag-handle', 'bag-handle-outline'),
          tabBarItemStyle: { display: canBrowseShop() ? 'flex' : 'none' },
        }}
      />

      <Tabs.Screen
        name="more"
        options={{
          title: t.tabs.me,

          tabBarIcon: tabIcon('person', 'person-outline'),
          tabBarItemStyle: { display: 'flex' },
        }}
      />

      <Tabs.Screen
        name="competitions"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="profile"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="profile-settings"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="rewards"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="points-activity"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="missions"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="product"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="checkout"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="order-confirmed"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="track-order"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="orders"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="customer-orders"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="health-topic"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="daily-health-checkin"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="entally"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="auth"
        options={{
          href: null,

        }}
      />

      <Tabs.Screen
        name="reset-password"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },
        }}
      />


      <Tabs.Screen
        name="delivery-partner"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="delivery-dashboard"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="admin-payouts"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="kmc-ward"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />
      <Tabs.Screen
        name="admin-business"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="admin-community"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="admin-customers"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="admin-delivery-partners"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="admin-orders"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="admin-partner-applications"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="admin-competitions"
        options={{
          href: null,
          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="admin"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="community-checkout"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="community-market"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="garden"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="grower"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="partner"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

      <Tabs.Screen
        name="referral"
        options={{
          href: null,

          tabBarItemStyle: { display: 'none' },}}
      />

    </Tabs>
  );
}

const styles = {
  loadingContainer: {
    flex: 1,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    backgroundColor: BRAND.midnight,
  },
};
