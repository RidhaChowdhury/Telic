# Sports: setup, week, session and progress for any main sport

**Settled on December 29. If this file differs from [PRD.md](../PRD.md) or [joined.md](joined.md), they win.**

- Release 1: any sport with steps, a clock and effort. The climb, swim, round and score pads come in R1.1 (X33).
- Lifting, mobility and the week are in Release 1 in full.

## 1. Purpose
Telic must work end to end for a person whose main sport is not lifting or running. A person has an ordered list of sports. The first is the main sport. Everything follows that order. Shared facts (sports, shapes, load, words): [sports.md](sports.md), part B; every table there is part of this spec.

Three directions were considered for logging. Picked: **one session screen whose middle changes by sport**. Not picked: a separate screen for each sport (dozens of screens, and most sports would never get one); a form to fill in afterwards (nothing to use during the session, so it feels like paperwork).

## 2. Age check (adults only at launch)
Screens: `Welcome` (Continue), `Welcome-Age`, `Welcome-Under`. All three live in `Welcome.dc.html` (`start`: hello, age, under).

- Comes right after Welcome. Nothing is read, sent or created before it: no Apple Health request, no account, no device id, no analytics event.
- Question: "When were you born?" with Month, Day, Year. The screen never says what age is needed and never pre-fills a year. Numbers only; the cursor moves on when a box is full; Backspace in an empty box goes back.
- Under the boxes: "You're 31." so a typing slip is seen, or "That date doesn't exist. Check it once more." for an impossible or future date, or more than 120 years ago. Continue is off until the date is real.
- **18 or over today** (birthday counts, device calendar, local time zone): continue to Apple Health. Store `profile.birthDate` (yyyy-mm-dd) on the phone; the server gets `birthYear` and `isAdult: true` with the account.
- **Under 18:** the stop screen. No Back, no button, no link, swipe back off. Text as drawn: kind, no shame, points to a parent, coach or doctor, says nothing was saved.
- Nothing is stored about them. The typed values are cleared from memory at once. The only trace is a boolean in memory, `ageStop`, alive until the app process ends; while it is true every route opens the stop screen, including deep links and notifications. It is not written to disk, keychain, logs, crash reports or analytics. Consequence, accepted: closing and reopening the app asks again. FTC staff advise a technical way to stop a child from backing up and changing the answer (link below); the in-memory flag is that. Writing a flag to disk would hold better but would store something about a minor.
- Apple Health: if a date of birth read later is under 18, show the same stop, delete everything local from this run, and delete the account if one was made.
- Changing the birth date in Settings to under 18 does the same, after "Telic is for people 18 and over. Changing this closes your account and deletes your data." with Cancel.
- Declared Age Range (Apple): where `AgeRangeService.shared.isEligibleForAgeFeatures` is true, or `requiredRegulatoryFeatures` contains `.declaredAgeRangeRequired`, call `requestAgeRange(ageGates: 18)` before the birth date question. `upperBound` under 18: stop screen. `lowerBound` 18 or more: go to the question as usual. Declined, unavailable or an error: go to the question. Needs the `com.apple.developer.declared-age-range` entitlement and a small Swift module; iOS 26 and later. Texas rules for new Apple Accounts took effect June 4, 2026.
- App Store Connect: age rating answers must match an 18+ app. The owner sets this.

## 3. Screens and states

| Screen | Files | States |
|---|---|---|
| Welcome, age | above | hello, age empty, age valid, impossible date, stop, dark |
| What do you do? | `Sport-1-Intake`, `Sport-Intake-Dark` | from Apple Health (list pre-filled), nothing found (empty list), search, no match, goal sheet open, dragging, row removed |
| Goal setup | `Goal-*` (11 copies of one file), `Train-Step` | direction, pace, week suggested, own week by weekday, own week next in line, coach voice, last look, set, dark, large text |
| Lifting days | `Fit-App`, `Fit-1-Time`, `Goal-Plan` | lifts 1 to 6 days a week; no lifting: one question, where |
| Week | `Week-C-Deck`, `Week-Sports`, `Week-C-Block`, `Day-C-Deck` | sport day, lifting day, mixed day, rest, new day, editing a day, block of weeks, dark |
| Session | `Session`, `Session-Swim`, `Session-Done`, `Session-Dark` | ready, easier, live (6 pads), paused, done, discard, dark, large text |
| Progress | `Progress`, `Progress-Sports` and wrappers | their sports in order, new, behind, no weight, dark, large text |

