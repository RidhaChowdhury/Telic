# Telic handoff

Written December 26, 2026, when work moved from the owner's PC to Claude cloud sessions. Brought up to date December 29, when Release 1 was planned. Read [AGENTS.md](../AGENTS.md) first. This repository is **public**: nothing private belongs in this file.

## Start here

- **Pick the branch.** Release 1 is built on **`build/r1`**, made from `build-docs` when set-up starts. Until it exists, start from `build-docs`. `main` is the first version from December 16 and has none of the current app.
- **`build-docs` is `workout-pages` plus the Release 1 documents, checks and Claude Code setup.** The app code passed every simulator walk at `e0b4f19` (GitHub run 51690493278, parts js, start, workout and history). Nothing after that commit has been walked.
- Nothing from slice 1 is merged to `main`. The owner said "Not yet" to merging Pages into `google-health` and to a phone build (December 26).

## Rules the owner set

- Spec first: the owner approves screens and acceptance checks before anything is built.
- Tests, typecheck and lint pass, and the Maestro walk passes on GitHub, before anything reaches the owner. Say exactly what was and was not run. Lead with any workaround.
- Ask before the things below, except as the dated rule in [GUARDRAILS](GUARDRAILS.md), section 3, allows: merging anything, using an Expo build, anything on the Apple, Expo or App Store Connect accounts, submitting to TestFlight, changing the bundle ID `com.telic.ios`.
- Commits are authored by the owner only, with no Claude author or co-author line.
- Never enter an Apple ID, password or 2FA code. Tokens are pasted by the owner and never echoed or stored.
- Never commit RepDB data or pictures (`assets/repdb/`, `src/generated/`) or a workout export. RepDB's licence does not allow republishing.
- Use subagents for parallel work: Sonnet by default, Opus for tricky work, Fable for taste.
- Replies: short and plain, at most one question, on the last line. Do not ask a passed-over question again.

## Branches

| Branch | What it is |
|---|---|
| `build-docs` | Newest. `workout-pages` plus the Release 1 documents and checks. `build/r1` starts here |
| `workout-pages` | `google-health` plus the Pages workout. `slice1/pages-ci` is an older copy |
| `google-health` | Slice 1 lifting, the Almanac look, Google Health sign-in. `slice1/ci` is an older copy |
| `v1-slice-0` | Foundations. Base of pull request 2 |
| `slice1/all` | Pull request 2 (Slice 1: lifting, open). Behind `google-health` |
| `telic-v1` | Pull request 1 (draft, old) |
| `archive/v1-slice-1` | The local `v1-slice-1`, renamed on purpose (see the warning below) |
| `almanac`, `slice1/*`, `worktree-agent-*`, `pipeline-phone-build`, `setup/ios-dev-build`, `telic-foundations`, `cloud-builds` | Finished pieces, kept so nothing is lost. Safe to delete once the owner agrees |

**Warning: a push to `main`, `cloud-builds` or any `v1-slice-*` branch runs the walk, and on `main` and `v1-slice-*` it can also start an Expo build by itself.** That uses up the monthly allowance and skips the owner's OK. Do not push to those names without asking.

## Running things from the cloud

**Simulator walk** (free, no Apple account):

```bash
gh workflow run ios-smoke.yml -R RidhaChowdhury/Telic --ref <branch> -f phone=false
# If gh refuses in a cloud session, the same thing over REST:
gh api -X POST repos/RidhaChowdhury/Telic/actions/workflows/ios-smoke.yml/dispatches -f ref=<branch>
```

If neither works there, the owner can start it from GitHub's website: Actions, iOS smoke test, Run workflow.

It takes about 45 minutes. GitHub often has no Mac free: a part shows "cancelled" with no steps. Run `gh run rerun <id> --failed`. Look at every screenshot in the `screens-*` artifacts, not just the green tick.

