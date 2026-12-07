# Google Play Data safety answers

Answers for Play Console → App content → Data safety, worked out from the
code at `main` on 5 December 2026 and matching the privacy policy
(`src/lib/legal.ts`, dated 5 December 2026). Re-check this file whenever a
feature starts sending new data to the server or adds an SDK.

How Play counts data:
- **Collected** means it leaves the phone (to our Supabase project or an SDK's servers).
- **Shared** means it goes to a third party other than a service provider working for us.
- Data handled only on the phone is not collected. That covers sleep log, mood journal, medical records, medicines, medical document photos, fitness progress, app lock and backup files.

Our service providers are Supabase (database), Razorpay (payments) and Vercel (website). Google AdMob is a third party, so data its SDK collects is **shared**.

## Data collection and security

| Question | Answer | Why |
|---|---|---|
| Does your app collect or share any of the required user data types? | Yes | |
| Is all of the user data collected by your app encrypted in transit? | Yes | All calls go over HTTPS: Supabase, Razorpay, AdMob, Open Food Facts, Open-Meteo. |
| Do you provide a way for users to request that their data is deleted? | Yes | In the app: More → Delete my account. On the web: the privacy policy's "Your choices and rights" section (by email). |

## Data types

**Required** means the person can't use the app without it. **Optional** means it's only collected if they use that feature.

### Location

| Type | Collected | Shared | Required? | Purposes | Where in the app |
|---|---|---|---|---|---|
| Approximate location | Yes | Yes (AdMob) | Optional | Advertising, Analytics, Fraud prevention | AdMob works out an approximate location from the IP address when a rewarded ad loads. |
| Precise location | Yes | No | Optional | App functionality | Pin location at checkout; Find my ward (sent once); delivery partners while online, including in the background. |

### Personal info

| Type | Collected | Shared | Required? | Purposes | Where |
|---|---|---|---|---|---|
| Name | Yes | No | Optional | App functionality, Account management | Profile; name at checkout. |
| Email address | Yes | No | **Required** | Account management | Sign-in. |
| User IDs | Yes | No | **Required** | App functionality, Account management | Supabase account ID; username. |
| Address | Yes | No | Optional | App functionality | Delivery address at checkout. |
| Phone number | Yes | No | Optional | App functionality | Checkout; sellers and delivery partners. |
| Other info | Yes | No | Optional | App functionality | Age, gender, date of birth; FSSAI number and vehicle for sellers and partners; referral code. |

Not collected: race and ethnicity, political or religious beliefs, sexual orientation.

### Financial info

| Type | Collected | Shared | Required? | Purposes | Where |
|---|---|---|---|---|---|
| User payment info | Yes | No | Optional | App functionality | Card or UPI details are entered in Razorpay's checkout (an SDK in the app) and go to Razorpay, our payment provider. We receive only a payment reference. |
| Purchase history | Yes | No | Optional | App functionality | Orders, Pay It Forward gifts, reward redemptions. |
| Other financial info | Yes | No | Optional | App functionality | Payouts to growers, home kitchens and delivery partners. |

Not collected: credit score.

### Health and fitness

| Type | Collected | Shared | Required? | Purposes | Where |
|---|---|---|---|---|---|
| Health info | Yes | No | Optional | App functionality | Health profile (date of birth, activity level, goal, target weight, water and sleep goals); measurements (weight, waist, blood pressure, resting heart rate, blood glucose, notes); food diary; daily check-ins (mood, water, sleep, activity). |
| Fitness info | Yes | No | Optional | App functionality | Daily steps (phone sensor, or read from Health Connect if the person connects it), walking missions, competitions, challenges. |

### Messages, photos and videos, audio, files and docs, calendar, contacts

Answer **No** for all of these.
- Medical document photos and backup files stay on the phone.
- The microphone permission is blocked in `app.json`.

### App activity

| Type | Collected | Shared | Required? | Purposes | Where |
|---|---|---|---|---|---|
| App interactions | Yes | Yes (AdMob) | Optional | App functionality (us); Advertising, Analytics, Fraud prevention (AdMob) | Missions, points and rewards; ad views and taps. |
| Other user-generated content | Yes | No | Optional | App functionality | Bazaar prices; grower and kitchen listings; skill provider profiles, requests and reports; walk groups. |
| In-app search history | No | | | | Shop search runs on the phone. Open Food Facts receives only a scanned barcode, not who scanned it. |
| Installed apps, Other actions | No | | | | |

### Web browsing

Answer **No**.

### App info and performance

| Type | Collected | Shared | Required? | Purposes | Where |
|---|---|---|---|---|---|
| Crash logs | Yes | Yes (AdMob) | Optional | Analytics | Google Mobile Ads SDK. We don't run our own crash reporting. |
| Diagnostics | Yes | Yes (AdMob) | Optional | Analytics | Google Mobile Ads SDK. |

### Device or other IDs

| Type | Collected | Shared | Required? | Purposes | Where |
|---|---|---|---|---|---|
| Device or other IDs | Yes | Yes (AdMob) | Optional | Advertising, Analytics, Fraud prevention | Android advertising ID, read by the Google Mobile Ads SDK. We don't store device IDs or push tokens. |

## Notes for the form

- **AdMob is optional:** ads only load when someone taps a rewarded ad on Rewards. They are non-personalised (`src/lib/rewardedAds.ts`) and never shown on health screens.
- **Check AdMob's current list:** Google's "Data disclosure" page for the Google Mobile Ads SDK is the source for the AdMob rows above. Re-check it in Play Console's help when you fill in the form, in case Google has updated its list.
- **Weather** uses a fixed point in Kolkata (`src/lib/weather.ts`), so it sends no user location.
- **Location declaration:** the background location rows go with Play's separate location permissions declaration and video. They are not part of this form.
