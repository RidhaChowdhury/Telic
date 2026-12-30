# Telic

Recovery, food and training in one place, with a coach. For people who train, in whatever way they train. iPhone only. Telic means "aimed at an end": every screen points at your goal.

Release 1 is being built. What works today and what does not is in [docs/HANDOFF.md](docs/HANDOFF.md).

## Stack

| Piece | Choice |
|---|---|
| App | Expo SDK 58, React Native 0.88, TypeScript, Expo Router (`src/app/`) |
| Health data | `@kingstinct/react-native-healthkit`. Needs a development build, not Expo Go |
| Server | Cloudflare Worker and D1 (`server/`) |
| iOS checks | A simulator walk on GitHub's Macs |
| Phone builds | Expo, in the cloud |

## Run it

```bash
npm ci             # packages, and the exercise set
npm test
npm run typecheck
npm run lint
npm run web        # look at it in a browser: Settings > Demo data, then Today
```

The web preview has no Apple Health and no barcode scanner. Both need the app on an iPhone.

`npm ci` downloads the RepDB exercise set into `src/generated/` and `assets/repdb/`. Its licence does not allow republishing, so neither is ever committed. `assets/exercises/` is for our own drawings.

## Read next

| To know | Read |
|---|---|
| What we are building | [docs/PRD.md](docs/PRD.md) |
| In what order | [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) |
| How the code is laid out | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| What agents may not do | [docs/GUARDRAILS.md](docs/GUARDRAILS.md) |
| Accounts, keys and environments | [docs/ENV_SETUP.md](docs/ENV_SETUP.md) |
| Builds, signing and Apple | [docs/HANDOFF.md](docs/HANDOFF.md) |
| How the recovery score works | [docs/scoring.md](docs/scoring.md) |

Agents start at [AGENTS.md](AGENTS.md).