**Phone build** (uses 1 of Expo's 15 free iOS builds a month). The owner starts it, or the rule in [GUARDRAILS](GUARDRAILS.md), section 3, does. It runs the walk, then builds only if everything passed:

```bash
gh workflow run ios-smoke.yml -R RidhaChowdhury/Telic --ref <branch> -f phone=true
```

The owner installs it from the build page on expo.dev, on the phone already registered.

| Profile | What it has | Needs |
|---|---|---|
| `preview` (default) | Everything | Nothing: signing is stored on Expo. Not built since the Apple setup, so the first one is the proof |
| `preview-no-new-signing` | Everything except the Lock Screen countdown, Dynamic Island and rest alerts that break through Focus | Nothing. Fallback: add `-f phone_profile=preview-no-new-signing` |

### Apple setup

Done by the owner on December 26, 2026, with one sign-in, so that later cloud builds need no Apple ID. Signing is stored on Expo and lasts until December 17, 2027.

| Apple ID registered | Switched on |
|---|---|
| `com.telic.ios` | HealthKit with background delivery, Sign in with Apple, time-sensitive alerts, app group, push, invite links (associated domains) |
| `com.telic.ios.ExpoWidgetsTarget` | App group. Serves the Lock Screen countdown, Dynamic Island, and later Home and Lock Screen widgets |
| `com.telic.ios.watchkitapp` | HealthKit, app group. Reserved for a Watch app; nothing is built |

- **Using a feature later:** add its entitlement to `app.config.ts` and build. Push, invite links and background HealthKit are registered but the app does not use them yet.
- **Never run a normal profile through `eas credentials` or an interactive `eas build` with an Apple sign-in.** Expo then switches off every capability that profile does not list. Use `apple-setup` or `apple-setup-store`. Builds from GitHub never do this.
- **No Apple setup needed:** Bluetooth, camera, location, App Intents and background modes. They are plain app settings.
- **Still needs the owner's Apple ID:** another extension that uses the app group. More widgets do not.

**Not done yet:** App Store signing (`apple-setup-store`), a push key, and an App Store Connect API key kept on Expo. Phone builds do not need them. TestFlight, server push, and adding a phone or renewing signing from the cloud do.

### Cloud environment

Opening the repo in a cloud session runs `scripts/cloud-setup.sh` (from `.claude/settings.json`): packages, the exercise set and the owner's commit name. It works in a cloud session: it ends with "cloud-setup: ready".

Allowed domains to add in the environment's network settings, on top of the default package managers: `expo.dev`, `*.expo.dev`, `telic-api.ridha-pulse.workers.dev`, `*.blob.core.windows.net` (GitHub's screenshot downloads). No tokens are needed.

**Server** (`server/`, Cloudflare Worker `telic-api`): `server-deploy.yml` deploys with the `CLOUDFLARE_API_TOKEN` secret, by hand or on a push to `main` or `v1-slice-*`.

## Secrets

GitHub has `EXPO_TOKEN` and `CLOUDFLARE_API_TOKEN` (both set December 21, 2026). A cloud session needs neither: GitHub Actions uses them.

Still missing: the Google Health iOS client ID. It is not secret, and goes in `eas.json` as `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`. See [google-health.md](google-health.md). Until then the app says "Not in this build".

## Where things live

- **Design canvas:** https://claude.ai/artifact/WYPKDPNxd1FbJVfE8mJadC (private to the owner). Every screen and proposal, with the owner's comments. It holds 510 of 512 files, so something must go before anything is added. Ask before removing a board the owner has seen.
- **Slice 1 spec page:** https://claude.ai/artifact/9NeKevB1TBwaXgBXqZwFWM
- **Specs in the repo:** `docs/specs/`. Product scope: [PRD.md](PRD.md). The plan: [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## State of the app

**Done and walked on a simulator:** starting a workout, programs, routines, import, exercise picker, Pages workout, supersets, rest timer, Lock Screen timer, history, summary, lifting settings, saving offline and backing up later.

**Not proven, needs a real iPhone:** hold and drag to sort or trash a lift, the slow press on All, vibrations, VoiceOver, the rest alert being cancelled by Undo, double taps with the keyboard up.

**Left out of Pages on purpose:** Count my reps, the plate picture, the short add-a-lift list, the new set panel.

**Known bugs, not fixed:**
- Finish early after reopening a finished set: the header says 1 of 6 sets, the button says "Finish with 2 sets". Nothing is lost.
- `src/domain/lifting/importLog.ts` treats weights without a unit as kg.
- Import mismatches: Goblet Squat (Dumbbell), Decline Bench Press (Barbell), Preacher Curl (Barbell).
- Search finds nothing for "Single Leg RDL Hold".
- `src/domain/coach.ts` says injury risk climbs past 1.5x. That claim has no support and should change.
- "Saving to Apple Health" has no retry, and Progress says "No data yet" when Health never answers.
- On a small phone, a superset's rest panel leaves one set row visible.

## Open questions for the owner

Design comments wait on the canvas. Only Pages and the trash can are approved for the app.

- Set panel: A, B or C? Superset look: A, B or C?
- Split question in setup: A Fold (recommended), B Stamp or C Sentence?
- Is the warp slide intense enough?
- Two-week holds in a goal: on by default?
- A second creatine dose in one day: allowed?
- Ask once before sharing machine names with other lifters?
- Wide grip: its own history?
- Removed lifts: restorable until the workout is finished?
- Sports: is planning swims and reading them from Apple Health enough? Nothing is built for swimming, biking or climbing.
- Restaurant menus: a proposal on the canvas, not approved.

## Ideas, not started

- **Telic devices.** Direct Bluetooth to a scale first, then maybe a band. The first step is a test of whether the owner's 8-electrode FITINDEX scale can be read, which needs a computer with Bluetooth next to it, so not a cloud session. Weight already reaches Telic through Apple Health. The open-source BLE Scale Sync tool is GPL-3.0: do not copy its code.
- **Buddy sessions:** see [PRD.md](PRD.md).

## Next steps

[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) has the order. `node scripts/tasks/tasks.mjs next` says what can start now.

Two things only the owner can do, still open from before the plan: try hold and drag, the trash and All on the phone, and compare one night's HRV with the Fitbit app once the Google client ID is in.
