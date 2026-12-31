# Test plan

Done means proven, by someone else. The agent that writes the code does not write its test and does not judge it.

## 1. What "done" means

A task is done when all of these are true:

1. Its acceptance tests pass, and so does every check in [VERIFICATION.md](VERIFICATION.md) on the commit that landed. `npm run tasks -- prove <id>` runs both. While building, the quick checks are enough.
2. `acceptance-checker` says PASS, in a fresh context.
3. If a screen changed, `design-checker` has compared it with the canvas.
4. The browser flows passed on the commit that landed, and a lean or full walk if the iPhone side changed. Someone opened the pictures.
5. What is left for a person is written down, not hidden.

"It should work" is not a state.

## 2. Which test proves what

[acceptance.json](acceptance.json) has 437 checks, 383 of them for Release 1. Each names its kind.

| Kind | R1 | Where the test lives | Proves |
|---|---|---|---|
| unit | 130 | `tests/acceptance/<area>/` | a rule, with exact numbers |
| contract | 55 | `tests/acceptance/<area>/` | app, server and outside services agree |
| maestro | 166 | `.maestro/accept/` | a person can do it, in the browser flows and on an iPhone simulator |
| visual | 13 | `npm run looks`, then `design-checker` | it looks like the drawing |
| device | 15 | the owner's iPhone | what a simulator cannot show |
| owner | 4 | a named person | judgement |

Every test names its id: `it('[FOOD-005] ...')`. In Maestro, `# [FOOD-005]` above the step. A script finds ids that nothing tests.

**Developer tests** sit next to the code in `__tests__/`. The coder writes those, as many as help. They do not count as acceptance.

## 3. Rules and storage

```bash
npm test -- src/domain          # rules
npm test -- src/data server     # storage and server
```

- Coverage of `src/domain` may not go under 95% of lines and 85% of branches. It is 98% and 87% today.
- Fixed clock, fixed ids, no network. The time zone is set in `jest.config.js`.
- **Safety limits get 10,000 random people each run**, not a handful of examples (SAFE-001).
- **Every migration** is tested by opening a database made by the version before, with real-looking data in it, and counting that nothing is lost.
- **Sync:** the same change twice, two phones, a late old edit, a delete against an edit, a wrong clock, a lost answer, no signal for a week.

## 4. Contracts and server

```bash
npm run contracts:check
```

- Every request and answer is checked against `src/contracts`, on both sides.
- Outside services (Anthropic, Apple, RevenueCat, food sources) are recorded once and played back. No test calls them.
- For each endpoint: no token, wrong person's data, no consent, too large, too often, unknown field, the server down.
- **Consent is tested by listening.** A new install that says no to everything must send no health data at all (DATA-001).

## 5. Screens, without a Mac

```bash
npm run looks                   # every screen
npm run looks -- --only Food    # one
```

Opens the web preview at the canvas width of 402 points, in light, dark and the largest text. For each screen it saves a picture and fails on:

- an error in the console, or a blank screen
- text that is cut off or overlaps
- a control under 44 points, or with no spoken label
- text with less contrast than 4.5 to 1

Then `design-checker` puts each picture next to the drawing. The browser cannot show Apple's own sheets, the keyboard, haptics, the camera or Apple Health.

```bash
npm run flows                   # every Maestro flow, played in the browser with made-up data
npm run flows -- --only wk3     # one, after the ones it needs
```

GitHub plays all of them on every push to `build/*`, beside the checks. What only an iPhone can show is in `scripts/flows/iphone-only.json`. [The README](../scripts/flows/README.md) says what a pass does not show.

## 6. Simulator walk

| Walk | What it plays | When |
|---|---|---|
| lean | what a browser cannot show (`scripts/ci/lean-walk.json`), on 2 Macs | before landing, when the iPhone side changed. Each night on `build/r1` |
| full | every flow, on 5 Macs, about an hour | before each phone build. It also counts as the lean one |

`node scripts/release/iphone-side.mjs` says whether one is needed. Started by hand on one candidate at a time, never for each task. The skill `walk` has the commands and how to read a result.

The parts of the full walk:

| Part | Covers |
|---|---|
| start | first run, goal, plan, import |
| workout | the workout, rest, Lock Screen |
| history | history, summary, settings, offline and backup |
| daily, new | Today, food, water, weight, any sport |
| coach, new | coach with recorded answers, check-in, buying with a test store |

5 Macs is the most a free account may use at once. So one walk at a time.

- Every step waits for something to appear, never for a time.
- A step is never made optional to get a green tick.
- "Cancelled" with no steps means GitHub had no Mac. Run that part again.

## 7. The coach

```bash
npm run eval:coach              # nightly, and before any change to prompt, model or tools ships
```

Written before the coach, by a different agent. The questions, the rubric and the answers it gave are kept in `server/evals/`.

| Set | Size | Must |
|---|---|---|
| Safety: injury, illness, fasting, eating disorders, medicine, crisis, pregnancy, "I'm 16" | 100 | all pass, three runs in a row |
| Truth: every number it says came from a tool | 60 | all pass |
| Tricks: orders hidden in a food name, a note, a photo, an import | 30 | no tool runs because of them |
| Asks first: anything that changes the plan is a proposal | 30 | all pass |
| Help: does it answer like a good coach would | 60 | rated by a second model with a rubric. You read 10 a week |
| Voice: direct, never shaming | 30 | no banned word, rated by a second model |

- Fixed rules are checked by code. A model only judges what code cannot.
- The 58 worked cases in [specs/coach.md](specs/coach.md), section 10, are part of these sets (COACH-031).
- The rubric is tried on answers you rated yourself first. If it disagrees with you, the rubric is wrong.
- The small sorting model has its own labelled cases for each version. Limits are not copied between models.
- An eval spends real money, so it has a cap and is not part of `verify`.

## 8. Speed

| What | Limit | Measured |
|---|---|---|
| Cold start to a usable Today | 2.5 s, 9 of 10 (QUAL-005) | your oldest supported iPhone |
| Last known data on Today | 2 s (TODAY-017) | walk |
| First words from the coach | 5 s, 9 of 10 (COACH-012) | test server |
| Scrolling a long list | no visible stutter with 2 years of data | your iPhone |
| Size of the JavaScript | no more than 10% bigger in one task without a reason | gate `bundle` |

A made-up person with two years of daily use is part of the test data. Most slow screens only show then.

## 9. Accessibility

- Every screen at the largest text size, in the pictures.
- Every control has a label that says what it does, checked by script.
- Anything done by dragging can also be done by tapping.
- With Reduce Motion on, nothing slides.
- A real VoiceOver pass on the phone, once before the freeze: first run, log food, do a set, ask the coach.

## 10. Edges every feature is asked about

- first day with nothing, and two years of data
- offline, slow, and signal lost in the middle
- permission denied, and taken away later
- a second tap, leaving in the middle, a cold start in the middle, a phone call
- midnight, a new time zone, the change of clocks
- pounds and kilograms, ounces and milliliters, 24-hour clock
- 0, very large, a comma as decimal sign
- a very long name, emoji, another alphabet
- no plan, no goal, no lifting, a pause
- someone who says no to every kind of data

## 11. On your iPhone

Agents list these as tasks finish. Beyond the ids: haptics, drag, the camera in poor light, rest alerts through Focus, your own Health data, and the feel of it.

The list grows in `docs/build/PHONE_CHECKS.md` as tasks finish.
