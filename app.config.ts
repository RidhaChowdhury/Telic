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

const CAMERA_TEXT = 'Telic uses the camera to read barcodes and photos of food. A photo is sent only after you say yes.';

const config: ExpoConfig = {
  name: 'Telic',
  slug: 'telic',
  // Notification taps open telic://?focus=recovery and telic://?focus=workout.
  scheme: 'telic',
  version: '0.1.0',
  // Fixes without a new build, only for a build with the same native parts. The app asks for them itself after
  // the first run (task S2-08), because nothing may touch the network before the age question. NEVER also turns off
  // the look for a fix after a crash at start: that one is made by native code, before any question.
  runtimeVersion: { policy: 'fingerprint' },
  updates: {
    url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
    checkAutomatically: 'NEVER',
    // expo-updates puts the text of the last crash in its next request. It may hold anything and nobody agreed to
    // send it, so a fixed word takes its place. Read in FileDownloader.swift: these headers are set last.
    requestHeaders: { 'Expo-Fatal-Error': 'off' },
  },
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
          // Apple's age range is new to this app ID. It moves out of here once the owner has registered it.
          ...(APPLE_SETUP && { 'aps-environment': 'development', 'com.apple.developer.declared-age-range': true }),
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
    ['expo-image-picker', { photosPermission: 'Telic reads the food in a photo you choose.', cameraPermission: CAMERA_TEXT, microphonePermission: false }],
    // One look while the app is open, to know which saved place this is. Never in the background.
    [
      'expo-location',
      {
        locationWhenInUsePermission: 'Telic checks which of your saved places you are at while you use it. Where you are stays on this iPhone.',
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        // Telic never asks for the exact place by itself, so the plugin's own text for that stays out.
        locationFullAccuracyPermission: false,
        motionUsagePermission: false,
      },
    ],
    // iOS 18 and later: docs/ARCHITECTURE.md, C38.
    ['expo-build-properties', { ios: { deploymentTarget: '18.0' } }],
    'expo-background-task',
    // Start-up times and crashes. Without this line it counts as agreed and sends from the first launch.
    // Here it sends nothing until the person agrees and the app calls setConsent (src/native/errors.ts).
    ['expo-observe', { consent: 'not-granted' }],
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
          'Telic reads heart rate variability, resting heart rate, sleep, steps, workouts with their heart rate, active energy and distance, body weight, logged food and water, height, sex and date of birth to build your daily plan.',
        NSHealthUpdateUsageDescription:
          'Telic saves the workouts, food, water and weight you log here to Apple Health, if you allow it.',
        // Lets a new night's sleep wake the app for a moment, so the morning is ready. Registered with Apple on December 26.
        background: true,
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: CAMERA_TEXT,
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
