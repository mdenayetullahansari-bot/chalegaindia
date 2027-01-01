# Release builds and the Play closed test

How to build the Android app for testers and for the public. Builds run on EAS (Expo's build service), from a computer with the project and `eas-cli` installed (`npm install -g eas-cli`, then `eas login`).

## Build profiles (`eas.json`)

| Profile | What it makes | Ads | Used for |
|---|---|---|---|
| `development` | APK with the dev client | Test ads | Your own phone while coding |
| `preview` | Release APK | **Google's test ads** | Sharing the app file directly with testers, without Play |
| `closed-test` | App bundle (.aab) | **Google's test ads** | Play closed test (12 testers, 14 days) |
| `production` | App bundle (.aab) | Real ads | Public release on Play |

The preview and closed-test builds show test ads so friends and family watching ads can't count as invalid traffic on the AdMob account. Points from ads still work, so testers can try the Rewards screen. The public release must be built again with `production`.

Both store profiles use the EAS `production` environment. Before the first build, check it holds `GOOGLE_SERVICES_JSON` (the Firebase file for push notifications): expo.dev → project → Environment variables. Version codes go up by one on every build (`autoIncrement`, stored on EAS).

## 1. Closed test

1. Build: `eas build --platform android --profile closed-test`
2. **First upload only:** Google requires the first .aab to be uploaded by hand. Download it from the build page, then Play Console → Test and release → Testing → Closed testing → Create track (or use "Closed testing - Alpha") → Create new release → upload.
3. Testers: add a Google Group or a list of email addresses to the track, and fill in the feedback email. Send them the opt-in link and the tester guide (Claude Doc "Chalega Kolkata: tester guide").
4. Wait for Google's review of the track before sending the link. Testers who open an unreviewed track see an error.
5. Later builds can be sent from the command line: `eas submit --platform android --profile closed-test` (needs a Google service account key, set up once in EAS: `eas credentials`).
6. Keep at least 12 testers opted in for 14 days in a row. Invite 15–20 so a few dropping out does not reset the count.

## 2. Before applying for production

- Fix what testers reported, and send fixed builds to the same track (the 14 days keep counting).
- Finish the items in `docs/production-readiness.md`: reviews, Data safety, background location declaration, **Health Connect declaration** (the app reads steps, `android.permission.health.READ_STEPS`; Play Console → App content has the Health apps and Health Connect forms), store listing, Supabase plan.
- Then Play Console → Dashboard → Apply for production. Google asks about the test, the testers' feedback and what changed.

## 3. Public release

1. Build: `eas build --platform android --profile production` (real ads).
2. Submit: `eas submit --platform android --profile production`. It goes to the production track as a **draft**, so nothing reaches people until you press "Start rollout" in Play Console.
3. Roll out to a small share first (for example 20%), watch for crashes in Play Console → Android vitals, then go to 100%.

## Checks on the release build

- Sign-in, sign-up and password reset emails arrive.
- Push notifications arrive (Firebase file present).
- Health Connect: steps permission screen opens, and its privacy policy link opens the app's policy.
- Delivery partner: the location explanation appears before Android's background location request.
- Payments: one real online payment of a small amount, then refund it in the Razorpay dashboard. Confirm the Supabase secrets `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` are live keys (`rzp_live_…`), not test keys.
- Medicine reminders arrive with the app closed.

## Over-the-air updates (EAS Update)

Changes to screens, text, colours and logic (JavaScript only) can reach installed apps without a new build. Each build profile listens on its own channel: `development`, `preview`, and `production` (the closed test uses `production` too).

**One-time setup, before the next build** (on the Windows PC, in the project folder):

```
npx.cmd expo install expo-updates
git add package.json package-lock.json
git commit -m "Add expo-updates"
git push
eas build --profile preview --platform android
```

Only builds made after this step can receive updates. `runtimeVersion` uses the `appVersion` policy: an update only reaches builds with the same `version` in app.json (now 1.0.0). When a change adds a native library, a permission or an app.json plugin, raise `version` (for example to 1.0.1) and make a new build; updates then go only to builds on that version. (The `fingerprint` policy failed in the EAS "Configure expo-updates" phase because google-services.json is not uploaded for preview builds.)

**Sending an update** (after `git pull`):

```
eas update --channel preview --message "Shop tab and Me grid"
```

Use `--channel production` for the closed test and the public app. The app checks when it opens, downloads in the background, and shows the new version the next time it is opened. Undo a bad update from expo.dev → project → Updates, or send a fixed one.
