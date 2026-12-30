# Today: build spec

**Settled on December 29. If this file differs from [PRD.md](../PRD.md) or [joined.md](joined.md), they win.**

- No recovery band has colour (X37).
- A pick or skip lasts until 03:59.

Source of truth for the Today tab, its session sheet, and the lighter-session logic in Lift and the workout. It replaces `Learn-Rules` where the two differ (section 12). Tested in a desktop browser only, not on a phone.

## 1. Purpose
One screen that answers "what now?". The call sits on top, one card changes with the moment, four rows never move, and the day's log is underneath. Everything here is free and runs on the phone with no model, except the Monday check-in card (section 3, rule 3).

## 2. Screens
| File | State |
|---|---|
| `Today-Learned` | Main file, all logic. Session due at the training place |
| `Today-Lighter` | Lighter picked |
| `Today-Session` | Session sheet open |
| `Today-Other` | Sheet, second page: saved workouts and empty workout |
| `Today-Skipped` | After Skip today |
| `Today-Mobility` | Mobility picked |
| `Today-Morning`, `-Good`, `-NoStages`, `-NoSleep`, `-Large` | Sleep card: short night, full night, no stages, nothing recorded, large text |
| `Today-Ask` | Asks once whether to keep a learned card |
| `Today-Lunch`, `-After`, `-Night`, `-Run`, `-Rest` | Usual meal, after training, wind-down, run day, rest day |
| `Today-Resume`, `-Resume-Hurting`, `-After-Hurting` | Session in progress; the same with a body part out |
| `Today-Paused`, `-Hurting`, `-Checkin` | Sick, still hurting?, Monday check-in |
| `Today-Day1`, `-Day1-Score`, `-NoHealth`, `-Partial` | First nights, first day with a score, Health off, HRV missing |
| `Today-SoFar`, `-Large`, `*-Dark` | Scrolled log, large text, dark |
| `Today-Climb` | Someone whose main sport is climbing, on set weekdays |
| `Lift`, `Lift-Lighter`, `One-Lighter` | Opens on the planned session, one tap for lighter; the lighter workout |

Extra states in the main file's `start` prop: `homefirst` (night 3 of 7), and `plan="free"` (no check-in card).

**Release 1:** no Crew card and no Crew tab. Fourth tab is Coach. The `crew` card stays in code behind the Crew release flag.

## 3. Which card shows
Pure function `pickCard(input): CardPick` in `src/domain/today/pickCard.ts`. Same input, same answer. No network. Evaluate in this order and stop at the first match.

| # | Rule | Card | Reason line |
|---|---|---|---|
| 1 | A session is open (started, not finished) | `resume` | "Upper, in progress" |
| 2 | Opened from a notification or widget that names a card, within the last 60 s | that card, unless it is already done | the card's own |
| 3 | Card from a rule, in this order: `paused` (sick, until the person says otherwise), `hurting` (a body part was taken out 7 or more days ago and not answered), `checkin` (check-in day, not opened yet this week, and plan is paid or the free first one is unused) | that card | "Sick", "A week on", "Monday" |
| 4 | `today.first` is not "Let Today decide" | the pinned card, unless done | "Your pick" |
| 5 | A saved answer "Yes" to the ask-once question for this place | that card, unless done | "At the gym, your pick" |
| 6 | `today.learn` on, place known: same place, within 45 min, same kind of day | winner of the count | "At the gym, around now" |
| 7 | `today.learn` on, place known and not home: first screen on arrival, any time | winner of the count | "At the gym" |
| 8 | `today.learn` on: within 45 min, same kind of day, anywhere | winner of the count | "Usually around now" |
| 9 | 04:00 to 10:59 | `recovery` | "This morning" |
| 10 | Training day, session not done or skipped, within 45 min of the usual training time | `session` | "Next in your plan" |
| 11 | Otherwise | `day` (food so far) | "Your day so far" |

**The count (6 to 8).** Take matching opens from the last 56 days, newest 10 only. It wins when there are at least 5 opens on at least 3 different days and the top screen has at least 60% of them. A tie means no winner. If the winner is done, go to the next rule; never show the runner-up. The five numbers are starting values and live in one constants file.

**Kind of day:** `training` or `rest`, from the plan for that date. Two sessions in a day is still `training`.

**What counts as an open:** the first screen used within 60 s of opening the app, for 3 s or more. Today itself does not count.

**Done, so never shown**
| Card | Done when |
|---|---|
| `session`, `run` | that session finished today, imported from Health today, or skipped today |
| `food` (usual meal) | that meal was logged today |
| `wind` | the stretch was finished today |
| `recovery` | never done, but rule 9 ends at 11:00 |
| `checkin` | opened this week |

