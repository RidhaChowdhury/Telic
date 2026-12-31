# Implementation plan

Rules and data first, then food, every day, settings, coach, paying. If it stops at any step, the app still works and gets more useful. Nothing for later releases is built now, beyond leaving room in the database.

## 1. How it works

[tasks.json](tasks.json) is the plan. The table below is made from it, so the two cannot disagree. Each task there also has the files it may change, what to read, and the command that proves it.

```bash
npm run tasks -- next           # what can start now
npm run tasks -- show S3-04     # everything about one task
npm run tasks -- check          # is the plan sound?
npm run tasks -- prove S3-04    # is it done?
```

The check fails if:

- tasks wait for each other in a circle
- two tasks that could run at the same time own the same file
- a check in the PRD has no task, or a task names one that does not exist
- a Release 1 check is only covered by a later release

It has already found two mistakes in this plan while it was being written.

## 2. The shape

First the ground, one agent alone:

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  S0["Step 0: Set up: checks,<br/>test server, contracts"] --> S1["Step 1: Water, all<br/>the way through"]
  S1 --> S2["Step 2: Trust: safety,<br/>data, one store"]
  S2 --> L["Up to four lanes"]
```

Then side by side, where the arrows allow it:

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  A["Step 4: Every day,<br/>and 7: Paying"] --> C["Step 6: Coach"]
  C --> P["Step 7: Photos,<br/>needs Food too"]
  P --> S["Step 8: Ready for<br/>the store"]
  F["Steps 3 and 5:<br/>Food, setup, settings"] --> S
```

- **61 tasks for Release 1**, covering all 383 checks. 45 of those checks are already built.
- **The longest chain is 21 tasks**: S0-01, S0-02, S0-06, S0-07, S0-05, S0-09 (or S0-10), S1-01, S2-02, S2-03, S2-04, S4-01, S4-03, S4-08, S6-01, S6-03, S6-04, S6-06, S8-01, S8-02, S8-03, S8-05. More agents do not make this shorter. Anything late here makes the release late.
- **From step 2 on, up to 4 lanes** run side by side, each in its own worktree and branch, `build/s3-04`.

**Pace.** The one honest measurement we have: the Pages workout, 45 checks, took about 4 hours from spec to last fix. 338 checks are left. At that pace it is about 30 hours of building, plus set-up and whatever the Macs make us wait. The final designs added 61 checks this evening, so January 8 is tight and the cut order matters. New ground, such as the coach and purchases, will be slower.

## 3. Dates

| By | Must be true | If not |
|---|---|---|
| Dec 30 | Step 0 done, step 1 walked | Everything moves a day |
| Jan 2 | Step 2 done. Your Apple, RevenueCat and Anthropic steps done | Coach and paying are built against recorded answers |
| **Jan 3** | First build on TestFlight: steps 1 to 3 and what is ready of 4 and 5 | It still goes out. It proves signing |
| Jan 5 | Coach answers on the test server | Cut around it on the 6th |
| **Jan 6** | Cut day | Coach memory, coach notifications, the Monday check-in, photo logging, in that order. Nothing else |
| **Jan 8** | Release 1 complete. The last day agents may join and build without asking | Ask, as before |
| Jan 11 | Freeze | Bugs only |
| Jan 13 | Submit. Only you | |

Landing and iPhone builds wait for the checks and the walk, not for a yes. [GUARDRAILS](GUARDRAILS.md), section 3, says how it is held.

## 4. First changes, ready to apply

Written out and rehearsed on a copy of the repository ([VERIFICATION](VERIFICATION.md) has the results). They are in `docs/build/patches/`.