Loading: these screens draw from the phone's own store, so there is no spinner; a value that is not there yet shows nothing. Offline: everything here works offline and syncs later. Health denied: the sports list starts empty, nothing says "error". Large text: text scales 1.35 as drawn; above that, steps and rows wrap and the page scrolls, the main button stays put.

## 4. Interactions
**Sports list.** Tap a tile or search result to add. Drag the six dots to sort; first row is "Your main thing". X removes. Tap a row for its goal: options by shape (table in [sports.md](sports.md), part B 7), one choice, minus and plus change the number. No goal is fine. At most 12 sports.
**Goal limits.** Grade V0 to V14 step 1; times a week 1 to 7; swim distance 200 to 5,000 yd step 100; 100 yd in 1:00 to 4:00 step 5 s; ride 5 to 200 mi step 5; 5K 15:00 to 45:00 step 15 s; run 1 to 50 mi step 1; 2,000 m row 6:00 to 14:00 step 5 s; minutes a week 30 to 600 step 15; date 2 to 52 weeks ahead step 1 week. Metric users get metric steps (100 m, 5 km, 1 km).
**First guess at days.** Main sport 3, second 2, others 1, walking 5, a "times a week" goal uses its own number, at most 7 sessions. Then the person changes it.
**Spacing.** Place sports in order. For each, try the seven rotations of its even pattern and take the lowest cost: 1 for each session already on the day, 0.3 for each neighbouring or same-day session that leans on the same part. Leans: climb and row pull; swim push; lift all; run, ride and unknown legs; mobility none. After setup the full table (`Split-Sheet`) judges the week.
**Own week.** People who lift pick how they split it; everyone else lands on their week, filled in, by weekday or next in line.
**Week.** Bars at the bottom are days, height is minutes, red is next. A sport day lists its steps, then what it leans on (0 to 3 bars, "A little", "Some", "A lot"). Tap a step to edit the day in the day sheet. Plus adds a day: their sports, Lifting, Something else, Rest. Start opens the right screen. In a block, lifting adds sets, long sessions of other sports grow 10% a week at most, the last week is lighter for all.
**Session, ready.** Steps for today, "Make it easier" (half the time, hard part gone, same sport; tap again to go back), last three times, Start.
**Session, live.** Clock counts from start time, not ticks, so it survives a locked phone. Bars on top fill by planned minutes. Pads:
- *Climb:* minus and plus change the grade; Fell or Sent logs a try; rest counts up from the last try; the last try can be taken back; tries are drawn as dots by grade.
- *Sets* (swim, row): a check for each piece; tap again to clear. Total so far is large.
- *Rounds:* 5:00 on and 1:00 off, set in Settings; a sound and a strong haptic at each end; End round skips ahead.
- *Score:* tap a side to add one, minus takes one back.
- *Count* (rounds of a workout, ski runs). *Clock* for the rest.
Down arrow leaves it running (Live Activity and a Resume card on Today). Finish goes to Done.
**Session, done.** Time in 5 minute steps and distance in 100 yd or m steps (0.5 for mi and km) can be fixed. Effort 1 to 10, tap again to clear. What it used follows effort: 3 or less caps parts at 1, 4 to 6 caps at 2, 9 or 10 raises the highest part to 3. Last line gives a record if there is one, then advice for tomorrow. It advises; it never moves the plan. Discard needs a second tap within 3 seconds.
Done returns to where the session was started (on the canvas it goes to Progress so the result can be seen).
**Progress.** Top chart is the body goal if there is one, else the main sport's goal as a path to its date, else sleep. Rows: sports in order, then Recovery, Sleep, Food, Weekly check-in. A sport with no sessions in 8 weeks drops out until it is done again. The number for each shape is in [sports.md](sports.md), part B 4.
**Fourth tab** is Coach until Crew ships (X18 in [DECISIONS.md](../DECISIONS.md)).

