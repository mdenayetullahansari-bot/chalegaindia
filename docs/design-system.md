# Chalega Kolkata — Design System

All UI code imports from `@/ui` (`src/ui/`). Screens should not hard-code
colours, font sizes or spacing.

## Direction

A "Kolkata evening" palette: deep midnight for hero moments, warm paper for
everyday reading, and one action colour (teal). Colour always carries meaning:

| Colour | Means | Token |
|---|---|---|
| Teal | Action, progress, primary | `colors.primary` (light) / `palette.tealBright` (on dark) |
| Orange | Chalega Points and rewards | `colors.points` |
| Yellow | Streaks and competitions | `colors.streak` |
| Green | Success, completion, growing | `colors.success` |
| Red | Errors and destructive actions only | `colors.danger` |
| Blue | Water and information | `colors.info` |

The bright brand teal `#00D1A7` is too light for text on white. Use it only on
the midnight surface or as a fill. Body text pairs meet WCAG AA.

## Tokens (`src/ui/tokens.ts`)

- **Spacing:** 4-point scale (`space.xs`=4 … `space.huge`=48). Screen gutter is 20.
- **Radii:** `sm` 8, `md` 12 (buttons, icons), `lg` 16 (cards), `xl` 22 (hero), `pill`.
- **Type:** system font. `display`, `title`, `heading`, `subheading`, `body`,
  `bodyStrong`, `caption`, `overline`, `metric`, `metricSm`.
- **Elevation:** hairline border plus a very soft shadow (`elevation.card`).
  Shadows are kept light because they are costly on low-end Android.
- **Touch:** 48dp minimum target (`touch.min`).

## Components

| Component | Use |
|---|---|
| `Screen` | Safe area, paper background, centred column, pull-to-refresh, fixed `header`/`footer` slots |
| `PageTitle` | Large title at the top of each main tab |
| `ScreenHeader` | Back button and title for secondary screens; falls back to a route when there's no history |
| `AppText` | All text: `variant` + `tone` |
| `Button` | `primary` / `secondary` / `ghost` / `danger` / `onDark`, with `loading` and `disabled` states |
| `Card` | The only surface. Becomes pressable when given `onPress` |
| `ListRow` | Menu and settings rows inside `<Card padded={false}>`, with `divider` between rows |
| `IconBadge` | Ionicon on a tinted square. The only icon treatment |
| `Stat`, `Tile` | Metric tiles and quick-action tiles |
| `StatusPill` | Order, payment and reward states (`success`, `warning`, `danger`, `info`, `neutral`) |
| `ProgressBar`, `SegmentedProgress` | Continuous and discrete progress, both accessible |
| `SectionHeader` | Section title with an optional "see all" link |
| `LoadingState`, `Skeleton` | Loading |
| `EmptyState` | Empty lists; always offers the next action |
| `ErrorState` | Full or `compact` error with retry; never implies success |
| `TextField` | Labelled input with focus, hint and error states |
| `QuantityStepper` | − / count / + with a trash icon at 1 when 0 is allowed |
| `RadioOption` | Selectable card for delivery and payment choices |
| `Timeline` | Vertical status steps; the caller sets each step's state from server data |

## Rules

1. Nothing looks tappable unless it does something. Features that aren't
   built yet show a `Coming soon` pill and are not pressable.
2. Never show invented numbers. If data isn't available, show a loading,
   empty or error state.
3. Icons are Ionicons only (outline when inactive, filled when active). No
   emoji as UI icons.
4. Secondary screens use `ScreenHeader`; main tabs use `PageTitle`.
5. Payment and order states display only what the server reports.

## Migration status

