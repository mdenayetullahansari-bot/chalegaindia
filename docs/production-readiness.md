# Production readiness (Milestone 8)

Audit of the app on 2026-12-04, at `main` c6de91e. Each item says what was
found, why it matters, and what fixes it. Items are in the order to fix them.

## Already in good shape

- **No secrets in the app.** No service-role key, Razorpay live key or other secret in `src/` or `app.json`. The app uses only the Supabase publishable key.
- **Health features from Milestones 6–7:** new tables have RLS on with direct access revoked, and their functions are `SECURITY DEFINER` with `search_path = ''`. Each was tested in PGlite before release.
- **Permission messages** for camera, photos, location and Face ID are set in `app.json`, and the microphone is blocked.
- **Phone-only health data** (sleep, mood, records, documents, fitness) is stored per account, and each screen says it stays on the phone.

## Must fix before a store release

1. **Delete my account.**
   - Google Play and the App Store both require an in-app way to delete the account and its data. Play also requires a web link for deletion requests. The app has neither.
   - Some rows must be kept for tax and payment records (orders, payments), so this needs a design: delete or anonymise personal data, keep financial records without the person's details.
   - First step: run check 7 in `supabase/checks/security_audit.sql` to see which tables link to accounts.
   - **Built:** `supabase/migrations/20261205090000_account_deletion.sql` (`delete_my_account()`) and the "Delete my account" screen, migration applied in production on 2026-12-04 and switched on. Web link for Play's deletion requests: the privacy policy's "Your choices and rights" section (email).
2. **Privacy policy and terms.**
   - The app has no privacy policy or terms, and both stores require a privacy policy URL.
   - The app handles health data, location (including background location for delivery partners), camera and photos, and ads, so the policy must cover each. It also has to match the Play Data safety form and the App Store privacy labels.
   - Fix: write the policy and terms, host them (the Vercel site can serve them), and link them from More and the sign-up screen.
   - **Done:** `src/lib/legal.ts`, shown at `/privacy` and `/terms` in the app and on the website. Still needed: fill in `LEGAL_CONTACT` (who runs the app and a contact email), and ideally a lawyer's review.
3. **Database security check.**
   - Older tables (shop, orders, delivery, kitchens, competitions) were built before these rules.
   - Run `supabase/checks/security_audit.sql`, one query at a time, and also Supabase → Advisors → Security. Fix anything they report.
   - **Checks 1–7 passed in production on 2026-12-08:**
     - Every table in `public`, `storage` and `graphql_public` has RLS on.
     - The only policies open to everyone are read-only `SELECT`s on public map reference data: `assembly_constituencies`, `assembly_legacy_ward_references`, `kmc_boundary_versions` and `kmc_ward_geometry_sources`.
     - Every `SECURITY DEFINER` function in `public` has a fixed `search_path`, and `anon` can run none of them.
     - Every view in `public` is `security_invoker`.
     - No storage bucket is public.
     - Nothing blocks deleting an account (check 7).
   - Same day: `update_order_status` now refuses to change a cancelled order (`20261208090000_order_status_cancelled_guard.sql`, applied and checked live).
   - **Supabase Advisors run on 2026-12-11 (security and performance):** nothing that lets one person reach another's data. Details below, under "Supabase Advisors, 2026-12-11".
4. **Background location disclosure.**
   - Delivery partners are asked for background location with no explanation screen first (`src/services/deliveryLocation.ts`).
   - Google Play requires a prominent in-app disclosure before that request, plus a declaration form with a video.
   - Fix: add a short screen saying what is collected, when, and why, with "Continue" and "Not now", before calling `requestBackgroundPermissionsAsync`.
   - **Done:** `src/components/LocationDisclosure.tsx`, shown before any delivery location request until accepted. Still to do: the Play Console location declaration and its video.

## Should fix soon after

