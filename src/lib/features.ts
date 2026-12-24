/**
 * Feature switches.
 *
 * Features that need database tables which are not in the live Supabase
 * project yet stay switched off. Turn one on only after its migration has
 * been applied and checked:
 *
 * - wardSkills       → supabase/migrations/20261202090000_ward_skills.sql
 * - bazaarPrices     → supabase/migrations/20261202090100_community_features.sql
 * - elderCheckIn     → supabase/migrations/20261202090100_community_features.sql
 * - walkGroups       → supabase/migrations/20261202090100_community_features.sql
 * - remoteCatalog    → supabase/migrations/20261202100000_product_catalog.sql
 *                      (and create_chalega_order reading prices from it)
 * - foodDiary        → supabase/migrations/20261203130000_food_log_entries.sql
 * - familyCircle     → supabase/migrations/20261204100000_family_health_circle.sql
 * - communityChallenges → supabase/migrations/20261204120000_community_challenges.sql
 * - accountDeletion  → supabase/migrations/20261205090000_account_deletion.sql
 * - communityEvents  → supabase/migrations/20261204140000_community_events.sql
 *
 * While a switch is off, its entry points are hidden and its screens show a
 * "not available yet" state instead of calling the database.
 */
export const FEATURES = {
  /**
   * Buying and selling: Shop tab, products, checkout, orders, community
   * market, home kitchens, growers, Pay It Forward, delivery partner entry.
   * Off for the friends-and-family test, which covers health, walking and
   * community features only. Turn on with real products, prices and live
   * Razorpay keys. Admin screens stay available.
   */
  shopping: false,
  /**
   * While `shopping` is off: the Bazaar and product pages open so people can
   * browse and fill a basket. Checkout, the community market, home kitchens
   * and Pay It Forward show "coming soon" and a "tell me when it opens" list
   * (supabase/migrations/20261223090000_shop_waitlist.sql). No orders or payments.
   */
  shoppingPreview: true,
  wardSkills: true,
  bazaarPrices: true,
  elderCheckIn: true,
  walkGroups: true,
  /** Read products and prices from the database instead of the built-in list. */
  remoteCatalog: true,
  /** Pay It Forward board, beneficiaries and deliveries (20261202110000_pay_it_forward.sql). */
  payItForward: true,
  /**
   * Buy a Pay It Forward basket for a neighbour (20261203110000_pif_basket_gifts.sql).
   * A normal Chalega sale paid with Razorpay, not a donation, so no NGO is needed.
   * Off: the board says donations are received by a partner and recorded by admins.
   * Round-up and "give any amount" (real donations) would need a registered NGO.
   */
  payItForwardPayments: true,
  /**
   * Food diary: home foods and Open Food Facts barcode lookup
   * (20261203130000_food_log_entries.sql). Calories and macros only.
   */
  foodDiary: true,
  /**
   * Medicine reminders: a list kept on this phone (per signed-in user) and
   * local daily notifications. No server table. Hidden on app builds without
   * the expo-notifications native module.
   */
  medicineReminders: true,
  /**
   * Appointment and check-up reminders: kept on this phone, local
   * notifications. Same build requirement as medicineReminders.
   */
  careReminders: true,
  /** Sleep log and history, kept on this phone (no server table). */
  sleepLog: true,
  /** Mood trend (from the daily check-in) and a journal kept on this phone. */
  moodJournal: true,
  /** Medical history, allergies, vaccinations and prescriptions, kept on this phone (no server table). */
  medicalRecords: true,
  /**
   * Photos of medical documents, kept in the app's private folder. Needs a
   * build with expo-file-system and expo-image-picker; older builds show an
   * "update the app" message.
   */
  medicalDocuments: true,
  /**
   * Fingerprint / face / screen-lock lock for medical records, documents and
   * the journal. Needs a build with expo-local-authentication; older builds
   * hide the setting.
   */
  appLock: true,
  /**
   * "Today's plan" on the Health tab: suggestions from fixed rules
   * (src/lib/health/rules.ts) using data the app already has. No new tables.
   */
  dailyPlan: true,
  /** Family Health Circle (Milestone 7). Its migration is applied in production (2026-12-04). */
  familyCircle: true,
  /** Community challenges (Milestone 7). Its migration is applied in production (2026-12-04). */
  communityChallenges: true,
  /**
   * Fitness programmes (Milestone 7): fixed walking, strength and balance
   * plans. Progress is kept on the phone (AsyncStorage). No new tables.
   */
  fitnessProgrammes: true,
  /** Community health events (Milestone 7). Its migration is applied in production (2026-12-04). */
  communityEvents: true,
  /** "Delete my account" in More (Milestone 8). Its migration is applied in production (2026-12-04). */
  accountDeletion: true,
} as const;

export type FeatureName = keyof typeof FEATURES;

export const isFeatureOn = (name: FeatureName): boolean => FEATURES[name];

/** Screens that belong to `shopping`. While it is off, opening one goes to Home. */
export const SHOPPING_ROUTES: readonly string[] = [
  '/shop',
  '/product',
  '/checkout',
  '/order-confirmed',
  '/customer-orders',
  '/track-order',
  '/community-market',
  '/community-checkout',
  '/home-kitchens',
  '/home-kitchen',
  '/home-kitchen-sell',
  '/home-kitchen-orders',
  '/grower',
  '/pay-it-forward',
];

/** Screens that open in the shopping preview. */
export const SHOPPING_PREVIEW_ROUTES: readonly string[] = ['/shop', '/product'];

/** True when the Bazaar can be browsed: shopping is on, or the preview is. */
export const canBrowseShop = (): boolean => FEATURES.shopping || FEATURES.shoppingPreview;

export const isShoppingRoute = (pathname: string): boolean =>
  !FEATURES.shopping &&
  SHOPPING_ROUTES.includes(pathname) &&
  !(FEATURES.shoppingPreview && SHOPPING_PREVIEW_ROUTES.includes(pathname));
