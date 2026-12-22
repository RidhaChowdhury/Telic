# Telic

One daily call on what to train and how much to eat, built from Apple Health and what you log. iPhone, Expo SDK 58, TypeScript. Telic means "aimed at an end": every screen points at your goal.

- **Today:** the Daily Call (recovery score, today's session, food target and why), plus one second card picked for the moment (resume a workout, rate how you feel, food so far) and at most one coach question.
- **Loggers:** recovery glance with water, food (search, barcode scan, recents, quick add), workout companion for lifting (sets, rest timer), runs (clock, distance, pace) and mobility (timed holds).
- **Progress:** 28 days of recovery, HRV, resting HR, sleep, training minutes and food.
- **Coach:** Pro pitch and a chat shell. Chat and purchases are not switched on yet.
- **Settings:** profile and goal, coach intensity, plan (Free or Preview Pro), sleep target, data sources, demo data, backup.

The product spec is [docs/PRD.md](docs/PRD.md). Scoring is documented in [docs/scoring.md](docs/scoring.md). The Google Health connection is described in [docs/google-health.md](docs/google-health.md). Workflow and tooling plans are in [docs/roadmap.md](docs/roadmap.md).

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
  domain/       pure TS: score, daily plan, food targets and guardrails, workouts, second card, notifications policy, coach questions (unit tested)
  data/         HealthSource interface; Apple Health, Google Health (Fitbit HRV), demo data, merge; Open Food Facts client; backend client
  state/        HealthProvider, LogProvider (food, workouts, check-ins, outbox sync), settings persistence
  ui/           theme, components, fields, food and profile pieces, bar chart
server/         Cloudflare Worker + D1 backup API (not deployed)
```

## Try v1

```powershell
npm install
npm test
npm run typecheck
npm run web          # quick look in the browser: Settings > Demo data, then Today
```

The web preview has no Apple Health and no barcode scanner. For the real thing on your iPhone you need a development build (`npm run build:dev`, see below), because the camera and HealthKit are native.

What to try: set your profile in Settings, check the Daily Call on Today, log a meal from Food (search, scan or quick add), start a lifting session from Workout and tick a set to see the rest timer.

### Backup server (optional)

The app works fully offline. Without `EXPO_PUBLIC_API_URL` set, sync is off and everything stays on the phone. Deploy steps for the Worker are at the top of `server/wrangler.toml`; it needs a Cloudflare account and creates a D1 database.

## Local development (Windows)

```powershell
npm install
npm test             # domain unit tests
npm run typecheck
npm run web          # UI preview in the browser with demo data (no HealthKit on web)
```

HealthKit only runs inside a development build on a real iPhone (the simulator has HealthKit but no data unless you add it).

## Cloud builds (no PC)

The Expo project is linked to this GitHub repo. Pushing to `main` or `cloud-builds` runs `.eas/workflows/ios-preview.yml`, which builds an installable iOS **preview** (JavaScript bundled in, no Metro or PC needed) on Expo's servers with the Apple credentials stored on Expo. Install it from the build page on an iPhone registered with `eas device:create`. Watch runs on the project's Workflows page on expo.dev. Each run uses EAS build credits.

## One-time setup

Steps marked **Apple** use your Apple Developer account.

1. **Bundle ID.** `IOS_BUNDLE_ID` in `app.config.ts` is `com.telic.ios`. It becomes permanent once the App Store Connect record exists.
2. **Expo account:** `npx eas-cli@latest login`
3. **Link the project:** `npx eas-cli@latest init`, then paste the printed project ID into `EAS_PROJECT_ID` in `app.config.ts`.
4. **Apple: register your iPhone** for internal builds: `npx eas-cli@latest device:create` (open the link on the phone, install the profile). New registrations can take a while to propagate on new memberships.

## Development build (daily driver while building features)

```powershell
npm run build:dev      # Apple: EAS signs with your account on first run, enables the HealthKit capability
```

Install from the link or QR code EAS prints. Then run `npm start` on your PC and open the dev build on the phone (same Wi-Fi, or `npx expo start --tunnel`). JS changes reload live; rebuild only when native config or native packages change.

On first launch iOS shows the Health permission sheet. Turn everything on. If you deny something, change it later in the Health app: Sharing > Apps > Telic.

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
- HealthKit apps may not use health data for advertising or share it with third parties; Telic keeps health data on the device unless you turn on the backup server. Food search sends the search text or barcode to Open Food Facts.
