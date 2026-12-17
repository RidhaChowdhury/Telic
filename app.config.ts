import type { ExpoConfig } from 'expo/config';

// Placeholder. Pick the real one before the first EAS build (docs/PRD.md, open
// questions): it must be unique across the App Store and cannot be changed
// after the App Store Connect record exists.
const IOS_BUNDLE_ID = process.env.IOS_BUNDLE_ID ?? 'com.telicapp.ios';

// Paste the ID that `eas init` prints. It can't write it here itself because this config is TypeScript.
const EAS_PROJECT_ID: string | undefined = undefined;

const config: ExpoConfig = {
  name: 'Telic',
  slug: 'telic',
  // Notification taps open telic://?focus=recovery and telic://?focus=workout.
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
    package: 'com.telicapp.android',
  },
  web: { favicon: './assets/favicon.png' },
  plugins: [
    'expo-router',
    [
      '@kingstinct/react-native-healthkit',
      {
        NSHealthShareUsageDescription:
          'Telic reads heart rate variability, resting heart rate, sleep, steps, workouts, body weight and logged food to build your daily plan.',
        // Read-only app: omit the write permission string.
        NSHealthUpdateUsageDescription: false,
        // Background delivery is not used in the MVP. Turn on when adding morning notifications.
        background: false,
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: 'Telic uses the camera to read food barcodes. Nothing is recorded or saved.',
        // Barcodes only: no microphone prompt on iOS, no audio permission on Android.
        microphonePermission: false,
        recordAudioAndroid: false,
        barcodeScannerEnabled: true,
      },
    ],
  ],
  experiments: { typedRoutes: true },
  extra: {
    eas: { projectId: EAS_PROJECT_ID },
  },
};

export default config;