**Hidden cards.** If `today.card.recovery` or `.food` is off, that card is treated as done in every rule. If all are hidden, show `session` when one is due, otherwise `plan`.

**Which session, when two are planned:** the one whose usual time is nearest to now. Equal: main sport first.

**After midnight:** a day runs to 03:59. An open session keeps rule 1 across midnight and belongs to the day it started.

**When it may change.** Pick on open, and again after 10 min in the background. While the person looks at it nothing moves, except: they start, finish or skip a session, log the thing on the card, or tap an answer.

**Ask once.** When rules 6 or 7 give a different card from rules 9 to 11 for the first time at a place, the bottom line asks "Show this whenever you're here?". Yes saves rule 5 for the place. No blocks learned cards at that place until the person opens the same screen there 5 more times. Ask at most once per place and card.

**Stepping back.** A learned card opened and ignored 3 visits running (no tap on it) is dropped until the person opens that screen themselves again.

### Missing data
| Missing | What happens |
|---|---|
| Location off, denied, or place unknown | Rules 5 to 7 are skipped. Nothing asks again |
| Learning off | Rules 5 to 8 are skipped |
| First day | No opens yet, so rules 9 to 11 |
| Health off | Call says "Train as planned." with Connect Health. Rule 9 gives `day` instead of `recovery` |
| Under 7 nights | Call says "3 of 7 nights" with dots, no score. Sleep card shows the night with no "usual" |
| No sleep recorded | "No sleep recorded", then HRV and resting heart rate if present |
| Sleep, no stages | Two lanes, Awake and Asleep. No deep or REM line |
| No HRV or resting HR | Score marked "partial". That line reads "None last night" |
| No plan | Rule 10 never matches. Lift row says "No plan yet" and opens Lift |
| No usual training time (setting empty, under 3 sessions in 21 days) | Rule 10 uses 17:40 |
| No food goal | `day` title is "1,340 kcal eaten", no "left" anywhere |
| Offline | Nothing changes. All of Today is local |
| Loading | Under 300 ms show nothing new. After that keep the last cached Today. First launch: card outlines in `fill`, no spinner |
| A read fails | Show the card with the data there is. Log the error. Never a full-screen error |

## 4. The call
| | Push 75 to 100 | Maintain 45 to 74 | Recover 0 to 44 | No score |
|---|---|---|---|---|
| Lifting and general | Push today. | Train as planned. | Lighter is an option. | Train as planned. |
| Run and other sports | Push today. | Run / Train as planned. | Easier is an option. | Run / Train as planned. |

These win over the table, in order: paused (no words) · session open "Under way." · session done "Training done." · skipped with nothing else planned, mobility picked, or planned rest "Rest day." · lighter picked "Lighter today." (lifting) or "Easier today." (others).

**Owner's decision, Dec 29: a low day never changes the plan.** The planned session stays selected and a lighter one is offered. The band tag looks the same for all three bands: `ink` on `paper` text, no red, no tinted card.

**Code that must change:** `sessionFor()` in `src/domain/plan.ts` turns a Recover day into "Mobility, 20 minutes", and `secondCard()` in `src/domain/context.ts` treats Recover as a rest day. Both go against this decision. `skippedYesterday()` also ignores Recover days; it must read the plan, not the band.

## 5. Session card and lighter
- Title is the session's name with a chevron. The title and "Something else" both open the sheet.
- Lines: the first three lifts with sets x reps. Never a weight.
- Bottom links. Low day: "Lighter, 40 min" and "Something else". Other days: "Something else" and "Last Upper", which opens that finished session. Not done before: the second link is left out.
- "Lighter" is one tap on the card, no sheet. It shows a check when on. Tap again to go back.
- **Lighter lifting:** same lifts, same weights, one set fewer on each, never under one. Minutes = planned x 40/52, rounded to 5.
- **Easier, other sports:** the session's own shorter version from the plan (`easeMin`, `easeText`). None: half the minutes, at least 20, the same rule as the session screen.
- It is offered on every day in the sheet, but on the card and in Lift only when the band is Recover.
- In the workout, a picked lighter session shows a neutral "Lighter" tag and holds weights: no "add weight" suggestion, "Held on a lighter day". The full session on a low day behaves like any other day.
- Lift, Today and the workout read one record (section 9), so changing one changes all.

## 6. Session sheet
Rows, in order:
1. The planned session (or the saved one picked instead), minutes, check
2. Lighter or easier version, minutes
3. Mobility instead, 7 min
4. Another workout, opens page two
5. Skip today

Row 5 and page two say what happens to the planned session:
- **Rotating plan:** "Upper moves to tomorrow". It stays next in line. The picked workout comes out of its later slot this round. Rest days keep their weekday. Say the weekday when the next training day is not tomorrow.
- **Plan on set weekdays:** "In place of Boulder", and for skip "The rest of the week stays put". The session is let go.