| Screen | Status |
|---|---|
| Tab bar (`_layout.tsx`) | Done. Non-tab routes are hidden by default; `/` always opens Home |
| Home (`index.tsx`) | Done |
| More (`more.tsx`) | Done |
| Walk (`walking.tsx`) | Done. Fake seed data replaced by real `daily_steps` history; goal saved to profile |
| Shop (`shop.tsx`) incl. cart view | Done, rebuilt as the Bazaar (see below). Cart, checkout hand-off and delivery-fee logic unchanged |
| Product (`product.tsx`) | Done. Shows real availability; add is disabled when unavailable |
| Checkout (`checkout.tsx`) | Done. Only the visual part changed: lines 25–811 (order, Razorpay, verification, recovery) are byte-identical to the backup. Adds inline field errors |
| Health tab (`explore.tsx`) | Done. Score model unchanged; load-state flag added; safe-area fixed; "not a medical assessment" note added |
| Daily check-in (`daily-health-checkin.tsx`) | Done. Load, score, save and reward logic unchanged; load-failure banner added; submit disabled until all 4 answered |
| Health topic (`health-topic.tsx`) | Done. Tip content unchanged; "done" status now read from `daily_health_checkins` (old local cache was never written) |
| Missions (`missions.tsx`) | Done. Load, sync and reward RPC logic unchanged; `loadError` flag added (no more hard-coded fallback list on failure) |
| Rewards (`rewards.tsx`) | Done. Wallet, redemption and rewarded-ad logic unchanged; `loadError` flag added; all "Earn" tiles now navigate |
| Points activity (`points-activity.tsx`) | Done. `loadError` flag added so failures no longer show "No activity yet" |
| Order confirmed (`order-confirmed.tsx`) | Done. Verification logic byte-identical to backup |
| My orders (`customer-orders.tsx`) | Done. Status, payment and cancel rules copied unchanged; only a `loadError` flag added so failures no longer show "No orders yet" |
| Track order (`track-order.tsx`) | Done. Status mapping unchanged; `loadError` flag added so failures no longer show "Order not found" |
| Community checkout (`community-checkout.tsx`) | Done. Order logic (lines after the imports, through `placeOrder`) byte-identical to backup; quantity stepper capped at stock; "No listing selected" state |
| GardenVerse: My Garden, Learn & Grow, 6 lessons, lesson complete, certificate | Done. Lessons share `src/components/garden/LessonScreen.tsx`; lesson text kept word-for-word in each route file; catalogue in `lessonCatalog.ts`. Same RPCs and slugs. Load/complete failures now visible; Remove plant works on web; certificate no longer shows a hard-coded year |
| Community Market (`community-market.tsx`) | Done. Same query; adds search, category filter and a load-error state |
| Grower (`grower.tsx`) | Done. Listing, restock, pause and delete logic unchanged (incl. uncommitted restock flow); load-error flag; Remove now asks for confirmation; signed-out view has a sign-in button |
| Home Kitchens (`home-kitchens.tsx`, `home-kitchen-orders.tsx`) | Done. Same service calls; load-error states added |
| Home Kitchen page (`home-kitchen.tsx`) | Done. Load/pricing/order logic byte-identical; order form is now its own view instead of the bottom of the menu |
| Home Kitchen seller dashboard (`home-kitchen-sell.tsx`) | Done. All seller logic byte-identical; same order-status calls |
| Auth (`auth.tsx`) | Done. Sign-in/sign-up/guest/deep-link/referral logic byte-identical to backup; tab switch; password show/hide |
| Reset password (`reset-password.tsx`) | Done. Recovery logic byte-identical to backup; developer note removed from user copy |
| Profile (`profile.tsx`) | Done. Steps and streak now read from `daily_steps` (same as Home/Walk) instead of the local cache; default goal 4,000; load-error state; removed unlaunched "2% Shop Credit" promo |
| Profile settings (`profile-settings.tsx`) | Done. Same validation and save; messages also shown on screen (web had none); default goal 4,000 |
| KMC ward (`kmc-ward.tsx`) | Done. Location and ward-assignment logic byte-identical to backup |
| Referral (`referral.tsx`) | Done. Code/summary/share logic unchanged apart from a load-error flag; code is selectable for copying |

**Ward numbers:** `profiles.ward_id` points at `kmc_wards.ward_id` (the table key); the official number is `kmc_wards.ward_number`. The foundation migration seeds both as 1–209 and no later migration changes either, so they are equal today. Profile now looks up `ward_number` (falling back to `ward_id`). `competitions.tsx` and `admin-competitions.tsx` still print `ward_id` as the ward number. That is correct while the two stay equal, but the leaderboard RPC only returns `ward_id`, so fixing it properly is a backend change.
| Delivery partner sign-up (`delivery-partner.tsx`) | Done. Same validation and apply call; errors shown inline; on web, goes to the dashboard after applying (the native Done alert does that on phones) |
| Delivery dashboard (`delivery-dashboard.tsx`) | Done. Login, availability/GPS, accept/reject, batch offers, pickup→delivered and COD collection logic unchanged; load-error flag added |
| Admin screens (hub, business, customers, orders, partner applications, community, home kitchens, competitions, delivery partners, payouts) | Done: shared `src/components/admin` parts; error states instead of silent failures; confirm/prompt dialogs work on native and web |

Backups of every replaced screen are in `src/app-backups/ui-redesign-20261129/`.

## New health features

Reached from **Health → Wellness tools**. All four follow the same rules: no invented data, no medical claims, and a plain-language safety note.

