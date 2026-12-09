# Chalega Kolkata

A walking and health app for Kolkata. People walk to earn Chalega Points,
join ward competitions and community activities, track their health, and
shop from local growers, home kitchens and the Chalega shop. The app is in
English, Bengali and Hindi.

- Android app and web app, built with **Expo SDK 54** (React Native 0.81,
  expo-router 6). Read the versioned docs at
  https://docs.expo.dev/versions/v54.0.0/ before changing code.
- Backend: **Supabase** (Postgres with row level security, Auth, Storage,
  Edge Functions).
- Web: deployed to Vercel from `main` (https://chalegaindia.vercel.app).

## Layout

| Path | What is there |
|---|---|
| `src/app/` | Screens (file-based routing). The tabs are HOME, WALK, HEALTH, SHOP and MORE. |
| `src/ui/` | Design system: every screen imports colours, type and spacing from `@/ui` (see `docs/design-system.md`). |
| `src/lib/i18n/` | Text in `en.ts`, `bn.ts` and `hi.ts`. `en.ts` defines the shape and the other two must match it. |
| `src/lib/`, `src/services/` | App logic and Supabase calls. |
| `modules/network-recovery/` | Small native Android module that drops dead network connections. |
| `supabase/migrations/` | Database changes, in order. |
| `supabase/functions/` | Edge Functions (Razorpay orders and verification, ad rewards, competition results). |
| `supabase/checks/` | Read-only SQL checks to run in the Supabase SQL editor, such as `security_audit.sql`. |
| `docs/` | Production readiness checklist, Play Data safety answers, design system. |

## Develop

Use npm (`package-lock.json`). On Windows use `npm.cmd` and `npx.cmd`.

```bash
npm install
npx expo start          # phone (development build) or web
npx expo start --web    # web only
```

Before finishing a change, run both checks. CI runs them on every pull
request (`.github/workflows/typecheck.yml`):

```bash
npx tsc --noEmit --pretty false
npx expo lint
```

## Rules for changes

- **No secrets in the app.** The app holds only the Supabase URL and the
  publishable key. The service-role key, Razorpay secret and other secrets
  live only in Supabase Edge Function secrets.
- **Every new table** in an exposed schema has row level security on.
  Functions are `SECURITY INVOKER` unless there is a written reason for
  `SECURITY DEFINER`, and then they set a fixed `search_path`.
- **Migrations are not applied automatically.** Each one is reviewed, then
  run by hand in the Supabase SQL editor. Check the live schema first rather
  than guessing it (the `supabase/checks/` files help).
- **Text** goes in all three language files. Values stored in the database
  stay in English and are translated when shown.
- **Safety, legal, money and food-safety text** needs a native speaker's
  review in Bengali and Hindi, and a clinician's or lawyer's review where it
  applies.

## Before a store release

See `docs/production-readiness.md` for what is done and what is still open.