| Task | File | Change |
|---|---|---|
| S0-01 | [S0-01.patch](build/patches/S0-01.patch) | `.gitignore`: adds `.env`, `.env.*` (not the example), `.dev.vars`, `.wrangler/`, `coverage/` and `.design/`. RepDB's pictures move to `assets/repdb`, ignored. `assets/exercises` is free for our own. `tsconfig.json`: leaves out `docs`, so the type check passes from the first task |
| S0-02 | [S0-02.patch](build/patches/S0-02.patch) | `package.json`: adds `verify`, `tasks`, `release:merge`, `release:build`. Removes `build:dev`, `build:prod` and `submit:ios`, so there is one way to build. `jest.config.js`: unit, acceptance and safety apart, with a coverage floor. `server/tsconfig.json`: fixes 12 type errors in the server's tests |
| S0-03 | [S0-03.patch](build/patches/S0-03.patch) | `eslint.config.js`: our rules on, the server no longer ignored |
| S0-04 | [S0-04.patch](build/patches/S0-04.patch) | New `checks.yml`: every check on every push to `build/*` |
| S0-05 | [S0-05.patch](build/patches/S0-05.patch) | `ios-smoke.yml`: the date and the count of 4, asked from Expo right before a build |
| S0-06 | [S0-06.sh](build/patches/S0-06.sh) | Moves the contracts into `src/contracts`, their checks into `scripts/contracts` and the boundary rules into `scripts/lint` |
| S0-10 | [S0-10.patch](build/patches/S0-10.patch) | `app.config.ts`: location while the app is open, photo and camera texts, background refresh, updates, crash reports, iOS 18 and later. The packages are in the task's notes |

```bash
git apply docs/build/patches/S0-01.patch
node scripts/fetch-exercises.mjs     # before any git add: clears old RepDB copies out of assets/exercises
```

After S0-02, format once: 112 files are not formatted today.

**S0-03 finds 51 things in today's code,** and one warning in a test. 19 are raw sizes or type, and all have a token to use. 32 are places where a file reaches past its layer. S0-03 lists those 24 files in `docs/build/boundary-todo.json`, and they are let through until S2-04. The list may only get shorter.

**S0-05 also needs, not yet written:** the list of flows moves from the workflow to `.maestro/parts.json`, so a new flow does not mean editing a rule file. Walks use the test server's address, there are two more walk parts, and a TestFlight build uses the `production` profile and uploads for the owner's own team. It never submits for review.

**S0-10, one thing to watch:** the location package can also ask for "Always", which we never do, so that text is left out. If Apple's upload check on January 3 asks for it, add the text, not the feature.

## 5. Which model

| Model | For |
|---|---|
| Sonnet | Rules and screens with exact checks |
| Opus | Data, sync, safety, health, money, the coach's server, all judging |
| Fable | Settings, goal, coach screens, the shared kit, comparing pictures |

If the week's allowance runs low, Sonnet writes and Opus still judges.

## 6. Every task

"Checks" is how many acceptance ids it covers. A task starts only when everything under "After" is done.

<!-- tasks:start -->

### Step 0. Set up, with the owner