## 5. Data
```ts
type SportId = string;                    // 'climb', 'swim', 'pickleball', or 'custom:<slug>'
type Shape = 'climb'|'swim'|'ride'|'run'|'lift'|'row'|'foot'|'court'|'field'|'rounds'|'mixed'|'flow'|'snow'|'plain';
interface Sport { id: SportId; name: string /* 1..24 */; order: number /* 0 = main */; aim: Aim | null; fixedDays: number[] /* 0..6 */; }
interface Aim { kind: 'grade'|'often'|'far'|'fast'|'minutes'|'date'|'strong'|'muscle'|'support'|'fun'; value: number | null; unit: string | null; by: string | null /* yyyy-mm-dd */; }
interface PlannedSession { id: string; sport: SportId; kind: string | null; amount: number | null; unit: 'min'|'mi'|'km'|'yd'|'m'|null; grade: string | null; poolLength: number | null; }
interface PlanDay { id: string; weekday: number | null /* null = next in line */; name: string /* 1..24 */; lifts: PlannedLift[]; sessions: PlannedSession[]; }
interface Session { id: string; sport: SportId; kind: string | null; startedAt: string; endedAt: string; activeSec: number /* 0..86400 */;
  distanceM: number | null; effort: number | null /* 1..10 */; source: 'telic'|'health'; healthId: string | null; editedAt: string; version: number;
  detail: { tries?: { grade: string; sent: boolean; at: number }[] /* max 200 */; sets?: { label: string; meters: number; done: boolean }[] /* max 100 */; rounds?: { done: number; onSec: number; offSec: number }; score?: { us: number; them: number }; count?: number }; }
```
- `profile.focus` is removed. Migration: lifting -> [lift]; running -> [run]; hybrid -> [lift, run]; general -> [].
- Load = activeSec / 60 x effort. No effort: easy 3, moderate 5, hard 8 from the planned kind, stored as `effortGuessed: true`.
- Parts table, steps, names and shapes are pure functions. A working version of each is in the script of `Session.dc.html` (`sesName`, `sesMin`, `sesLoad`, `sesSteps`, `shapeOf`): move them to `src/domain/sports/` with tests.
- Grades are stored as text in the scale used. Scales: V and YDS first; Font and French next.
- Duplicates: a Telic session and a Health workout of the same type starting within 2 minutes count once; Telic's detail wins, Health fills heart rate, energy and distance if empty.
- Sync: last edit wins per record, with `editedAt` and `version`; the server rejects a lower version.

Apple Health types are in [sports.md](sports.md), part B 4. Read `workoutEffortScore` (iOS 18 and later) as effort when the session has none.

