This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## This project (Telic, formerly Margin)

- iOS only for now. HealthKit via `@kingstinct/react-native-healthkit` 16; check its shipped `.d.ts` files, not memory, before changing queries.
- `src/domain/` is pure TypeScript with unit tests (`npm test`). Keep scoring and coaching logic there, free of React Native imports.
- New data providers implement `HealthSource` (`src/data/HealthSource.ts`); merging rules live in `src/data/merge.ts`.
- `npm run web` previews the UI with demo data. HealthKit needs a dev build on a device.
- Design: warm paper/ink palette, no gradients, minimal animation. Band colours always appear with their label.

## Foundations (from the owner's principles quiz, Dec 2026)

- **Tokens are the only source of colour, spacing, radius, size and type.** They live in `src/ui/tokens.ts`; `src/ui/tamagui.config.ts` turns them into Tamagui tokens and light/dark themes. Never write a hex value or a raw spacing number in a screen.
- **Screens import UI from `@/ui/kit` only.** It is the one place that imports `tamagui` or `lucide-react-native`, so the UI library can be swapped without touching screens. Tamagui 3 takes bare token names (`padding="m"`, `backgroundColor="card"`), not `$m`.
- **Icons are Lucide, named by meaning** in `src/ui/kit/icons.ts` (`FoodIcon`, not `Apple`). Add a name there before using a new icon.
- **Layout:** tabs Today, Progress, log (+), Coach, You. The centre + opens the `add` sheet. Settings live under You, one screen per area (`src/ui/settings/areas.tsx`).
- **Data:** on the phone the log is stored in SQLite (`expo-sqlite` + Drizzle, `src/data/db/`). Schema changes are new entries in `MIGRATIONS`; never edit a shipped one. Web keeps AsyncStorage.
- **Tests:** domain logic and the data layer have Jest tests; add one with any change there.
- Never run `eas build`, `eas submit`, `eas device:create` or anything touching the Apple account without the owner's go-ahead.