| Screen | What it does | Data |
|---|---|---|
| Your week (`health-history.tsx`) | 7-day view of steps (bar chart, goal days), mood, sleep and water from check-ins; average Health Score; one gentle suggestion based on the user's own logs | Read-only: `daily_health_checkins`, `daily_steps`, `profiles.daily_step_goal` |
| Breathe (`breathing.tsx`) | Guided breathing with an animated circle. Calm (in 4 / out 6) or Box (4-4-4-4), 1, 3 or 5 minutes. Announces phases for screen readers; stops when you leave the screen | On-device only |
| Stretch break (`stretch-break.tsx`) | Timed routine of six gentle seated/standing moves (about 3 min) with skip and stop | On-device only |
| BMI check (`bmi.tsx`) | BMI with Asian cut-offs (healthy 18.5–22.9, overweight 23–24.9, obesity ≥25), healthy weight range for the user's height, optional waist check using Indian thresholds (80 cm women, 90 cm men) | On-device only, never stored |

Typed routes: `.expo/types/router.d.ts` is generated by `expo start`; it regenerates automatically and includes these routes.

## Bazaar shopping experience

`shop.tsx` and `product.tsx` use shared pieces in `src/components/shop/`:

- **Today at the bazaar**: a dark hero rail of products whose catalogue flag `featuredToday` is set.
- **Ready baskets** (`BASKETS` in `shopData.ts`): editorial groupings of real catalogue items. Totals are always computed from current prices; unavailable items are dropped and a basket disappears if none are left. "Add basket" adds each line through `addToCart` in `src/lib/cart.ts`.
- **Shop by aisle**: emoji tiles with live item counts; aisle chips and sort (featured, price, A–Z) above a two-column product grid.
- **Favourites and recently viewed**: stored only on the device (`src/lib/shopPrefs.ts`, keys `chalega_shop_favourites` and `chalega_shop_recently_viewed`). Not account data.
- **Cart**: free-delivery meter, "Unlock free delivery" suggestions (cheapest items that cover the gap on their own), "Goes well with" from the same aisles, and the real fee tiers. `DELIVERY_TIERS` mirrors `getDeliveryFee` in `checkout.tsx`; keep them in sync.
- **Product page**: favourite, aisle-tinted hero, in-cart count, baskets containing the item, fee tiers and "More from this aisle".

No ratings, discounts, stock counts or "popular" labels are shown, because the catalogue has no such data.

## Redesign: remaining screens (December 2026)

| Screen | Status |
|---|---|
| Competitions (`competitions.tsx`) | Done. Lines with the load, join, result-submission and leaderboard logic are byte-identical to before; only the UI after them was rebuilt. Uses `ScreenHeader` (back goes to where the user came from, as before) |
| Partner (`partner.tsx`) | Done. Same required fields and `submitMyPartnerApplication` call; inline field errors; success shown on screen (the old native-only alert did nothing on web) |
| Entally (`entally.tsx`) | Done. Not linked from anywhere in the app. Cards without a destination now show "Coming soon" instead of looking tappable |

## "Aaj Kolkata" morning card

`src/components/home/AajKolkataCard.tsx` on Home, under the walk hero. Weather from Open-Meteo (`src/lib/weather.ts`): free, no API key, the request contains only Kolkata's fixed coordinates, cached for 30 minutes. Shows temperature, feels-like and humidity; the most comfortable hour to walk (coolest feel, low rain chance, 5 am–9 pm today or tomorrow morning); a heat warning at feels-like 40°C or more; a rain warning when rain is likely in the next 3 hours; and a short original Bengali thought for the day. If the weather service can't be reached, the card still shows the date and the thought.

## Features behind switches

`src/lib/features.ts` holds switches for features whose database tables are not in the live project yet. While a switch is off, its entry points (Home, More, Admin hub) are hidden and its screens show `FeatureUnavailable` instead of calling the database. Turn a switch on only after its migration has been applied and checked.

| Switch | Screens | Migration |
|---|---|---|
| `wardSkills` | `skills`, `skill-provider`, `skill-register`, `skill-requests`, `admin-skills` | `20261202090000_ward_skills.sql` |
| `bazaarPrices` | `bazaar-prices` | `20261202090100_community_features.sql` |
| `elderCheckIn` | `elder-checkin` | `20261202090100_community_features.sql` |
| `walkGroups` | `walk-groups`, `admin-walk-groups` | `20261202090100_community_features.sql` |

Both migrations follow the same model: RLS on every table, no client table grants except seeded reference lists, and all reads and writes through `SECURITY DEFINER` functions with `set search_path = ''` that check `auth.uid()`. Guests (anonymous users) cannot submit, book or create.

- **Ward Skills:** provider phone and customer phone/area are returned to the other side only after the provider accepts. Version 1 holds no money (pay after the job), has no photos (needs a photo-picker module and a storage bucket) and no notifications.
- **Bazaar prices:** shows the median of today's reports per item (Kolkata date), with yesterday's for comparison; per-item min/max bounds reject typos; reporters are never shown.
- **Elder check-in:** elder taps once a day; family follow with a 6-character code. No push alerts yet (no notification module in the app), so family members open the screen to see the status.
- **Walk groups:** every group is approved by an admin before it is listed; women-only groups are enforced against `profiles.gender = 'women'`.