| Id | Task | After | Checks | Model |
|---|---|---|---|---|
| **S0-01** done | Make build/r1 from build-docs. Fix the ignore rules, the picture folders and the type check. _with the owner_ | none |  | opus |
| **S0-02** done | Add the scripts to package.json, split Jest into unit, acceptance and safety, fix the server types, format all code once. _with the owner_ | S0-01 |  | sonnet |
| **S0-03** done | Turn on the look and boundary rules. Fix the 19 raw values. List the files that still break a boundary. _with the owner_ | S0-06 |  | sonnet |
| **S0-04** done | Run the checks on GitHub for every push to build/*. _with the owner_ | S0-02 |  | sonnet |
| **S0-05** done | Make GitHub count Expo builds, let build/* walks use the test server, read the list of flows from .maestro/parts.json, and add a TestFlight build for the team. _with the owner_ | S0-07 |  | opus |
| **S0-06** done | Move the contracts into src/contracts and the boundary rules into scripts/lint. _with the owner_ | S0-02 |  | opus |
| **S0-07** done | Make the test server: its own Worker and database, deployed from build/r1. _with the owner_ | S0-06 |  | sonnet |
| **S0-08** done | npm run looks: pictures of every screen from the web preview, light, dark and large text, with checks for cut-off text, small targets and missing labels. _with the owner_ | S0-06 |  | sonnet |
| **S0-09** done | Put acceptance ids on the 44 workout checks that already exist, so they count and cannot be lost | S0-05 | 44 | sonnet |
| **S0-10** done | Add every Release 1 package and permission text in one go, and compile once. _with the owner_ | S0-08, S0-05 |  | opus |
| **S0-11** done | The walk signs its simulator in on the test server, as somebody made up. _with the owner_ | S0-05, S0-07 |  | opus |
| **S0-12** passed | Play the Maestro flows in a browser with Playwright, with made-up data. _with the owner_ | S0-08, S0-05 |  | opus |
| **S0-13** passed | A lean walk for what only an iPhone can show, on one or two Macs. _with the owner_ | S0-05, S0-11 |  | opus |
| **S0-15** done | Cut the process: start behind passed work, deploy the test server, widen a task, review by risk. _with the owner_ | S0-05 |  | opus |
| **S0-14** passed | Land on the browser flows, and walk only what changed on the iPhone side. _with the owner_ | S0-12, S0-13, S0-15 |  | opus |
| **S0-16** done | Progress opens at once: one date formatter for all bars | S0-08 |  | opus |
| **S0-17** passed | The walk's set-up scripts write and count in the new tables. _with the owner_ | S2-03 |  | opus |
| **S0-18** passed | Landing and iPhone builds no longer wait for a dated yes. _with the owner_ | S0-13, S0-14 |  | opus |

### Step 1. Walking skeleton, alone

| Id | Task | After | Checks | Model |
|---|---|---|---|---|
| **S1-01** done | Water, all the way: + sheet, amount, yes to backup, phone database, sync, test server, tests, walk | S0-03, S0-04, S0-09, S0-10 | 5 | opus |

### Step 2. Trust: safety, data and one store

| Id | Task | After | Checks | Model |
|---|---|---|---|---|
| **S2-01** done | Safety rules in one place: floors, loss limits, age, pregnancy, red flags and banned words. Remove the injury claim | S1-01 | 10 | opus |
| **S2-02** done | Server base: migrations, routes from contracts, owner of each row, versions, stale writes refused, consent checked, safety limits | S1-01 | 3 | opus |
| **S2-03** passed | Phone base: migration 2, each set its own record, a changed mark on each record in place of the outbox, upgrade from version 1 | S2-01, S2-02 | 2 | opus |
| **S2-04** passed | One store with selectors. Fix every file on the boundary list and empty it | S2-01, S2-03, S0-16 |  | opus |
| **S2-05** passed | Four tabs with Coach, the Dock + button in the bar, and the shared parts the new screens need | S2-04, S0-12, S0-13 | 4 | fable |
| **S2-06**  | Your data on the phone: nothing leaves before a yes, a switch for each kind, delete, export, restore | S2-05 | 6 | opus |
| **S2-07** passed | Delete an account on the server, and end Sign in with Apple. _needs the Sign in with Apple key_ | S2-02 | 1 | opus |
| **S2-08**  | Crash and error reports that hold no health data | S2-05, S3-02, S7-01, S4-15 | 2 | sonnet |

### Step 3. Food

| Id | Task | After | Checks | Model |
|---|---|---|---|---|
| **S3-01** done | Food rules: amounts, totals, targets, rounding, days | S2-01 | 6 | sonnet |
| **S3-02** passed | Food search and barcode on the server, with sources kept apart | S2-02, S2-07 | 4 | sonnet |
| **S3-07** passed | Fill the food lists from USDA: plain foods into the app, packaged ones as load files for the server | S3-01, S2-02 |  | opus |
| **S3-03**  | Foods on the phone: own, recent, offline, and food from Apple Health | S3-01, S3-02, S3-07, S2-06, S4-15 | 2 | fable |
| **S3-04**  | Food day, search, amount panel, by hand, groups | S3-03, S2-05 | 17 | fable |
| **S3-05**  | Barcode camera and its refusals | S3-04 | 4 | sonnet |
| **S3-06**  | The + sheet with usuals | S3-04, S3-05, S4-06, S4-07 | 10 | fable |

### Step 4. Every day: Today, recovery, training, progress

| Id | Task | After | Checks | Model |
|---|---|---|---|---|
| **S4-01** done | Recovery rules: score, partial, first nights, bands | S2-01 | 6 | sonnet |
| **S4-02** passed | Apple Health: read what was allowed, show the rest as missing, write what is logged | S2-04 | 4 | opus |
| **S4-15** passed | Connect Apple Health: the app reads through the new source, and what is logged is written | S4-02, S2-05 |  | opus |
| **S4-03** done | Today rules: which session, the lighter offer, which card, load for every sport | S4-01 | 14 | opus |
| **S4-04**  | Today screen | S4-03, S4-02, S2-05, S3-01, S3-03, S4-15, S5-01 | 13 | fable |
| **S4-05**  | Recovery screen | S4-02, S4-01, S2-05, S4-04 | 6 | fable |
| **S4-06**  | Water, weight and creatine | S2-05, S5-01 | 8 | sonnet |
| **S4-07**  | Any sport as a session, and mobility | S4-03, S2-05, S4-02, S7-01 | 7 | sonnet |
| **S4-08**  | Lifting: start, history, records, picker, own lifts, RIR | S4-03, S2-05, S6-01, S4-15 | 18 | opus |
| **S4-09**  | Plan builder and plan pages | S4-08, S5-04, S4-07 | 15 | fable |
| **S4-10**  | Bring in workouts from other apps, and fix the known mismatches | S4-08, S2-08 | 8 | sonnet |
| **S4-11**  | Progress | S4-01, S4-06, S2-05, S5-04, S4-15 | 7 | fable |
| **S4-12**  | Notifications: three a day at most, quiet hours, asked at the right moment | S4-03, S4-04, S2-08 | 6 | sonnet |
| **S4-13**  | Places and their equipment, added by hand | S4-08, S2-06, S4-04, S4-10, S4-06 | 11 | sonnet |
| **S4-14**  | Our own exercise pictures for the lifts that were approved, their equipment for the rest. RepDB's pictures leave the app. _needs a person who lifts to look at the pictures_ | S4-08, S4-13 | 3 | sonnet |

### Step 5. Setup and settings

| Id | Task | After | Checks | Model |
|---|---|---|---|---|
| **S5-01**  | Settings rules: every key once, defaults, search, what changed, later edit wins | S2-04, S2-02, S2-06, S4-15 | 5 | fable |
| **S5-02**  | Settings hub and pages | S5-01, S2-06, S5-04, S4-05, S4-08 | 12 | fable |
| **S5-03** done | Goal rules: energy, pace, floors, holds | S2-01 | 7 | opus |
| **S5-04**  | Goal setup | S5-03, S2-05 | 9 | fable |
| **S5-05**  | First run: adults only, Health, what was found, sports | S2-06, S4-02, S5-04, S4-01, S4-12, S5-01 | 23 | fable |
| **S5-06**  | You tab: goal, sports, sign-in, settings | S5-02, S5-05 | 1 | sonnet |

### Step 6. Coach

| Id | Task | After | Checks | Model |
|---|---|---|---|---|
| **S6-01** passed | Coach rules without AI: something hurts, sick, back, travelling, short on time | S4-03, S2-01 | 4 | opus |
| **S6-02** passed | The 100 fixed coach questions, the rubric and npm run eval:coach, before the coach exists | S2-02, S2-01, S0-12 | 2 | opus |
| **S6-03**  | Coach on the server: answers from your numbers, proposals, refusals, router, lighter model after heavy use, a daily guard against abuse. _needs an Anthropic key in Cloudflare_ | S6-02, S6-01, S7-01 | 17 | fable |
| **S6-04**  | Coach tab: chat, quick changes, proposals you accept, help that works offline | S6-03, S2-05, S7-02 | 12 | fable |
| **S6-05**  | Monday check-in, first one free. _cut 3_ | S6-01, S5-03, S7-02 | 12 | fable |
| **S6-06**  | Coach memory. _cut 1_ | S6-04, S5-02 | 1 | opus |
| **S6-07**  | Coach notifications. _cut 2_ | S6-04, S4-12 | 1 | opus |
| **S6-08**  | Coach pages in Settings: your instructions with Can't follow and the reason, tone, and the way to memory | S6-04, S6-06, S5-02 |  | sonnet |

### Step 7. Paying and photos

| Id | Task | After | Checks | Model |
|---|---|---|---|---|
| **S7-01** passed | Who has paid, on the server. _needs a RevenueCat account_ | S2-02, S3-02, S2-03 | 5 | opus |
| **S7-02**  | Subscribe, restore, and the locks on paid features. _needs the Paid Apps agreement, subscriptions in App Store Connect_ | S7-01, S2-05 | 13 | fable |
| **S7-03**  | Photo food logging. _needs an Anthropic key in Cloudflare, weighed meals (card 3 in DECISIONS). cut 4_ | S6-03, S7-02, S3-05 | 12 | fable |

### Step 8. Ready for the store

| Id | Task | After | Checks | Model |
|---|---|---|---|---|
| **S8-01**  | Whole app: every route, every label, airplane mode | S2-07, S2-08, S3-06, S4-04, S4-05, S4-07, S4-09, S4-10, S4-11, S4-13, S5-05, S5-06, S6-05, S6-06, S6-07, S7-03, S2-06, S4-12, S4-14, S6-04, S7-02, S0-11, S6-08 | 3 | fable |
| **S8-02**  | Every screen against the canvas, light, dark and large | S8-01 | 2 | fable |
| **S8-03**  | Start-up speed and smooth lists | S8-02 | 1 | opus |
| **S8-04**  | Store page, privacy answers, policies and notes for the reviewer, as drafts. _needs the owner to read every text, telicapp.com_ | S2-06, S7-02 |  | opus |
| **S8-05**  | The owner uses it on his iPhone and goes through the phone checks. _with the owner. needs an iPhone, the people who check the safety texts (card 2 in DECISIONS)_ | S8-03, S8-06 | 3 | sonnet |
| **S8-06**  | Move the app and the server to api.telicapp.com. The old address stays for installed apps. _with the owner. needs telicapp.com on the owner's Cloudflare account_ | S2-02, S3-02, S0-10, S2-08, S0-14 |  | sonnet |

### Release 1.1, mid February

| Id | Task | After | Checks | Model |
|---|---|---|---|---|
| **U1-01** later | Crew by invite, who sees which stats, weekly challenge, report and block | none | 10 | opus |
| **U1-02** later | More detail for each sport | none | 3 | sonnet |
| **U1-03** later | Test photo calories on 200 weighed meals. _needs 200 weighed meals_ | none | 1 | sonnet |

### Release 1.2, mid March

| Id | Task | After | Checks | Model |
|---|---|---|---|---|
| **U2-01** later | Leaderboards and training together live | U1-01 | 4 | opus |
| **U2-02** later | Runs, walks, hikes and rides with a map | none | 12 | opus |
| **U2-03** later | Avatar and the 3D bottle | none | 8 | fable |
| **U2-04** later | Fitbit HRV, and the two later lifting pieces | none | 3 | sonnet |

### Later

| Id | Task | After | Checks | Model |
|---|---|---|---|---|
| **U3-01** later | Shared gym list, reports and map search | U2-02 | 2 | opus |
| **U3-02** later | Restaurant menus | none | 5 | sonnet |

### Held

| Id | Task | After | Checks | Model |
|---|---|---|---|---|
| **U4-01** later | GLP-1 medicines. _needs a company, a clinician, a lawyer_ | none | 6 | opus |

<!-- tasks:end -->
