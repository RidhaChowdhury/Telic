# Overnight run

Written Tuesday, December 29, 9:30 PM Houston time, for a start by 10:30 PM. One prompt does it all: set-up first, then features.

## 1. Before you start: about 10 minutes

1. **Wait for the word "pushed".** The main session puts these documents on the branch `build-docs`. You said yes to that already.
2. **Check your allowance.** Run `/usage` in Claude Code. If less than half of the week is left, start anyway, but expect only set-up.
3. **Open [claude.ai/code](https://claude.ai/code) and edit the environment.** Paste two variables:

   ```text
   TELIC_UNATTENDED=1
   TELIC_OWNER_YES=rules:2026-12-30,merge:2026-12-30
   ```

   The first means "I am asleep: skip what needs me and write it down". The second is your yes for tonight and ends Wednesday at midnight. `rules` counts only during set-up tasks. `merge` lets proven work join `build/r1`.
4. **In the same place, allow these domains:** `expo.dev`, `*.expo.dev`, `*.blob.core.windows.net`, `world.openfoodfacts.org`, `api.nal.usda.gov`, `telic-api-staging.ridha-pulse.workers.dev`.
5. **Connectors:** GitHub and Claude artifacts on. Mail, calendar, money and the rest off. A session that runs alone can use whatever is on.
6. **Start a new session:** repository Telic, branch **`build-docs`**, model **Opus**, mode **Auto**. Paste the prompt below.
7. **Stay for the first answer.** It checks its own locks and says "Start check passed", or what is missing. Then you can sleep.

Not needed tonight: Apple, RevenueCat, an Anthropic key, the domain.

**Decided on December 29:** a person owns each saved record, one table with JSON records, the coach as a live server request, iOS 18 and later.

## 2. The prompt

```text
/goal Build Telic through the night. Follow .claude/skills/overnight/SKILL.md.

Start: you are on build-docs. Make the branch build/r1 from it and push it. Then do step 0
of docs/IMPLEMENTATION_PLAN.md, tasks S0-01 to S0-10, yourself and in the order that
`node scripts/tasks/tasks.mjs next` gives. Use the rehearsed patches in docs/build/patches.
Then S1-01, then the steps after it, in order.

It is done when one of these is true: every Release 1 task is "done" or is listed in
docs/build/BLOCKED.md with a reason; or a stop rule of the skill applies; or it is 7:30 AM
in Houston. In every case `node scripts/verify.mjs` has exited 0 on the last commit of
build/r1 with its output shown here, everything is pushed, and docs/build/LOG.md ends with
the morning summary.

I, the owner, allow for this run: commits in my name only, with no Claude author or
co-author line; creating build/r1; pushing branches named build/*; simulator walks with
phone=false; making and deploying the test server telic-api-staging and its database;
the packages listed in task S0-10. Merging and rule files only as TELIC_OWNER_YES says.

I do not allow: phone builds, main, the live server telic-api, anything on the Apple,
Expo or RevenueCat accounts, any other package, or weakening a check to get past it.

I am asleep. Do not wait for me: write what needs me in docs/build/BLOCKED.md and take the
next task. Run the skill's start check first, and tell me the result before anything else.
```

`/goal` keeps Claude working until a second model agrees the line is met ([docs](https://code.claude.com/docs/en/goal)). The docs do not name cloud sessions. If it is not recognised, paste the same text without `/goal `.

## 3. What you will really have at 7:30

| By morning | How sure |
|---|---|
| Set-up: checks on every change, test server, contracts in the app, packages in | Likely |
| Water: logged, saved, backed up after a yes, tested, seen on a simulator | Even |
| Safety rules or the server base, joined | Less likely than not |
| Any other new screen, walked | Unlikely |
| The coach, buying, a build on your phone | No |

These are judgements. What they rest on:

- Tonight I ran four of the ten set-up tasks on a copy of the repository: S0-01, S0-02, S0-06 and the package part of S0-10. Types, all 464 tests, the contract checks, Expo's 20 checks and the iPhone bundle passed. So the riskiest file moves are known to work. Nothing ran on a Mac or on GitHub.
- Set-up still needs two walks, about 45 minutes each plus the wait for a Mac.
- The Pages workout, 45 checks, took about 4 hours in this repository. 338 Release 1 checks are left. At that pace that is about 30 hours of building, before waiting. **One night is not the app. January 8 is tight.**

## 4. The night, by the clock

| About | Checkpoint | If it is not there |
|---|---|---|
| 10:45 PM | Start check passed, `build/r1` pushed | The session stops and says why |
| 12:30 AM | Types, tests, lint and contracts pass on GitHub too | It goes on. Features wait |
| 2:30 AM | Test server answers. First walk of `build/r1` is green | No feature is joined until it is |
| 5:00 AM | Water is walked and joined | It finishes water. It starts nothing beside it |
| 6:00 AM | Nothing new starts | |
| 7:30 AM | Everything pushed, morning summary in the log | |

Every task ends in a push, so nothing lives only on the cloud machine. Every round adds under 10 lines to `docs/build/LOG.md`.

**It stops completely when:**

- the start check fails: the locks are not loaded, or a forbidden command is not refused
- a health safety test fails and is not fixed in three tries
- the same step of the walk fails in two rounds
- something may have sent data, spent money, or touched the live server
- nothing is left that does not need you

Three honest tries at one problem, then it goes in `docs/build/BLOCKED.md` and the next task starts.

## 5. In the morning

1. Read the end of `docs/build/LOG.md` on `build/r1`. It leads with what is broken.
2. Answer `docs/build/BLOCKED.md`.
3. Remove both variables if you want to work with it yourself.

**If it stopped early** because of a limit, open the session and send `continue`. If the machine was cleared, start a new session on `build/r1` and paste the prompt again. It reads the log and picks up pushed work.

**Other nights:** the same prompt, started on `build/r1`, with that night's date in `merge:`. No `rules:` once set-up is done. **January 3 to 8** needs no `TELIC_OWNER_YES`; change "I do not allow: phone builds" to "Phone builds: up to 4, as in GUARDRAILS section 3".

## 6. Limits that hold a night back

| Limit | Number | What it does |
|---|---|---|
| A simulator walk | about 45 minutes on 3 Macs | |
| Macs at once, free GitHub account | [5](https://docs.github.com/en/actions/reference/limits) | One walk at a time |
| Waiting for a Mac | [not promised](https://docs.github.com/en/actions/reference/limits), and it is common here | A walk can be cancelled before it starts |
| Price of a Mac | [free while the repository is public](https://docs.github.com/en/billing/concepts/product-billing/github-actions) | Stay public until launch |
| Expo builds | [15 a month, one at a time](https://expo.dev/pricing) | None tonight. 4 from January 3 to 8 |
| Claude's five-hour and weekly limits | [not published](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan) | The likeliest reason a night ends early |
| The cloud machine | [4 processors, 16 GB](https://code.claude.com/docs/en/cloud-environments). It [pauses when idle](https://code.claude.com/docs/en/claude-code-on-the-web#environment-expired) | 4 lanes at most |

## 7. What waits for you, by January 2

| Needs you | Holds up |
|---|---|
| Apple: Paid Apps agreement, tax, bank, app record, one sign-in for store signing, three keys | Buying, TestFlight on January 3, ending Apple sign-in on deletion |
| `telicapp.com`, added to Cloudflare | The final server address, policies, support page |
| RevenueCat project | Buying and restoring |
| Anthropic account with a limit, key placed in Cloudflare | Coach and photos for real. Until then, recorded answers |
| Cloudflare paid plan | The coach needs more computing time than the free plan allows |
| The people who read the safety texts (card 2) | Shipping at all. Ask by January 5 |
| Weighed meals (card 3) | Turning photo logging on |
| Your iPhone, in your hand | Vibration, drag, camera, VoiceOver, your own Health data |

## 8. The order

If it stops, you keep everything above the line it stopped at, and the app works.

| Step | What | You can then |
|---|---|---|
| 0 | Checks, hooks, test server, shared shapes | Trust every later step |
| 1 | Water, all the way through | See one feature go end to end |
| 2 | Safety, consent, sync, deletion | Use the app without it sending anything unasked |
| 3 | Food: search, barcode, day, + sheet | Log a day of food |
| 4 | Today, recovery, weight, training, any sport, progress | Open it every morning |
| 5 | First run, goal, settings | Hand it to a friend |
| 6 | Coach | Ask it things, and let it propose |
| 7 | Paying, then photos | Sell it |
| 8 | Whole-app pass, store texts | Submit it |

Steps 0 and 1 are one agent. Then at most four lanes, and a check refuses two open tasks that share a file. Behind on January 6? Cut in your order: coach memory, coach notifications, the Monday check-in, photo logging last.