## 6. Server and third parties
No new service. `sports`, `plan_days` and `sessions` join the synced tables. No AI is needed for any screen here. Swim lengths, ride power and heart rate come through Apple Health; the phone alone does not count swims. Icons are Lucide (ISC licence, some from Feather under MIT; keep both notices; https://lucide.dev/license) plus a few of our own.

## 7. Acceptance checks
1. **Given** a fresh install, **when** Welcome opens, **then** no Health request, account or network call has happened before a birth date of 18 or over is accepted.
2. **Given** today is the person's 18th birthday, **when** they continue, **then** they go on. The day before, they get the stop.
3. **Given** the stop screen, **when** they swipe back, open a deep link or tap a notification, **then** the stop screen stays; and nothing about them is on disk, in logs or on the server.
4. **Given** 02/30/2012, **then** Continue is off and the date message shows.
5. **Given** swimming, biking and pickleball in that order, **when** setup ends, **then** the last look reads "swim 3 times, ride twice and play pickleball once", and the week holds exactly those sessions with no lifting question asked.
6. **Given** climbing first and one lifting day, **then** Lifting days allows 1 day, and the lifting day is not next to a climbing day when a free day exists that avoids it.
7. **Given** a person who does not lift, **then** the words lift, set, rep, gym and bench do not appear on Today, Week, Session, Progress or Settings.
8. **Given** a sport typed by hand, **then** it can be planned, started, logged with minutes and effort, and seen in Progress.
9. **Given** a live climb, **when** V5 is logged Fell, Fell, Sent, **then** Done shows two open dots and one filled at V5; if V5 beats the old best it says so.
10. **Given** a session with effort 3, **then** no part shows more than "A little".
11. **Given** the phone is locked for 20 minutes in a session, **then** the clock is right when it opens.
12. **Given** Recover today, **then** the planned session is still there and the easier one is offered; nothing changes until the person picks.
13. **Given** biking is dragged above climbing, **then** Today, Week, Progress and Settings list biking first at once.
14. **Given** a Telic swim and the same swim from a watch, **then** it counts once and shows the watch's distance if Telic had none.
15. **Given** an old profile with focus hybrid, **when** the app updates, **then** sports are lifting then running and no question is asked.

## 8. Settings it adds
Your sports (order, goals, add, remove, fixed days) in Training. Under each sport: units and grade scale (climbing), pool length (swimming), round and rest length 1:00 to 10:00 and 0:15 to 3:00 (fighting), end-of-round sound. Usual training time. Birth date in About you.

## 9. Needs the owner
- App Store age rating, and the Declared Age Range capability on the app id, before the January 2 sign-in.
- A physio or coach to look over the parts table. It is our judgment. See DECISIONS, card 2.

## 10. Assumptions
Sample people, dates and numbers are invented. Fixed days (a class or league night the plan never moves) are in the data and settings but not drawn on a screen in this pass. Bike speed 15 mph, run 10 min a mile, swim 0.024 min a yard until their own sessions say otherwise. Session steps are plain starting points, not a training programme. Nothing was tested on a phone: haptics, sounds, Live Activity and VoiceOver are described, not proven.

## 11. Sources
- Apple workout types https://developer.apple.com/documentation/healthkit/hkworkoutactivitytype and quantity types https://developer.apple.com/documentation/healthkit/hkquantitytypeidentifier
- Declared Age Range https://developer.apple.com/documentation/declaredagerange/requesting-people-share-their-age-range-with-your-app
- Texas rules in effect June 4, 2026 https://ppc.land/apple-activates-texas-sb-2420-age-rules-for-app-store-after-injunction-lifted/ (news report; check Apple's own notice before submission)
- Neutral age question and not letting a child back up https://ftc.gov/tips-advice/business-center/guidance/complying-coppa-frequently-asked-questions
- Session effort method https://pmc.ncbi.nlm.nih.gov/articles/PMC5673663/
- Others in [sports.md](sports.md), part B 10.

# Part B. Sports, the shared facts

Used by every screen. Read it before writing copy, picking an example or ordering a list.

Source: `Sport-1-Intake`, `Sport-Depth`, `Sport-Day-Sheet`, `Split-Sheet`, plus the links at the end.

### 1. The rule in one paragraph

Telic is for people who train, whatever they do. A person has **one main sport and any number of others, in their own order**. Every list, card, icon, goal, chart and example follows that order. No sport is the default, and nothing on a shared screen may assume there is a barbell or a run. Lifting is the deepest logger because it needs the most typing, not because it matters more. If a person does not do a sport, they never see its rows, its settings or its words.

### 2. Who Telic is for (brand)

- On the App Store: "Telic: AI Health Coach".
- One line: **Telic plans your week around everything you do.**
- Longer: Climb and lift. Swim, bike and run. Soccer twice a week and yoga on Sunday. Tell Telic what you do and which one matters most. It plans the week, reads your recovery and sets your food around it.
- For people with one sport: same app, same depth, no empty rows for sports they do not do.
- For people who just want to move more: walking counts as a main sport.
- Never "hybrid athlete". It has come to mean lifting plus running, so it leaves most people out. Never "athlete" as a label for the user either. Say "you".
- When you give an example of a mix, use three different sports and lead with one that is not lifting or running.

### 3. Support levels

| Level | Means | Which |
|---|---|---|
| **1. Own screens** | A live screen made for it, its own history and progress | Lifting (`One-Workout`), Mobility (`Mobility`). From R1.2 also Running, Biking, Walking and Hiking (`Run` with `sport`) |
| **2. Session screen, own numbers.** From R1.1; minutes and effort in R1 | One shared live and log screen, `Session.dc.html` (live on the canvas), that changes its numbers, taps and progress by sport | Climbing, Swimming, Indoor rides, Rowing, Racket sports, Team sports, Fighting, CrossFit, HYROX and classes, Yoga and Pilates, Dance, Snow, Paddling |
| **3. Session screen, minutes and effort** | Same screen with a clock and how hard it was. The screen says so and does not invent more | Everything else in the 369-name library, and anything the person types |

**On top of every level:** a finished workout of any type in Apple Health shows up with its time, energy, heart rate and distance where Apple has one. All levels plan the same way, count in the week the same way and feed recovery the same way. Level is about how much you can log, never about how much it counts. Never show a level, a badge or "limited support" to the user.

### 4. The sports

`id` is what code and data use. On the canvas, library sports carry an `own-` prefix (`own-hiking`); drop it in the app. "Shape" is the set of fields; a new sport is one row that points at a shape.

| id | Name / one session | Level | Shape | Numbers it logs | What progress shows | Apple Health type | Distance type |
|---|---|---|---|---|---|---|---|
| `climb` | Climbing / Climb | 2 | climb | kind (boulder, top rope, lead, board), grade, sent or not, tries, minutes | hardest grade sent, sends a week | `climbing` | none |
| `swim` | Swimming / Swim | 2 | swim | pool length, lengths or distance, kind, minutes | pace per 100, distance a week | `swimming` | `distanceSwimming` |
| `bike` | Biking / Ride | 1 | ride | distance, minutes, kind, climbing | distance a week, longest ride, threshold power if Apple has it | `cycling` | `distanceCycling` |
| `run` | Running / Run | 1 | run | distance, minutes, kind, pace, splits | best 5K, distance a week | `running` | `distanceWalkingRunning` |
| `lift` | Lifting / the workout's own name | 1 | lift | sets, reps, weight, RPE or RIR | estimated max per lift, sets per muscle | `traditionalStrengthTraining`, `functionalStrengthTraining`, `coreTraining` | none |
| `mobility` | Mobility / Mobility | 1 | flow | routine, minutes | minutes a week | `flexibility`, `cooldown`, `preparationAndRecovery` | none |
| `row` | Rowing / Row | 2 | row | distance in m, minutes, split per 500 m | 2,000 m split, distance a week | `rowing` | `distanceRowing` |
| `walk`, `hike` | Walking, Hiking / Walk, Hike | 1 | foot | distance, minutes, climbing, pack weight if any | minutes a week, longest hike | `walking`, `hiking` | `distanceWalkingRunning` |
| `tennis`, `pickleball`, `padel`, `badminton`, `squash`, `racquetball`, `table-tennis` | its own name | 2 | court | kind (match, drills, lesson), games won and lost if they want, minutes | hours a week, matches played | same name; padel is `other` | none |
| `soccer`, `basketball`, `volleyball`, `rugby`, `hockey`, `football`, `ultimate` and the rest | its own name | 2 | field | kind (game, practice, pickup), minutes played | games and minutes a week | same name (`americanFootball`, `discSports`) | none |
| `bjj`, `boxing`, `muay-thai`, `mma`, `wrestling`, `judo`, `karate` | its own name | 2 | rounds | kind (class, sparring, bag, drills), rounds x minutes | rounds a week, classes a week | `boxing`, `kickboxing`, `wrestling`, else `martialArts` | none |
| `crossfit`, `hyrox`, `hiit`, `bootcamp`, `circuits` | its own name | 2 | mixed | kind (for time, most rounds, every minute, class), result, lifts if they add them | sessions a week, best time on a workout done before | `crossTraining`, `highIntensityIntervalTraining`, `functionalStrengthTraining` | none |
| `yoga`, `pilates`, `barre`, `tai-chi` | its own name | 2 | flow | style, minutes | minutes a week | `yoga`, `pilates`, `barre`, `taiChi` | none |
| `dance` and its styles | its own name | 2 | flow | style, class or practice, minutes | hours a week | `cardioDance`, `socialDance` | none |
| `ski`, `snowboard` | Skiing / Ski day | 2 | snow | runs, minutes | days this season | `downhillSkiing`, `snowboarding` | `distanceDownhillSnowSports` |
| `xc-ski`, `skate` | its own name | 2 | ride | distance, minutes | distance a week | `crossCountrySkiing`, `skatingSports` | `distanceCrossCountrySkiing`, `distanceSkatingSports` |
| `kayak`, `canoe`, `sup` | its own name | 2 | ride | distance, minutes | distance a week | `paddleSports` | `distancePaddleSports` |
| `wheelchair` | Wheelchair / Push | 2 | ride | distance, minutes | distance a week | `wheelchairRunPace`, `wheelchairWalkPace` | `distanceWheelchair` |
| `triathlon` | Triathlon | 3 today | its parts | logged as swim, bike and run on one day | each part's own | `swimBikeRun` with `transition` | per part |
| anything else | the name they typed | 3 | plain | minutes, how hard | minutes a week | nearest type, else `other` | none |

Icons: the ones in `Sport-1-Intake` (`ICON` and `SIGN`). Lifting dumbbell, running footprints, swim waves, bike, climb mountain, mobility figure, ball, racket, shield for fighting, music note for dance, snowflake, pulse for classes, target. **Never use the dumbbell to mean "training" in general.** For training in general use the pulse line.

### 5. How a session counts (one way, every sport)

After any session the person gives one effort number, 1 to 10. Skipping is fine: kind fills it in (easy 3, moderate 5, hard 8), marked as a guess.

1. **Load** = minutes x effort. One number for the week, all sports added. Used for "this week against your usual". This is the session-RPE method; it has been checked in swimming, cycling, rowing, tennis, team sports, combat sports and lifting.
2. **Parts** = 0 to 3 for legs, pulling and grip, chest and shoulders, heart and lungs. Used to space hard days. Never added up and never shown as a score.
3. **Sets per muscle**: only lifting makes sets. Other sports never fill set bars, and set bars show only if the person lifts.

| Session | Legs | Pull, grip | Chest, shoulders | Heart, lungs |
|---|---|---|---|---|
| Lifting, by sets for that part | 1 to 3 sets 1, 4 to 7 sets 2, 8+ sets 3 | same | same | 0 |
| Easy run | 1 | 0 | 0 | 1 |
| Long run | 3 | 0 | 0 | 2 |
| Tempo, intervals, race | 3 | 0 | 0 | 3 |
| Easy or indoor ride | 1 | 0 | 0 | 1 |
| Long ride | 2 | 0 | 0 | 2 |
| Hills or bike intervals | 3 | 0 | 0 | 3 |
| Easy swim, drills | 0 | 1 | 1 | 1 |
| Swim intervals | 0 | 2 | 3 | 3 |
| Open water | 0 | 2 | 3 | 2 |
| Boulder, lead, board | 1 | 3 (2 under 45 min) | 1 | 1 |
| Top rope | 1 | 2 | 1 | 1 |
| Row, easy / hard | 1 / 2 | 1 / 3 | 0 / 1 | 1 / 3 |
| Walk | 0 | 0 | 0 | 1 |
| Hike, under / over 2 h | 1 / 3 | 0 | 0 | 1 / 2 |
| Racket: drills / match | 1 / 2 | 1 / 1 | 1 / 2 | 1 / 2 |
| Team sport: practice / game | 2 / 3 | 0 | 0 (rugby 2) | 2 / 3 |
| Boxing, kickboxing class / sparring | 1 / 2 | 0 / 1 | 2 / 3 | 2 / 3 |
| Grappling class / sparring | 1 / 2 | 2 / 3 | 1 / 2 | 2 / 3 |
| CrossFit, HYROX, HIIT: class / race | 2 / 3 | 2 / 2 | 2 / 2 | 3 / 3 |
| Yoga: gentle / power | 0 / 1 | 0 | 0 / 1 | 0 / 1 |
| Dance class | 2 | 0 | 0 | 2 |
| Ski, snowboard day | 3 | 0 | 0 | 1 |
| Paddling: easy / hard | 0 | 1 / 3 | 1 / 2 | 1 / 2 |
| Anything typed | easy 1, moderate 2, hard 3 for the parts they pick | same | same | same |

Rows from Row down are new and are **our own judgment**, like the earlier ones. A physio or coach should look at them.

**Parts to muscles** (body map, "something hurts"): legs = quads, hamstrings, glutes, calves. Pull, grip = back, biceps, forearms. Chest, shoulders = chest, shoulders, triceps. Heart, lungs = none.

**Into recovery.** The score does not change by sport: it is HRV, resting heart rate and sleep only (`docs/scoring.md`). Load and parts change the *advice*, and show as a reason in plain words: "Soccer last night. Legs need a day." "Two hard climbs in three days. Give your grip a rest."

**Into the week.** Main sport first, on the days it needs. Days the person says are fixed (league night, a class) never move. Others fill in around it. Two 3s on the same part never sit on neighbouring days. Recover day: the session gets easier or shorter, in its own sport, never cancelled for them. A missed day is let go.

**Into food.** The day's target follows load, not the name of the sport. "Lift day" becomes "training day".

**Into goals.** Direction (gain, hold, lose) is about the body. What to get better at is one line per sport, main sport first (section 7).

### 6. Words

| Not this | This |
|---|---|
| hybrid, hybrid athlete | leave it out, or name their sports |
| lifting and running (as what Telic does) | training, or everything you do |
| Training focus: Lifting, Running, Both, General | **Your sports**, the ordered list from setup |
| Heavy lift, Heavy day | the session's own name, or "Hard session" |
| Lift day, lifting day (on a shared screen) | training day, or the session's name |
| Lift, Lifts (as a tab, row or button for all training) | Training, or Session |
| Start lift, Your lift is ready | Start, or "Start Boulder" |
| Usual lift time | Usual training time |
| Lift lighter, Start lighter | Go easier (lifting screens may keep "lighter") |
| Rest day because you lifted | Rest day |
| How long do you lift? | How long do you train? |
| lifters, runners, athletes | you, people |
| cardio (for everything that is not lifting) | the sport's name |
| workout in the gym | session |
| Gym, for the place setting | Places you train (gym, wall, pool, court, track, home) |

Inside the lifting, running or mobility screens, their own words stay. "Workout" is fine for a lifting session. "Session" is the word for any sport.

### 7. One goal line per sport (goals, Progress, weekly check-in)

| Shape | Get better at | Number and first target shape |
|---|---|---|
| climb | Send a grade | "V5 by April" |
| swim | A distance or a pace | "1,500 yd without stopping", "1:45 per 100 yd" |
| ride | A distance | "Ride 60 mi by May" |
| run | A time or a distance | "5K in 25:00" |
| lift | A lift, or more muscle | "Bench 225" |
| row | A time | "2,000 m in 8:00" |
| foot | Minutes or a hike | "150 min a week" |
| court, field, rounds, flow | Show up, or be ready for a date | "Twice a week", "Ready for Mar 7" |
| mixed | A race or a workout's time | "HYROX on May 9" |

### 8. Sample people (invented) for boards

- **Default for anything new or changed:** climbs first, then bikes, lifts, mobility. Mon Lead climb 90 min · Tue Easy ride 45 min · Wed Lower body 45 min · Thu Boulder 2 h · Fri Mobility 20 min · Sat Long ride 30 mi · Sun Rest. Usual training time 18:00.
- **Second:** soccer first (game Sat, practice Tue and Thu), lifts Mon and Wed, yoga Sun.
- **Third:** swims first (Mon, Wed, Fri), bikes Sat, runs Tue.
- **Fourth:** walks first, yoga twice.
- The existing lifter (Upper, Lower, Push, Pull, Legs, 171.6 lb) stays on lifting screens. Do not redo their numbers. A shared screen needs at least one state that shows somebody else.

### 9. Icons and order, quick checks

1. Swap the main sport to swimming. Does any word, icon or number on your screen become wrong? Fix it.
2. Does a list put Lifting first because of code order? Sort by the person's order.
3. Is an empty state "Log your first lift"? Say "Log your first session".
4. Does a chart need sets to fill? Hide it for people who do not lift.

### 10. Sources

- Apple workout types: https://developer.apple.com/documentation/healthkit/hkworkoutactivitytype
- Apple distance and effort types: https://developer.apple.com/documentation/healthkit/hkquantitytypeidentifier
- Session effort x minutes, 36 validity and reliability studies across sports: https://pmc.ncbi.nlm.nih.gov/articles/PMC5673663/
- Strength then endurance in one session helped leg strength about 7%, no difference for size or fitness: https://pmc.ncbi.nlm.nih.gov/articles/PMC5752732/
- Team sport players gained strength while also doing intervals, 7 studies: https://pmc.ncbi.nlm.nih.gov/articles/PMC9690105/
- Soccer: legs often still down 72 h after a match: https://pubmed.ncbi.nlm.nih.gov/29098658/
- Climbing: grip strength back by 24 h, felt ready by about 60 h, 9 climbers: https://www.frontiersin.org/articles/10.3389/fspor.2024.1251047/full
- Demand, Garmin 2026: team sports up 55%, racket sports up 38%, strength up 26%, outdoor running flat: https://www.garmin.com/en-GB/blog/how-garmin-users-moved-trained-and-recovered-in-2026/
