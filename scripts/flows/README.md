# npm run flows

Plays the Maestro flows of `.maestro/`, unchanged, on the web build with Playwright. Made-up data only.

```bash
npm run flows                      # every flow
npm run flows -- --only wk3        # flows whose name starts with this, after the ones they need. May be repeated
npm run flows -- --workers 2       # browsers at once (4 by default, fewer on a small machine)
npm run flows -- --list            # what there is, and what only an iPhone can run
```

Results: a line for each flow, `screens/flows/result.json` with the commit, and for a failure the step, its line,
`failure.png`, `on-screen.txt` and `steps.log` under `screens/flows/<flow>/`. Exit 1 on any failure.

## What a pass here does not show

It is the web build, not the app on an iPhone.

- The log is kept in browser storage, not in SQLite. For the scripts beside a flow it is turned into the phone's
  database and back, by the app's own reader and writer (`log.ts`).
- No Apple Health, lock screen, Live Activities, notifications, Apple sheets, system text size or keyboard.
- No server: the build has no server address, so the app never tries to call ours. Every request that does leave
  the machine fails the flow. That nothing is sent without a yes is therefore not shown here:
  `smoke.after.sh` checks it on the iPhone, and `smoke` names it as skipped. A stand-in for our own server is not
  written yet. Flows that need the server fail until it is.
- A tab's "name, tab, 2 of 5" is put together by the runner, as the iPhone does it.
- A plain box with a `testID` is taken to say the words inside it, for selectors that name it by `id`.
- "Home" only tells the app it went to the background.
- A swipe from the left edge presses the header's back button, where the iPhone has the gesture. The gesture itself
  is not tried.

## How it plays

- The window is 402 by 812 points: the iPhone's screen below its status bar of 62, which the web build would not
  leave free. The 34 points of the home bar are a safe area, which the app keeps free as on the phone. A point or a
  swipe in a flow means the phone's screen, so its middle is 375 points down the window.
- `launchApp` grants no permission unless the flow names it. On a phone, Maestro grants every one it can.
  Only location means anything here.
- Flows run side by side, the longest chain first.
- A web build that `npm run looks` made of the same files is used, so nothing is built twice.
- Meanings and waiting times are those of Maestro's `Orchestra.kt` and `Filters.kt`: a text selector matches the
  whole text, whatever the case; 17 s to find, 7 s for an optional one.
- Visible means: in the window and its scroll views, not transparent or hidden, and nothing painted over it.
- A command, selector or option the runner does not know fails the flow with its name and line, also in a branch
  that is not taken. So do an empty `id` or `text`, a platform that does not exist, and a `${...}` with no value in
  one of them.
- A `.before.sh` or `.after.sh` beside a flow runs as on the walk (`beside.mjs`), with `sqlite3` on the log and
  the `xcrun` of `bin/`: closing the app, dark, more contrast, a place and whether it may be asked for. A script that
  needs anything else fails the flow, also if it goes on, and says so: list the flow in `iphone-only.json`. One that
  `run.mjs` lists as left to an iPhone is named as skipped, and its flow is played.
- Each flow has a fresh browser context. As on the walk, a flow of a part (`.maestro/parts.json`) starts with what
  the flow before it left, passed or not. Every flow but `smoke` starts after `prelude.yml`, the onboarding.
- `HEALTH` is `optional`.

## iphone-only.json

What the browser leaves to an iPhone, read by the runner and by `scripts/checks/parts.mjs` (`iphone-only.mjs`).

- `flows`: `{ "flow": "wk1-import", "reason": "..." }`. Not played. The lean walk has to play it.
  A flow that a coming task brings may be listed ahead, here and in the lean list, with `"awaits": "S4-05"`. It counts
  once its file is there, and the check fails when the task passed without it.
- `steps`: `{ "file": "sub/finish.yml", "looksFor": "words", "reason": "..." }`. The `scrollUntilVisible`, or the
  optional `extendedWaitUntil`, of that file that looks for exactly those words is left out. A wait that is not
  optional is never left out. Without `looksFor`, the whole step file. A flow of the lean walk has
  to run it.

Each is named in the output. The reason has to be a thing only an iPhone has. "It fails" is not one. A run in which
nothing was played fails.