**Page two, Another workout:** every saved workout except today's, in plan order then most recently used, each with its size and minutes. If one is already picked, the planned session is listed first as "Today's plan". Last row: Empty workout, which opens the lift picker; Cancel there returns to Today. Over about 9 rows the list scrolls. No saved workouts: only Empty workout.

**Picking:** the check moves at once, 180 ms later the sheet closes and the card's words roll to the new session. Tick haptic (`selection`).

**Skip today:** no confirmation and no reason asked. Today then:
- treats the session as done, so the card becomes the next match in section 3
- calls the day "Rest day." unless another session is still planned
- shows "Skipped, back tomorrow" on the sport's row (set weekdays: "Skipped"), with a down chevron
- cancels today's training reminder. The food goal does not change

**Undo a skip:** tap that row. The sheet opens with Skip today checked. Tap it again to put the session back, or pick any other row. Starting any session of that sport also clears the skip.

**Lasts** until 03:59, or until a session starts. A skip is never called a miss anywhere, and never counts toward "Yesterday was skipped" questions.

**Close:** X, tap outside, drag down 90 pt or a quick flick, VoiceOver escape. On page two, escape goes back first.

**Focus:** no ring when a sheet opens or after a tap. VoiceOver focus moves to the sheet's title and returns to the control that opened it. With Full Keyboard Access, iOS draws its own ring; do not add one. The same holds for the add sheet.

## 7. Sleep card
Title "You slept 6h 02m". Second line is how far from the target, then one cause:

| First that is true | Text |
|---|---|
| Woke 30+ min before usual, and that is at least half the shortfall | "woke 1h 35m earlier than usual" |
| In bed 30+ min after usual | "in bed 55m later than usual" |
| Awake 30+ min more than usual | "awake 48m of it" |
| None | nothing |

Within 5 min of the target or over: "All 8 hours", then "and 12m more" when over by more than 5. Use the real target.

**Picture:** four lanes, Awake, REM, Core, Deep, on one clock. Each stretch is a bar at its real time, min 3 pt wide. Minutes at the right. The paper band behind is the usual night. Under it: asleep and awake times, plus the usual wake time in grey if it is 30+ min later and there is room.
**Usual** = median of the last 30 nights, at least 7 needed. The boards use 13 nights.
**Lines:** the stage furthest from usual if it is 15% or more off ("22m less than usual"), then HRV, then resting heart rate. Plain numbers, no medical claim.
**Buttons:** See recovery, How do you feel?, Log breakfast (before 08:10) or Log food.
Same night and same numbers as `Recovery`. It must never disagree with that screen.
VoiceOver reads the picture as one sentence: hours, times, usual times, each stage.

## 8. Other cards
| Card | Title | Main button | Links |
|---|---|---|---|
| `resume` | lift or sport, set n of m, rest left | Back to it | Water 16 oz, Finish |
| `food` | the usual food for this hour or after training | Log it (tap again to undo) | Something else, Scan or See the session |
| `day` | kcal left | Log food | Scan, See the day |
| `run` | the run, distance and minutes | Start run | Something else, Last run |
| `wind` | Stretch | Start stretch | usual snack, Tomorrow |
| `plan` | tomorrow's session | Open plan | sport, last session |
| `paused` | Paused | I'm back | none |
| `hurting` | Still hurting? | No / Yes | after Yes: Change, Lift |
| `checkin` | Week 3 | See the week | Plan, Progress |

A usual food needs the same food logged in this window on 5 of the last 10 such days. Otherwise `food` becomes `day`.

**Layout:** each card is as tall as what is in it. When a tap changes the card, its height moves over 220 ms. Reduce Motion: no movement.
**Always here:** the person's top two sports, Food, Plan. One sport: Training, Food, Water, Plan. Names and icons per [sports.md](sports.md), part B; the dumbbell is only for lifting.
**Today so far:** what was logged, oldest first. Hidden when empty.
**Large text:** labels stack over values, sheet rows put minutes under the name. Test at the largest accessibility size.

## 9. Data
All on the phone. New records use the shared envelope (id, updatedAt, version).

| Record | Fields | Synced |
|---|---|---|
| `day_choice` (one per day) | `day` YYYY-MM-DD; `sport`; `plannedId`; `pick` full, lighter, mobility; `workoutId` or null; `skipped` bool | yes |
| `screen_open` | `at` ISO; `minute` 0 to 1439; `kind` training or rest; `screen`; `first` bool; `placeId` or null | never |
| `place` | `id`; `name` up to 30; `lat`, `lon`; `radiusM` 150 | never, not in iCloud backup |
| `place_answer` | `placeId`; `card`; `answer` yes or no; `at` | never |
| `card_ignored` | `card`; `placeId`; `count` | never |

