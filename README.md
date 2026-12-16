# Margin

Daily recovery score and blunt training calls from Apple Health data. iOS, Expo SDK 58, TypeScript.

- **Today:** recovery score (0-100), band (Push / Maintain / Recover), the day's call, and the inputs behind it.
- **Trends:** 28 days of recovery, overnight HRV, resting HR and sleep.
- **Settings:** sleep target, data sources, demo data, how the score works.

Scoring is documented in [docs/scoring.md](docs/scoring.md). The Google Health plan is in [docs/google-health.md](docs/google-health.md).

## Stack

| Piece | Choice |
|---|---|
| App | Expo SDK 58, React Native 0.88, Expo Router (`src/app/`) |
| Health data | `@kingstinct/react-native-healthkit` 16 + its Expo config plugin (needs a development build, not Expo Go) |
| Builds | EAS Build (cloud, so it works from Windows) |
| Delivery | EAS Submit to TestFlight |

```
src/
  app/          screens (Expo Router)
  domain/       pure TS: sleep nights, daily metrics, baselines, score, coaching (unit tested)
  data/         HealthSource interface; Apple Health, Google Health (stub), demo data, merge
  state/        HealthProvider context, settings persistence
  ui/           theme, components, bar chart
```

## Local development (Windows)

```powershell
npm install
npm test             # domain unit tests
npm run typecheck
npm run web          # UI preview in the browser with demo data (no HealthKit on web)
```

HealthKit only runs inside a development build on a real iPhone (the simulator has HealthKit but no data unless you add it).

## One-time setup

Steps marked **Apple** use your Apple Developer account.

1. **Pick the bundle ID.** Edit `IOS_BUNDLE_ID` in `app.config.ts` (e.g. `com.yourname.margin`). It must be globally unique and becomes permanent once the App Store Connect record exists.
2. **Expo account:** `npx eas-cli@latest login`
3. **Link the project:** `npx eas-cli@latest init`, then paste the printed project ID into `EAS_PROJECT_ID` in `app.config.ts`.
4. **Apple: register your iPhone** for internal builds: `npx eas-cli@latest device:create` (open the link on the phone, install the profile). New registrations can take a while to propagate on new memberships.

## Development build (daily driver while building features)

```powershell
npm run build:dev      # Apple: EAS signs with your account on first run, enables the HealthKit capability
```

Install from the link or QR code EAS prints. Then run `npm start` on your PC and open the dev build on the phone (same Wi-Fi, or `npx expo start --tunnel`). JS changes reload live; rebuild only when native config or native packages change.

On first launch iOS shows the Health permission sheet. Turn everything on. If you deny something, change it later in the Health app: Sharing > Apps > Margin.

## TestFlight

1. **Apple:** create the app in App Store Connect (My Apps > + > New App) with the same bundle ID. Copy its Apple ID (App Information > General Information) into `submit.production.ios.ascAppId` in `eas.json`.
2. **Apple:** build and upload:
   ```powershell
   npm run build:prod                 # production build, build number auto-increments
   npm run submit:ios                 # uploads the latest build to TestFlight
   ```
   Or both at once: `npx eas-cli@latest build -p ios --profile production --auto-submit`.
3. Processing takes about 10-15 minutes. Internal testers (people on your App Store Connect team, including you) can install right away; external testers need Beta App Review.

To avoid Apple ID prompts in future, let EAS create an App Store Connect API key when it asks (`npx eas-cli@latest credentials -p ios`).

## Before an App Store release (not needed for TestFlight internal)

- Replace the placeholder Expo icon and splash in `assets/`.
- A privacy policy URL (required for apps using HealthKit) and App Privacy answers in App Store Connect.
- HealthKit apps may not use health data for advertising or share it with third parties; Margin keeps everything on the device.
