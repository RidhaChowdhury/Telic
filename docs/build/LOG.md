# Build log

The lead adds a few lines after every round, newest last.

## December 29, 2026, 11:30 PM Houston: 6 of 10 set-up tasks done, on a session branch

- **Not on `build/r1`.** The overnight prompt did not reach this session, and it may push only `claude/zealous-shannon-hwovfo`. `build/r1` can start from that branch as it is.
- Done and proven with `tasks prove`: S0-01, 02, 03, 04, 06, 08. S0-07 is next and needs the owner's word (BLOCKED.md).
- `verify`: 12 of 14 gates exist and pass. `safety` comes with S2-01, `accept` with S0-09.
- Nothing ran on GitHub or on a Mac. `checks.yml` has not run once.
- `npm run looks` found 49 faults in today's app. They are listed in `scripts/looks/known.json` and do not fail the gate: chart bars 7 points wide and faint chart labels (Progress), cut-off names (Food), and at large text a word broken in two (Today) and cut-off words (goal setup, workout). No task fixes them yet. Nothing but review stops that list from growing.
- S0-02 formatted 112 files in a commit of its own.
- Out of date: `docs/ARCHITECTURE.md` still says the boundary rules move in S0-06. They have.

## December 30, 2026, 12:20 AM Houston: S0-07 and S0-05 done, S0-10 waits for its walk

- `build/r1` exists. The test server answers, and only `build/*` deploys to it. The live job skipped, as it should.
- The deploy job runs numbered migrations once `server/migrations/` exists. Tried locally over today's tables, twice: the second run changed nothing. Not yet run on the test database.
- The walk's list of parts is `.maestro/parts.json`, read by `scripts/checks/parts.mjs`.
- Found: `expo-observe` counts a person as having agreed unless told otherwise. It is now locked off in `app.config.ts`. S2-08 opens it after a yes.
- Found: `looks` photographed screens before they had drawn on a slow machine, so faults looked fixed. It now waits for the screen itself. All 49 known faults are back, none new, at full and half speed.
- Found by the S0-09 tests: an added set that was also made a drop set kept only the set. Fixed on `build/cand-2` with a unit test.
- One slip: the S0-07 follow-up was committed after a `verify` that had failed, because a pipe hid the exit code. The two failures came from S0-07 being open at that moment. `verify` passed right after, on the same commit.
- Walk of `build/cand-1` (97ed414) is run 52689991928: compiled, screens under way.

## December 30, 2026, icons: Phosphor is the pick, not installed

- The owner asked for a tastefully picked icon library. Lucide, Phosphor, Tabler and Iconoir were drawn side by side with Telic's ideas, font and colours.
- Pick: Phosphor, regular, filled for the selected tab. It has a runner, swimmer, racket, glove and mountains, and a thinner line that suits Figtree. Free (MIT), no native code.
- Against it: its weight icon is a pair of justice scales, so that one is drawn by hand. The canvas uses the present line style.
- It needs a package that is not on the S0-10 list, so it waits for a yes (BLOCKED.md).

## December 30, 2026, 1:05 AM Houston: review of `build/cand-2`, and a version to try

- Ten agents reviewed `build/cand-2`: 15 findings, each confirmed by a second one. 14 are fixed. Left: a production build does not check that the live server has this release's code. It waits for the store build.
- The live server deploys only from `main` and `v1-slice-*`, no longer from any branch by hand. The test job stops unless its settings name the test server and its database only. Ran once on the real test server.
- A walk now fails when the test server runs another branch's code. A migration that was edited after it ran stops the deploy. Every flow file must be on a Mac, one Mac must prove Apple Health and one must log offline.
- Updates: no request before the first run, and no crash text in one. The Health texts name everything that is read and written.
- Lifting: an empty workout opened the picker again after leaving and coming back (LIFT-138). Fixed, seen in a browser only.
- S0-09's five flows are on a fourth Mac, "daily". They have run in a browser, never on iOS.
- Walk 52689991928 of `build/cand-1`: workout passed. History failed because iOS asked for Health access a second time after a relaunch, and it gets its one rerun.
- The owner is awake and asked for something to try. The guard refused a hosted page, so the owner got the web build as one file. It is not in the repository.
- The guard now and then takes a scratch file for a project file while a task is started. Stopping the task first is enough.

## December 30, 1:21 AM. The new packages did not compile

- Walk 52698873259 of `build/cand-2` first got no Mac, then stopped at `pod install`: `react-native-purchases` 12.5.2 needs a RevenueCat library that is not on CocoaPods. Version 12 installs only through Swift Package Manager.
- Now on 11.1.1, as its README says for Expo apps that still use CocoaPods. Its library, 20.16.0, is there. Nothing in the app uses purchases yet.
- S1-01 is being built before S0-09 and S0-10 have passed their walk, because the owner asked for more speed.

## December 30, 2026, 1:55 AM Houston: water and the backup question (S1-01) written, on `build/cand-3`

