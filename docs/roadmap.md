# Telic roadmap

Product scope and what is out of v1 live in [PRD.md](PRD.md) (sections 4 and 7). This file tracks how we build: workflow and tooling work that is not a product feature.

## Workflow

### Adopt Expo Simulators (cloud iOS and Android simulators) — high priority

**Why.** We build on Windows, so until now the only way to see the iOS app was to install a build on the iPhone. Expo Simulators runs an iOS Simulator (and Android Emulator) on Expo's servers, with a live preview in the browser and controllers that an AI agent can drive (tap, type, read the accessibility tree, take screenshots). That gives us, and Claude sessions, a way to check UI changes on iOS without the phone, and to attach screenshots to pull requests.

**What the docs say (read December 16, 2026; [get started](https://docs.expo.dev/preview/simulators/get-started/)).**

- The `eas simulator:*` commands are **experimental**; flags may change.
- Needs a paid Expo plan (Starter, Production or Enterprise). Free accounts cannot start sessions. Pricing per minute is not on those pages.
- Sessions last at most 115 minutes and may queue.
- Commands: `eas simulator:availability --json`, `eas simulator:start --platform ios --type agent-device --build-id <id>`, `eas simulator:get`, `eas simulator:stop`. Controller types: `agent-device`, `argent`, `appium`.
- iOS sessions run a **simulator** build, not the device build we have now.
- A development build reaches Metro on our PC through a tunnel (`npx expo start --dev-client --tunnel`).
- There is an `eas-simulator` skill for agents and a REST API.

**Where it fits and where it does not.**

- Good for: layout and navigation, the Today, Trends and Settings screens in **demo-data mode**, loggers, onboarding, coaching copy, regression screenshots for PRs.
- Not a replacement for the iPhone: real Apple Health data (the simulator has HealthKit but no Watch data unless added), the barcode camera, notifications, performance and feel. Whether the HealthKit entitlement and permission sheet behave in Expo's simulator is **unverified**.

**Steps.**

1. **Check access.** Run `npx eas-cli@latest simulator:availability --json` on the `ridhachowdhury` account. If the account is on the free plan, decide whether to upgrade (owner's call: billing).
2. **Simulator build profile.** Add a `development-simulator` profile to `eas.json` (extends `development`, with `"ios": { "simulator": true }`; confirm the key against the current EAS docs first) and add an `npm run build:sim` script. Build it once. Simulator builds need no Apple signing or registered devices.
3. **First session by hand.** Start a session with that build, open it over a Metro tunnel, confirm the app launches and demo mode renders. Record what HealthKit does there.
4. **Agent loop.** Install the `eas-simulator` skill and write down in `AGENTS.md` how a Claude session starts a simulator, loads the current branch's JS, checks the screens it changed, and stops the session (sessions cost money while running).
5. **PR screenshots.** For UI changes, a session attaches before/after screenshots of the affected screens to the PR. Later, if it proves useful, trigger this from an EAS Workflow on pull requests.

**Done when** a Claude session can take a UI change from code to iOS simulator screenshots on its PR without the iPhone, and the iPhone is only needed for Health data, camera, notifications and final feel.
