import type { ExpoConfig } from 'expo/config';

// Change IOS_BUNDLE_ID before your first EAS build. It must be unique across the
// App Store and cannot be changed after the App Store Connect record exists.
const IOS_BUNDLE_ID = process.env.IOS_BUNDLE_ID ?? 'com.ridhachowdhury.telic';

// Paste the ID that `eas init` prints. It can't write it here itself because this config is TypeScript.
const EAS_PROJECT_ID: string | undefined = 'a44ae927-b016-4612-a9fb-815e2acf85fb';

const config: ExpoConfig = {
  name: 'Margin',
  // The Expo account that owns the EAS project (you also have access to other accounts).
  owner: 'ridhachowdhury',
  slug: 'telic',
  scheme: 'telic',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: IOS_BUNDLE_ID,
    supportsTablet: false,
    buildNumber: '1',
    infoPlist: {
      // No encryption beyond HTTPS: skips the export-compliance prompt on every TestFlight upload.
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    // Not a target yet. Kept so `expo-doctor` and future Health Connect work have a home.
    package: 'com.marginhealth.app',
  },
  web: { favicon: './assets/favicon.png' },
  plugins: [
    'expo-router',
    [
      '@kingstinct/react-native-healthkit',
      {
        NSHealthShareUsageDescription:
          'Margin reads heart rate variability, resting heart rate, sleep, steps and workouts to calculate your daily recovery score.',
        // Read-only app: omit the write permission string.
        NSHealthUpdateUsageDescription: false,
        // Background delivery is not used in the MVP. Turn on when adding morning notifications.
        background: false,
      },
    ],
  ],
  experiments: { typedRoutes: true },
  extra: {
    eas: { projectId: EAS_PROJECT_ID },
  },
};

export default config;
