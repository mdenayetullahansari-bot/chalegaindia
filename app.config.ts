import type { ConfigContext, ExpoConfig } from 'expo/config';

// Everything lives in app.json. This file only adds the Firebase config
// (needed for Android push notifications). google-services.json is not in
// git because the repo is public: EAS builds get it from the
// GOOGLE_SERVICES_JSON file environment variable, local builds from the
// file in the project folder.
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name ?? 'Chalega Kolkata',
  slug: config.slug ?? 'WalkWard54',
  android: {
    ...config.android,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json',
  },
});