- Water by any amount in oz or ml, with one total on Today, Recovery and the + sheet. A screen asks before anything is backed up, and nothing leaves the phone without a yes. Seen in a browser only. The walk comes next.
- The owner asked for speed, so S1-01 started before S0-10 and S0-09 had passed their walk. `build/cand-3` holds all of them, and one walk proves them together.
- Two reviews of S1-01 found eight real faults, and the security check four, partly the same. All fixed on `build/cand-3`. The worst: agreeing to back up on a phone with a plan but no logs dropped that plan, and somebody who logged something first never got the old backup back. `src/state/__tests__/twoPhones.test.ts` runs two phones against the real server code.
- Why the history walk of `build/cand-1` failed: iOS had not saved the Health answers, so Apple's sheet opened again over Today after a relaunch. `.maestro/sub/open.yml` now answers it in the smoke and offline flows. The rerun of that part was stopped, because `build/cand-3` holds the same code and more.
- Acceptance tests for S2-01, S2-02, S3-01 and S4-01 are written and reviewed, on local branches. Their questions for the owner come into BLOCKED.md with those branches.
- `build/water-try` is the phone half of S1-01 before its review, only for an early build by the owner. Never merge it. Backup must stay off on it: it has the faults above.
- Read in the code, not seen on a phone: Done can miss the last edit with a Bluetooth keyboard. It is in S4-08's notes.
- The new packages compile for iPhone: run 52702170255, `shell` passed at 1:54 AM. Its walk was stopped, because `build/cand-3` replaces it and reuses that app.
- The deploy job works out its version before any step holds the Cloudflare token, and `scripts/ci/` is now among the rule files.

## December 30, 2026, 2:00 AM Houston: `build/cand-3` is ready, not pushed

- All checks pass on `build/cand-3`, except `safety`, which S2-01 adds. The last commits are on the build machine only.
- The push and the walk wait for the owner (BLOCKED.md). Nothing has landed on `build/r1` since S0-05.
- Not seen on iOS: S0-09, S0-10 and S1-01. The app with their packages compiles for the simulator, and that is all.
- Next, once it may be pushed: the walk of `build/cand-3`, then S2-01 and S2-02, whose tests are written.

## December 30, 2026, 2:50 AM Houston: `build/cand-4` replaces `build/cand-3`

- `build/cand-3` (6f14338) was pushed after the owner's go. Walk 52708098915 passed whole, all five parts, at 3:01 AM.
- It is not merged, whatever its walk says. A fresh check found two ways to lose a backup: a no given on a phone that never signed in erased the person's whole copy at sign in, and a second phone's yes made the first one send its old log over newer entries. Fixed on `build/cand-4`, with tests that run several phones against the real server code.
- A second check found that the first repair could itself overwrite newer work after backup was stopped and started on two phones. Repaired too, in both orders. The cases that need an edit time on each record are written in S2-03, with what they cost: old values in the backup, not on the phone that made the newer ones.
- Also fixed there: deleting the copy asks a second time, a restore no longer puts old values back, an undone drink stays undone.
- Seen on iOS, not in a browser: the big numbers lost the tops of their figures. Their line is higher now.
- The deploy job refuses a test server that would take a live address. Walks use the live server only from `main` and `v1-slice-*`.
- The App Store Connect app number is in `eas.json`. The compiled app stays the same.
- Known and left: somebody whose phone the old server moved to another person can still see that phone's older entries, as today.
- The tests of S2-03, S2-05 and S2-06 failed their own review and are being corrected, on local branches.

## December 30, 2026, 5:30 AM Houston: `build/cand-4` is on `build/r1`

- Walk 52717213283 passed whole on 52852a4, all five parts. Three parts first got no Mac within 15 minutes and ran again, the coach part twice. No step failed.
- Done with it: S0-09, S0-10 and S1-01. Water by any amount, one total everywhere, and nothing leaves the phone without a yes, seen on an iPhone simulator. Not walked on iOS: two phones, dark mode and large text on the water and backup screens.
- The last review of the backup found no fault that has to hold it up, and one rare one: when the answer to a no gets lost, an older value from another phone can win. Fixed with a test on `build/round-1`, which comes with the next candidate.
- Tests ready and tried against trial servers: S2-02, S2-07, S3-02. Written, not yet tried after their last corrections: S5-01, S5-03, S7-01.
- Next: S2-01 and S2-02.

## December 30, 2026, 6:40 AM Houston: S2-01 and S2-02

- S2-01 is on `build/cand-5`: every calorie, weight and pace target goes through one set of limits in `src/domain/safety`. All 14 checks pass, `safety` for the first time. The reviewer ran 60,000 random people and found no target or pace past a limit: PASS.
- The same review found that the list of emergency words misses plain cries for help and that gym talk sets it off. Nothing uses the list yet. The first repair on `build/round-2` made it worse, because harmless words in a sentence could hide a cry. Rewritten: only whole harmless sentences are skipped. On sentences its author had not seen, the version before the last repair caught 58 to 70 of 100 cries, the old list 25 to 35. A clinician still has to read it (SAFE-007).
- Walk 52743729215 of `build/cand-5`: four parts got no Mac in the first 15 minutes, so the run was stopped and all five started again at 6:10. Then `coach` alone got no Mac.
- S2-02 is on `build/round-2` too: records instead of entries, a sign-in before any backup, the later edit wins, each set its own record. The review said FAIL three times, so it is blocked. First: after a no and a new yes an older edit could win. Then: something deleted while backup is off could come back from a second phone. Both repaired. Last: something deleted before backup was turned off can still come back after it is on again. That one needs a decision of the owner (BLOCKED.md).
- Tests are ready for ten later tasks, on their `build/s…` branches.

