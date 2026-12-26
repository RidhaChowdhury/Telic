import type { ExpoConfig } from 'expo/config';

// Chosen by the owner on Dec 17, 2026. It cannot be changed after the App Store
// Connect record exists.
const IOS_BUNDLE_ID = process.env.IOS_BUNDLE_ID ?? 'com.telic.ios';

// After `npx eas-cli@latest init`, paste the project ID it prints here, e.g. "1234abcd-...". It cannot write it itself because this config is TypeScript.
const EAS_PROJECT_ID: string | undefined = 'a44ae927-b016-4612-a9fb-815e2acf85fb';

// A build that needs no new Apple signing, for when nobody can sign in to Apple. It leaves out the
// Lock Screen countdown and the Focus break-through; everything else is the same. See eas.json.
const NO_NEW_SIGNING = process.env.TELIC_NO_NEW_SIGNING === '1';

// Only for registering with Apple, never for a build. Turns on every Apple capability the plan
// needs in one sign-in, so later cloud builds need no Apple ID. Builds without a terminal never
// switch off a capability they do not use. See docs/HANDOFF.md, "Apple setup".
const APPLE_SETUP = process.env.TELIC_APPLE_SETUP === '1';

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
    // Sign in with Apple (onboarding and You). EAS adds the capability to the App ID on the next build.
    usesAppleSignIn: true,
    // Lets the rest alert break through a Focus. Local notifications only: no push.
    entitlements: NO_NEW_SIGNING
      ? {}
      : {
          'com.apple.developer.usernotifications.time-sensitive': true,
          // Planned: coach and crew alerts from the server.
          ...(APPLE_SETUP && { 'aps-environment': 'development' }),
        },
    // Planned: invite links that open the app.
    ...(APPLE_SETUP && { associatedDomains: ['applinks:telic-api.ridha-pulse.workers.dev'] }),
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
    'expo-apple-authentication',
    // Plays one short sound when a rest ends: no microphone, nothing in the background.
    ['expo-audio', { microphonePermission: false, recordAudioAndroid: false, enableBackgroundPlayback: false }],
    'expo-image',
    // Keeps the Google Health sign-in in the keychain. Telic never asks for Face ID.
    ['expo-secure-store', { faceIDPermission: false }],
    'expo-web-browser',
    // Rest alerts are local notifications: no push entitlement, no background modes.
    [
      'expo-notifications',
      { enableRemoteNotifications: false, sounds: ['./assets/sounds/rest-over.wav'] },
    ],
    // The Lock Screen countdown and Dynamic Island. Adds NSSupportsLiveActivities and the widget
    // extension with its default ids (<bundle id>.ExpoWidgetsTarget, group.<bundle id>).
    ...(NO_NEW_SIGNING
      ? []
      : ([['expo-widgets', { enablePushNotifications: false, frequentUpdates: false }]] as NonNullable<ExpoConfig['plugins']>)),
    'expo-sharing',
    [
      '@kingstinct/react-native-healthkit',
      {
        NSHealthShareUsageDescription:
          'Telic reads heart rate variability, resting heart rate, sleep, steps, workouts, body weight and logged food to build your daily plan.',
        NSHealthUpdateUsageDescription: 'Telic saves the workouts you finish here to Apple Health.',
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
    eas: {
      projectId: EAS_PROJECT_ID,
      // Planned: the Apple Watch app. Reserves its ID and shared storage.
      ...(APPLE_SETUP && {
        build: {
          experimental: {
            ios: {
              appExtensions: [
                {
                  targetName: 'TelicWatch',
                  bundleIdentifier: `${IOS_BUNDLE_ID}.watchkitapp`,
                  entitlements: {
                    'com.apple.developer.healthkit': true,
                    'com.apple.security.application-groups': [`group.${IOS_BUNDLE_ID}`],
                  },
                },
              ],
            },
          },
        },
      }),
    },
  },
};

export default config;