5. **Crash screen.**
   - A crash while drawing a screen shows a blank or red screen, because there is no error boundary.
   - Fix: add expo-router's `ErrorBoundary` export to `src/app/_layout.tsx` with a "Try again" button.
   - **Done:** `src/components/CrashScreen.tsx`, with "Try again" and "Go to Home".
   - Remote crash reporting (for example Sentry's free tier) is a separate decision, because it sends device data to a third party.
6. **Type check in CI.** Added in this change (`.github/workflows/typecheck.yml`). It runs `tsc` on every pull request.
7. **Ads in a health app.**
   - Rewarded ads (`src/app/rewards.tsx`) request personalised ads by default.
   - Fix: ask for non-personalised ads only (`requestNonPersonalizedAdsOnly: true`), keep ads off health screens, and declare advertising in the Data safety form.
   - **Done:** non-personalised ads only (`src/lib/rewardedAds.ts`). Still to do: the Data safety form. Answers are drafted in `docs/play-data-safety.md`.
   - Under India's DPDP Act, ads that use personal data need the person's consent.
8. **Phone-only health data is lost on uninstall or a new phone.** Done: More → Back up health data saves a JSON file to a folder the person picks and restores it on a new phone (`src/app/health-backup.tsx`). It is not encrypted, which the screen says. Document photos and app lock are not included.
9. **Features still switched off.** Done: every flag in `src/lib/features.ts` is now on, each after its migration was applied and tested live.
   - `wardSkills`, `bazaarPrices`, `elderCheckIn`, `walkGroups`, `remoteCatalog`, `payItForward`, `payItForwardPayments`
10. **Clinical review.** A clinician should review:
    - the health education topics (`src/lib/health/education.ts`)
    - the daily plan thresholds (`src/lib/health/rules.ts`)
    - the fitness programmes (`src/lib/fitness/programmes.ts`), ideally also with a physiotherapist

## Tidy-ups

11. **Lint:**
    - 10 errors, all unescaped `'` inside text: cosmetic, the app works.
    - 59 warnings.
    - Run with `npx expo lint`.
    - **Done:** ESLint is now a dev dependency (`eslint.config.js`) and runs in CI. All 10 errors were in `src/legacy/`, old copies nothing imports, which are now excluded.
    - **Done (2026-12-08, #151–#154):** `src` now has 0 errors and 0 warnings. Unused code was removed. Intentional hook dependency lists and lazy native `require()` calls each carry an `eslint-disable-next-line` comment saying why.
12. **Logging:** 146 `console.log` calls. Some print error objects that can include personal details. Remove them from release builds, for example with `babel-plugin-transform-remove-console`.
    - **Done:** `src/lib/releaseLogging.ts` silences `log`, `info`, `debug` and `warn` in release builds. `console.error` stays on.
13. **Exact alarms:**
    - Android 14 turns `SCHEDULE_EXACT_ALARM` off by default.
    - Check that medicine and appointment reminders still arrive when it is off.
    - Explain the permission in the Play listing.
    - **Checked:** when the permission is off, expo-notifications falls back to an inexact alarm (`ExpoSchedulingDelegate.setupAlarm`), so reminders still arrive, sometimes a few minutes late. The Medicines screen already tells people how to turn on "Alarms & reminders". No code change needed. The app uses `SCHEDULE_EXACT_ALARM`, which the user grants, not the restricted `USE_EXACT_ALARM`.
14. **Supabase plan.**
    - The project is on the free plan: it pauses after a week with no activity, and has limited backups.
    - Before real users rely on stored data, decide on backups. Paid plans include daily backups.
    - Also check Auth settings: leaked-password protection, rate limits and email confirmation.

## Order of work

1. Run the database check (item 3) and send back the results.
2. Privacy policy and terms pages, linked in the app (item 2).
3. Delete my account (item 1), designed after check 7's results.
4. Background location disclosure (item 4) and the crash screen (item 5).
5. Ads, logging, alarms and lint (items 7, 11–13).

## Status on 2026-12-11

### Shipped to `main` since the audit

- Bengali and Hindi across the whole app (#145–#150), with a review sheet of 1,349 strings for a native speaker (safety, health and legal text marked).
- Bengali numerals as a choice in More → Language (#158), now also on the orders screen and the story card. Order numbers, codes, phone numbers and anything `selectable` keep 0–9.
- Festival calendar: a Home card from two weeks before each festival, and More → Festivals (#158). Dates for 2027 come from the West Bengal holiday notification of 3 December 2026; add 2028's each December in `src/lib/festivals.ts`.
- Heritage walks: four self-guided trails, no location and no points (#158).

### Waiting on a person before a store release

1. **Who runs the app and who answers complaints.** **Done (2026-12-11, #161):** operator and Grievance Officer are Enayet Ansari (`LEGAL_CONTACT` in `src/lib/legal.ts`).
2. **A lawyer** checks the policy and terms, the Grievance Officer duties, and the Bengali and Hindi translations (review sheet, "Legal (lawyer)" tab). Then set `LEGAL_TRANSLATIONS_APPROVED = true`.
3. **Native speakers** check the Bengali and Hindi in the review sheet, starting with rows marked safety, clinician or fact check.
4. **A clinician** reviews item 10's files.
5. **Play Console:** the background-location declaration and video (item 4), and the Data safety form (item 7).
6. **Supabase:** the plan, backups and Auth settings (item 14). Leaked-password protection needs the Pro plan. (Advisors are done: see below.)

### Also needed before a public launch

The list above is what the audit found in the code. A launch also needs these:

1. **Test on real phones.** Make a release build and use every screen on an ordinary Android phone: in Bengali, on slow mobile data, with location and notifications on. Type checks and database tests cannot find layout bugs, permission problems or crashes on a device.
2. **Closed test on Google Play.** A personal developer account created after 13 November 2023 must run a closed test with at least 12 testers who stay opted in for 14 days in a row before it can apply for production. Reviewers also look at whether testers used the app. Organization accounts are exempt. This can double as step 1: friends and family in two or three wards.
3. **Store listing:** screenshots, English and Bengali descriptions, feature graphic, the content rating questionnaire, target audience, and the other App content declarations (expect questions about the health features).
4. **Payments.** If the shop or pay-it-forward takes real money: confirm the live payment keys are set, then make one small real payment and refund it, end to end.
5. **People to run it.** Someone answers grievance emails on time, processes orders, and moderates posts in walk groups, bazaar prices and skills.
6. **Crash reporting.** Decide whether to add a remote crash reporter (for example Sentry). Without one, crashes on people's phones go unseen; with one, device data goes to a third party, which the privacy policy and Data safety form must then say.

How to build and run the closed test: `docs/release-build.md`.

Suggested order: soft launch to the closed test in two or three wards, fix what comes up, then open to everyone.

### Built and waiting for their season (draft pull requests)

- **Wet streets** (#159): migration, 42 database tests, screen; switched off. Review in January, apply in February, live by early May before the monsoon (normal onset in Kolkata 11 June).
- **Pujo Parikrama** (#160): migration, 44 database tests, screen and admin screen; switched off. Settle its open questions by June, apply in July, dry run at Janmashtami (25 August), live 5–9 October 2027.
- Both migrations run on plain PostgreSQL with Supabase stand-ins (`supabase/tests/`) and must not be run on the live project until reviewed.

### Designed, not built

- **Para Adda board**: a moderated ward noticeboard, after launch and after the Grievance Officer is named. Design: "Para Adda board: design" (Claude Doc).

## Supabase Advisors, 2026-12-11

Run against the live project (read only). Security: 230 findings in 4 kinds, all read. Performance: 91 findings in 5 kinds.

| Finding | Count | Verdict |
| --- | --- | --- |
| RLS on, no policy | 28 tables | By design: these tables are reached only through `SECURITY DEFINER` functions, so no direct access is the intended result. |
| Signed-in users can run `SECURITY DEFINER` functions | 146 functions | By design: they are the app's API. The 12 that look internal or staff-only (delivery batching, payouts, settlement, order status, kitchen reviews, mission and check-in rewards) were checked in the live database: each starts by refusing anyone who is not an order manager or admin, or works only on the caller's own rows. |
| Policies that also apply to guests (anonymous sign-ins) | 55 tables | Expected: guests are signed in anonymously. Every policy listed limits rows to the person's own, or is read-only reference data (wards, missions, rewards, products). `cron.job` tables are Supabase's own. |
| Leaked-password protection off | 1 | Turn on when the project moves to the Pro plan (it isn't offered on Free): Authentication → Providers → Email. |
| `auth.uid()` re-evaluated per row in 9 policies | 9 | Performance only; matters at scale. Fix by writing `(select auth.uid())` in those policies (home kitchens, kitchen items and orders, ward prize distributions, garden certificates and lessons, competition participants). |
| Foreign keys without an index | 7 | Performance only; add indexes when those tables grow (events, kitchen items and orders, ward competition winners and prize distributions). |
| Duplicate index on `chalega_delivery_payouts` | 1 | `idx_delivery_payouts_partner` duplicates `idx_delivery_payouts_partner_status`; drop one. |
| Unused indexes | 69 | Normal with little traffic so far; revisit after launch, don't drop now. |
| More than one permissive policy per action | 5 tables | Performance only; fine at this size. |

None of the performance items affects correctness; a single migration can fix the first three when traffic grows.