`screen_open` rows are deleted after 56 days, by Settings > Today > Forget, and on account deletion. An unnamed place is kept 14 days, after 3 logs there.

**Reads:** recovery result and night (stages in order with start and end), plan, saved workouts, finished sessions, food and water today, goals, settings.
`Night` in `src/domain/types.ts` holds only totals. The sleep card needs the segments of the chosen source: add `segments: {stage, start, end}[]`, and fill them in `buildNights`.

## 10. Services, money, settings
- **Servers and third parties:** none. No cost, no licence, no rate limit.
- **Apple:** sleep stages come from HealthKit `sleepAnalysis` (already read). Place uses When In Use location only, asked from Settings > Today, never at launch.
- **Free:** everything here except the check-in card after the first free one. Paused and Still hurting are safety rules and are always free.
- **What links into the coach:** the Coach tab, "I'm back" (`Coach-Back`) and "See the week" (`Coach-Week`). `Coach-Back` must work free and offline.
- **Settings used:** `today.learn`, `today.place`, `today.checkin`, `today.first`, `today.card.recovery`, `today.card.food`, `today.card.water` (water lines), `today.places`, `today.forget`, `sleep.target`, `recovery.feel`, `recovery.show`, units and clock. **Settings added:** none.

## 11. Acceptance checks
1. Given a planned Upper and a score of 16, when Today opens at the gym at the usual time, then Upper is selected, the button says Start Upper, and "Lighter, 40 min" is offered.
2. Given that, when Lighter is tapped, then the card, the Lift row and Lift show Lighter Upper, 12 sets, and tapping it again restores 17 sets.
3. Given a full session started on a low day, then no "Lighter" tag shows and add-weight suggestions behave as normal.
4. Given a rotating plan, when Lower is picked from Another workout, then Today and Lift show Lower, Start opens Lower, and Upper is planned for the next training day.
5. Given the sheet, when Empty workout is opened and cancelled, then Today is unchanged.
6. Given an empty workout with one lift added, then a session called Workout opens with that lift.
7. Given a due session, when Skip today is tapped, then the session card is gone, the row says "Skipped, back tomorrow", and today's reminder is cancelled.
8. Given a skip, when the row is tapped and Skip today is tapped again, then the session is back as it was before, including a picked saved workout.
9. Given a pick or a skip, when the app is killed and reopened the same day, then it is kept; after 04:00 it is gone.
10. Given a sheet opened by touch, then no focus ring is drawn on any row.
11. Given an open session, a sick pause and a check-in together, then the open session shows; after it ends, Paused; then the check-in.
12. Given a free plan with the first check-in used, on Monday, then the check-in card does not show and the next rule applies.
13. Given 4 matching opens, or 5 on 2 days, or 5 of 10 for one screen, then no learned card shows.
14. Given location denied, then rules 5 to 7 never match and Today never asks for location.
15. Given 362 min asleep, woke 05:12, usual wake 06:47, target 480, then the line is "1h 58m short · woke 1h 35m earlier than usual".
16. Given a night without stages, then two lanes show and no deep or REM line.
17. Given Health off at 07:10, then the food card shows and no sleep numbers appear.
18. Given the largest text size, then every row of both sheet pages can be reached by scrolling and nothing is cut off.
19. Given airplane mode, then every state above still works.

## 12. Where older boards disagree
- `Learn-Rules`, row "Always": says "Same spot, same height". Now: same spot, as tall as its content.
- `Learn-Lab`: still shows the Plates link and "Lighter Upper" as the default.
- `Recovery`, `Coach`, `Coach-Week`, `Sheet-Usuals` (its picture of Today), `One-Load-Rules`, `New-Today` and the row note still say or draw the old automatic lighter day or red Recover styling. This spec wins.

## 13. Options weighed
Picked: one sheet with a second page. Rejected: a full-screen workout list (loses the day behind it), and swipe-to-skip on the card (hidden, and easy to do by accident).
For sleep, picked the four-lane night. Rejected: a ring of stage shares (hides when you woke), and a score out of 100 for sleep (a second score beside recovery).

## 14. Needs the owner
Nothing.

## 15. Assumptions
- Minutes for saved workouts are estimates (55, 52, 52, 50). The app computes them from sets and rest.
- 17:40 as the fallback training time, the 45 min window and the count limits are starting values.
- `Session.dc.html` (sports lane) is where non-lifting sessions start. `Today-Climb` links to it.
- Shorter run (2 mi) is passed to Run through `day_choice`; the Run screen on the canvas does not show it yet.
- Stage bars on the boards are made up to match the totals on `Recovery`.
