# Telic

An iPhone app for people who train: recovery, food and training in one place, with a coach. Expo SDK 58, React Native 0.88, TypeScript. Server on Cloudflare Workers and D1. iPhone only. **This repository is public.**

## Commands

```bash
npm ci                           # packages and the exercise set. Never edit what it downloads
npm run verify                   # every check. Must pass once on what lands
npm run verify -- --tier fast    # the quick part, while building
npm run verify -- --only types   # one check
npm test -- src/domain/food      # unit tests in one place
npm run lint                     # lint, with the project's own rules
npm run typecheck                # app and server
npm run web                      # look at screens in a browser, with demo data
npm run looks -- --only Today    # pictures of a screen: light, dark, large text
npm run flows -- --only wk3      # the Maestro flows, played in a browser with made-up data
npm run tasks -- next            # what can be built now
npx expo install <package>       # the only way to add a package. Needs a yes if it is not planned
```

There is no simulator on your machine. Before landing every check and browser flow passes, and a lean walk on GitHub's Macs when the iPhone side changed. A phone build needs the full walk (`docs/TEST_PLAN.md`).

## Read before you start

| Doing | Read |
|---|---|
| Any task | its entry (`npm run tasks -- show S3-04`), its ids in `docs/PRD.md` |
| A screen | `docs/USER_FLOWS.md`, `docs/DESIGN_SYSTEM.md`, the picture in `.design/` |
| Data, sync, a new file | `docs/ARCHITECTURE.md`, `docs/SCHEMA.md` |
| Server | `docs/API_SPEC.md`, `docs/ENV_SETUP.md` |
| Food targets, coach, health data | `docs/GUARDRAILS.md`, sections 5 and 6 |
| Recovery score | `docs/scoring.md` |
| Tests | `docs/TEST_PLAN.md` |
| Builds, signing, Apple | `docs/HANDOFF.md` |
| One feature in depth | `docs/specs/` |

Read only what the task needs.

## Where things go

`app` → `ui` → `state` → `data` and `native` → `domain` → `contracts`. An import points only to the right. Lint enforces it.

- `src/app/` one file for each route, no logic. `src/ui/kit/` is the only place that imports Tamagui or Lucide.
- `src/state/` hooks. The only thing screens and components talk to.
- `src/data/` everything that stores or fetches. `src/native/` thin wrappers, always `x.ios.ts` and `x.ts` together.
- `src/domain/` every number, limit and decision, as pure functions with tests. Time and ids are passed in.
- `src/contracts/` Zod shapes shared with `server/`. Types come from them.

## Standards

- Colours, sizes, spacing and type come from `src/ui/tokens.ts`. Tamagui 3 takes bare names: `padding="m"`, not `$m`.
- Icons are named by meaning in `src/ui/kit/icons.ts`: `FoodIcon`, not `Apple`.
- Copy is short, plain, sentence case. No em dashes, no hype, nothing that shames.
- Every control has a spoken label, a `testID` and a target of 44 points.
- Every screen has a real loading, empty, offline, error and denied state.
- Stored in kg, cm, ml and UTC. Shown in the person's units.
- Do not write as if everyone lifts or runs. People train in many ways.
- Look for what exists before adding. Remove what you no longer use.
- Comments say why, not what.
- Every switch that sends data starts off. No price, cost or real person in the repository.

**Libraries:** Expo's own first. Then Reanimated and Gesture Handler for motion, `react-native-svg` for charts, Zod for shapes, Zustand for state, Drizzle for SQL. Not used: Tailwind, Redux, React Query, Axios, Moment, Lodash.

## Never

- Change a shipped migration. Add one at the end.
- Change an acceptance test to make code pass.
- Skip a test, or silence a type or lint error.
- Leave a dead control, a placeholder or "coming soon".
- Commit RepDB data (`assets/repdb/`, `src/generated/`), a design picture, a key, a workout export, or anything about a real person.
- Edit `ios/` or `android/`. They are generated from `app.config.ts`.
- Add Claude as author or co-author. Commits are the owner's.
- Push to `main`, `cloud-builds` or `v1-slice-*`, or touch an Apple, Expo or live server account without the owner. Land work and start a phone build only with the two commands in `docs/GUARDRAILS.md`, section 3.
- Say something works if you have not seen it work.

## Your memory is out of date

Expo, React Native, Tamagui, HealthKit and Cloudflare all changed after you were trained. Before you use an API:

1. Read its version in `package.json`.
2. Read the docs for that version: `https://docs.expo.dev/versions/v58.0.0/`, [docs.expo.dev/llms.txt](https://docs.expo.dev/llms.txt), [developers.cloudflare.com](https://developers.cloudflare.com/llms.txt), [tamagui.dev/llms.txt](https://tamagui.dev/llms.txt).
3. For HealthKit, read the `.d.ts` files in `node_modules/@kingstinct/react-native-healthkit`.

Expo Go does not run this app.

## When you finish

Say what works now, what you ran and its result, what you did not test, and what needs the owner. Lead with any workaround.
