# User flows

Every screen, how you get there, how you leave, and what it shows when things go wrong. If a path is not here, do not build it: ask. Criteria are in [PRD.md](PRD.md).

## 1. The map

```mermaid
flowchart TB
  O["First run"] --> T["Today"]
  subgraph Tabs
    T
    P["Progress"]
    A(("+"))
    C["Coach"]
    Y["You"]
  end
  T --> R["Recovery"]
  T --> L["Lift or session"]
  T --> F["Food day"]
  T --> W["Plan"]
  T --> K["Monday check-in"]
  P --> K
  P --> H["Lift history"]
  A --> F
  A --> L
  A --> Q["Water, weight"]
  C --> K
  C --> S["Coach settings"]
  C --> PL["Subscribe"]
  Y --> G["Goal"]
  Y --> ST["Settings"]
```

Tab order: Today, Progress, +, Coach, You. Crew is not in the bar until it ships. The + is Dock, a disc on the bar's top line ([addbutton](specs/addbutton.md)). During a session it carries a ring, and the first row of its sheet resumes it.

## 2. Rules for every screen

| State | What shows |
|---|---|
| Loading | Data on the phone draws at once. Under 300 ms, nothing. Over that, quiet blocks in the shape of the content. No full-screen spinner |
| Empty | One line and one way forward. No picture, no invented example |
| Offline | Everything saved works. One plain line only where something needs signal |
| Error | One line that says what happened, one button to try again. What was typed stays |
| Denied | The feature says what it cannot do, Open Settings, and a way round it |
| First use | The same screen with less on it. No tour |
| Not subscribed | The screen behind stays. The subscribe screen opens on a tap, never by itself, and never in a live session or beside a safety message |

- **Back** returns to where you came from, with its scroll place. A link from a notification puts Today behind it.
- **Sheets** close by pulling down, the X, a tap outside or VoiceOver escape. Closing saves nothing.
- **A session in progress** survives everything: closing the app, a call, a crash, a dead battery.
- **Permissions** are asked for when first needed, never in a row at the start. Apple Health is the one exception.

## 3. First run

```mermaid
flowchart TB
  W["Welcome"] --> B0["When were you born?"]
  B0 -->|under 18| X["Adults only. Stops here"]
  B0 -->|18 or over| H["Apple Health"]
  H --> S["iOS access sheet"]
  S -->|data came| F["What Health found"]
  S -->|nothing came| D["Can't read Health"]
  D -->|Open settings| S
  D -->|Type it in| M["About you, typed"]
  M --> I["What do you do?"]
  F --> I
  I --> G["Goal setup, 5 steps"]
  G --> HS["Hold to set"]
  HS --> SET["Goal set"]
  SET -->|suggest a plan| B["Build a plan, 5 steps"]
  SET -->|own split or no lifting| T["Today, first day"]
  B --> T
```

Nothing is read, sent or created before the birth date is accepted. Where the law asks for it, Apple's age range is asked first.

| Route | Canvas | From | To |
|---|---|---|---|
| `/onboarding` | `Welcome` | First open | Age |
| `/onboarding/age` | `Welcome-Age` | Welcome | Health, or the stop screen `Welcome-Under` |
| `/onboarding/health` | `Health` | Age | Found, or typed |
| `/onboarding/restore` | `Welcome-Restore` | Welcome | Today |
| `/onboarding/found` | `Health-Found` | Health | Sports |
| `/onboarding/sports` | `Sport-1-Intake` | Found | Goal |
| `/goal` | `Goal-1-Direction` | Sports, Settings, You | Set, then plan or Today |
| `/plan-builder` | `Fit-1-Time` | Goal set, Lift, Plan | Plan |

States:

- **Offline:** every step works. Nothing here needs signal.
- **At the end:** one question, may Telic send crash reports. Off until a yes, and never asked again.
- **Already uses Telic:** Welcome, "I already use Telic", sign in, then restore (`Welcome-Restore`): found, restoring, restored, stopped, nothing found, offline. A failed sign-in is `Welcome-Signin-Failed`. Apple Health is asked for again on a new phone.
- **Notifications** are not part of first run. One card on Today asks after the first finished session (`Today-Notify`).
- **Under 18:** `Welcome-Under`. No button, no way back, nothing kept. It holds until the app is closed.
- **Denied:** iOS never says that Health was refused. No data at all is treated as refused.
- **Few nights:** `Health-Found-Few`. **No tracker:** `Health-Found-None`.
- **Left half way:** opens at the same step.
- **Import** opens from Goal setup and returns to it.

Goal setup step by step:

```mermaid
flowchart TB
  A["Step 1: What are you after?"] --> Q{"Direction"}
  Q -->|Cut, Bulk| B["Step 2: Where to?"]
  Q -->|Recomp, Maingain| C["Step 2: How will you know?"]
  Q -->|Maintain| E["Step 2: How much room?"]
  B --> P["Step 3: How fast?"]
  C --> P2["Step 3: How far under or over?"]
  P --> T["Step 4: How do you train?"]
  P2 --> T
  E --> T
  T --> V["Step 5: How should I talk?"]
  V --> Z["Read back, hold to set"]
  A -->|no weight known| N["What do you weigh?"]
  N --> A
  A -->|usual settings| Z
```

Changing a goal later asks only the steps that depend on what changed.

## 4. Today and recovery

```mermaid
flowchart TB
  O["App opens"] --> Q{"Session running?"}
  Q -->|yes| RS["Resume card"]
  Q -->|no| C{"Coach card waiting?"}
  C -->|yes| CC["Paused, hurting or check-in"]
  C -->|no| U{"Pinned or learned?"}
  U -->|yes| LC["The usual card"]
  U -->|no| P["From the plan and clock"]
  RS --> LW["Workout"]
  LC --> D["Do it"]
  P --> D
  O --> CB["Call block"]
  CB --> R["Recovery"]
  R --> FE["How do you feel?"]
  R --> S["Pick the session"]
```

| Route | Canvas | From | To |
|---|---|---|---|
| `/` | `Today-Learned` | Tab, notifications | Everything |
| `/recovery` | `Recovery` | Call block, Progress | Session, Coach |
| `/session/[id]` | `Session` | Today, +, Plan | Where it was started |

States of Today: 3 of 7 nights `Today-Day1`, first score `Today-Day1-Score`, Health off `Today-NoHealth`, partial `Today-Partial`, rest `Today-Rest`, paused `Today-Paused`, skipped `Today-Skipped`, lighter picked `Today-Lighter`, check-in `Today-Checkin`, somebody who climbs `Today-Climb`, hurting `Today-Hurting`, running `Today-Resume`, after `Today-After`, asking once `Today-Ask`.

States of Recovery: calibrating `Recovery-First`, no sleep `Recovery-NoSleep`, no stages `Recovery-NoStages`, partial `Recovery-Partial`, Health off `Recovery-NoHealth`.

- **Offline:** Today draws from the phone. No banner.
- **Health slow:** last night's score shows with its time until the new one is in.
- **A low day:** the planned session is selected. Lighter is one tap beside it.
- **The session sheet** opens from the session's name: the planned one, lighter, mobility, another workout (`Today-Other`), skip today.
- **Skip** has no question. On a rotating plan the session stays next in line, on set weekdays it is let go. Tapping the row again undoes it.
- **A pick or a skip** lasts until 03:59.
- **Session in Release 1:** steps, a clock and effort. The pads for climbs, swims, rounds and scores (`Session-Swim`, `Session-Done`) come in R1.1.

## 5. The + sheet

```mermaid
flowchart TB
  P(("+")) --> S["Log sheet"]
  S -->|usual, plus| D["Logged, check"]
  D -->|tap the check| S
  D -->|1.4 s| T["Back where you were"]
  S --> F["Food search"]
  S --> SC["Scan"]
  S --> W["Water"]
  S --> G["Weight"]
  S --> L["Lift"]
  S --> R["Run or any session"]
  S --> M["Mobility"]
  S -->|drag up| ALL["Everything lately"]
  W -->|Add| T
  G -->|Add| T
```

| Route | Canvas | From | To |
|---|---|---|---|
| `/add` | `Sheet-Usuals` | + on any tab | Loggers |
| `/add/water` | `Water-Sheet` | + sheet, Today | Today |
| `/add/weight` | `Water-Weight` | + sheet, Progress, About you | Today or back |

States: first day `Sheet-1-Day1`, mid-workout `Sheet-1-Workout`, nothing usual yet: icons only. If the bottle cannot draw, a flat outline shows and logging still works.

## 6. Food

```mermaid
flowchart TB
  S["Search"] -->|plus| L["Logged"]
  S -->|name| P["How much"]
  S -->|no match| N["Scan or by hand"]
  S --> C["Scan"]
  N --> C
  N --> H["By hand"]
  C -->|found| P
  C -->|not known| K["Type the label"]
  C -->|camera off| DN["Open Settings or search"]
  K --> P
  S --> PH["Photo, paid"]
  PH -->|none left| PL["Search, scan or subscribe"]
  PH -->|never asked| CO["Photo consent"]
  CO --> PH
  PH --> RV["Check what it found"]
  PH -->|no food, dark, slow| N2["Say so, offer search"]
  RV --> L
  P -->|Add| L
  H -->|Add| L
  L --> D["Food day"]
  D -->|tap a food| P
```

| Route | Canvas | From | To |
|---|---|---|---|
| `/food` | `Food-Day` | Today, Progress, search | Search, item |
| `/food/search` | `Food-Search` | +, Food day, Today | Item, scan |
| `/food/scan` | `Food-Scan` | +, search, Food day | Item |
| `/food/hand` | `Food-Hand` | Search, scan | Food day |
| `/food/item` | `Food-Panel` | Search, scan, day | Back |
| `/food/photo` | `Food-Photo`, `Food-Photo-Plate` | +, search | Food day |

States: offline `Food-Offline`, no match `Food-None`, first day `Food-Search-Day1`, `Food-Day-Day1`, nothing today `Food-Day-Empty`, several foods in one line `Food-Line`, over `Food-Day-Over`, from Health `Food-Day-Health`, a past day `Food-Day-Past`, the week `Food-Day-Week`.

- **Search slow:** own foods show at once, the rest arrive under them.
- **Photo fails or is slow:** one line, and Search beside it. Nothing is logged.
- **Photo, first time:** `Food-Photo-Ask` says who sees it, before the camera opens.
- **Photo of a menu:** `Food-Photo-Menu`, you pick the dishes. **No food in it:** `Food-Photo-None`. Neither counts toward a limit.
- **Free photos used:** `Food-Photo-Used`. **Daily limit:** the photo button dims. Search and Barcode stay in both.
- **No signal:** the photo can wait at the top of search, and is logged at the time it was taken.

## 7. Lifting and the plan

```mermaid
flowchart TB
  L["Lift"] --> W["Workout"]
  L --> PL["Plan"]
  L --> H["History"]
  L -->|no plan| B["Build a plan"]
  L -->|empty workout| PK["Picker"]
  PK --> CR["Create a lift"]
  PK --> W
  PL --> DY["Day"]
  DY --> W
  W --> FN["Finish early?"]
  W --> SM["Finished"]
  FN --> SM
  FN -->|nothing logged| L
  H --> SM
  H --> EX["One lift's history"]
  W --> EX
  H --> IM["Import"]
```

One set:

```mermaid
stateDiagram-v2
  [*] --> Ready
  Ready --> Ready: change weight or reps
  Ready --> NeedReps: Done, no reps
  NeedReps --> Ready: reps typed
  Ready --> Resting: Done
  Resting --> Resting: effort, plus or minus 15 s
  Resting --> Ready: Undo set
  Resting --> NextSet: skip or 0:00
  NextSet --> Ready: same lift
  NextSet --> OtherLift: lift is done
  OtherLift --> Ready
  Resting --> AllDone: last set of the workout
  AllDone --> [*]: Finish
```

| Route | Canvas | From | To |
|---|---|---|---|
| `/lift` | `Lift` | Today, + | Workout, plan, history |
| `/lift/workout` | `One-Workout` | Lift, Today, plan | Summary, Today |
| `/lift/rest` | none, built | The time in the panel | Workout |
| `/lift/picker` | `Picker` | Workout, plan day | Back |
| `/lift/create` | `Create-Exercise` | Picker, plan | Picker |
| `/lift/summary/[id]` | `One-Finished` | Workout, history | Today |
| `/lift/history` | `New-History` | Lift, Progress | Summary, one lift |
| `/lift/exercise/[id]` | `Exercise-History` | History, workout, picker | Back |
| `/plan` | `Week-C-Deck` | Today, Lift, Settings | Day |
| `/plan/[day]` | `Day-C-Deck` | Plan | Workout |
| `/import` | `Import` | History, Today, goal | History |
| `/mobility` | `Mobility` | +, Today | Today |

Sheets in the workout, not routes: All lifts, More, Taken, Note, How to, Last times, Finish early, Plates, target range.

States: no plan `Lift-Empty`, rest day `Lift-Rest`, done `Lift-Done`, lighter `Lift-Lighter`, hurting `Lift-Hurting`, no history `New-History-Empty`, all lifts removed `One-Removed`.

- **Health write refused:** the summary says so once, with Open Settings. The workout is saved in Telic.
- **Rest alerts off:** one line under the header.

## 8. Coach, check-in and the paid plan

```mermaid
flowchart TB
  C["Coach tab"] --> Q["Quick changes"]
  Q --> FR["Hurts, Sick, I'm back: free"]
  Q --> PD["Travelling, Short on time: paid"]
  FR --> HD["Hold to set, or tap"]
  PD --> HD
  HD --> CL["Set, with a check"]
  CL -->|tap the check| C
  C --> M["Send a message"]
  M --> E{"Paid?"}
  E -->|"no, and no free ones left"| PL["Subscribe"]
  E -->|yes or free try| K{"AI consent?"}
  K -->|never asked| CS["Consent"]
  CS -->|Not now| C
  CS -->|Allow| AN
  K -->|yes| AN["Answer"]
  AN --> PR["Card: before and after"]
  PR -->|Hold| CL
  PR -->|Leave it| C
  PL -->|bought| K
  PL -->|Keep using free| C
  M -->|red flag words| HP["Help, from the phone"]
```

The order is fixed: paid or free try first, then consent, then send. Help skips both. There is one chat, and every screen opens the same one.

| Route | Canvas | From | To |
|---|---|---|---|
| `/coach` | `Coach`, `Coach-Sheet` | Tab, any "Ask coach" | Settings, subscribe |
| `/check-in` | `Coach-Week` | Today, Progress, Coach | Today |
| `/subscribe` | `Plan` | A paid feature, Your plan | Back to what was blocked |
| `/settings/plan` | `Plan-Active`, `Plan-Expired` | Settings | Apple's own page |
| `/consent/[kind]` | `Coach-First`, `Food-Photo-Ask`, `Settings-Account` for backup; places not drawn | First coach message, photo, backup, place | Back |

The coach has no microphone button of its own in Release 1: the iPhone keyboard already dictates.

States of Coach: before consent `Coach-First`, free try `Coach-Free`, answering, stopped, offline `Coach-Offline` (the message waits and is sent once), service down, lighter model `Coach-Lite`, daily guard reached, red flag `Coach-Red`, a photo `Coach-Photo`, paused, each quick change. There is no weekly cap. Of the check-in: no changes `Coach-Week-None`, too little logged `Coach-Week-Thin`, one change `Coach-Week-Simple`, easier week `Coach-Week-Easy`, set `Coach-Week-Set`.

The paid screen is `/subscribe`. `/plan` is the training plan.

States of Subscribe: loading, prices did not load, waiting for Apple, failed, waiting for approval, already owned, bought, restored, nothing to restore. Closing it returns to the same screen with nothing lost.

```mermaid
stateDiagram-v2
  [*] --> Free
  Free --> Buying: tap buy
  Buying --> Free: cancelled or failed
  Buying --> Waiting: needs approval
  Waiting --> Paid: approved
  Buying --> Paid: bought
  Free --> Paid: restored
  Paid --> Ending: renewal off
  Ending --> Paid: renewal on
  Ending --> Free: period ends
  Paid --> Grace: card failed
  Grace --> Paid: card fixed
  Grace --> Free: grace ends
  Paid --> Free: refunded
```

## 9. Progress, You and settings

```mermaid
flowchart TB
  P["Progress"] --> W["Weigh in"]
  P --> K["Check-in"]
  P --> H["Lift history"]
  P --> R["Recovery"]
  P --> F["Food week"]
  Y["You"] --> G["Goal"]
  Y --> SI["Sign in with Apple"]
  Y --> S["Settings"]
  S --> A["13 areas, with search"]
  A --> AC["Account"]
  A --> PV["Privacy and data"]
  A --> SUB["Your plan"]
  PV --> SW["Switch per category"]
  PV --> EXP["Export"]
  PV --> DEL["Delete everything"]
  S --> GY["Places you train"]
  DEL --> OB["First run"]
```

| Route | Canvas | From | To |
|---|---|---|---|
| `/progress` | `Progress` | Tab | Rows open their screens |
| `/you` | `You`, without the figure until R1.2 | Tab | Goal, settings |
| `/settings` | `Settings` | You | An area |
| `/settings/[area]` | `Settings-*` | Hub, links from features | Hub |
| `/settings/delete` | inside `Settings-Privacy` | Privacy | First run |
| `/gyms` | `Gym-Page` | Settings, workout header | A place |
| `/gyms/[id]` | `Gym-One` | Gyms, workout | Back |

Areas: `profile`, `display`, `training`, `lifting`, `today`, `food`, `recovery`, `coach`, `notifications`, `privacy`, `account`, `plan`, `about`. Adding `?at=rest` opens an area at that section.

States of Settings:

- **Loading:** none. Settings are read before the first paint.
- **Offline:** switches work. Only rows that need signal dim, with "Needs signal".
- **iOS permission off:** one banner with Open iOS Settings.
- **Search with no match**, **nothing changed**, **export failed**: one line each.
- **Destructive actions** ask inside the row.

States of Gyms: no places `Gym-None`, location off (the usual place is used), somewhere new, two places close together `Gym-Which`. Every home, work or hotel place stays private.

States of Progress: day 4 `Progress-New`, never weighed `Progress-NoWeight`, a gap `Progress-Gap`, behind `Progress-Behind`, no weight goal `Progress-Simple`, somebody who climbs first `Progress-Sports`.

## 10. After Release 1

| Route | Canvas | Release | Needs first |
|---|---|---|---|
| `/crew`, `/crew/[person]`, `/join/[code]` | `Crew` | R1.1 | Someone to read reports within a day |
| `/crew/live/[id]` | `Crew-Live` | R1.2 | Crew |
| `/run`, `/run/[id]` | `Run`, `Run-Map`, `Run-Share` | R1.2 | A test build outdoors |
| Map search, shared list and reports, inside `/gyms` | `Gym-App` | LATER | Data |
| `/you/figure` | `Avatar-Edit` | R1.2 | Nothing |
| `/food/place/[id]` | `Menu-App` | LATER | Data |
| `/medicine` | `Glp-App` | HELD | Company, clinician, lawyer |

```mermaid
flowchart TB
  C["Crew"] -->|signed out| S["Sign in with Apple"]
  S --> E["Nobody yet"]
  E --> I["Invite"]
  I --> P["Invite sent"]
  J["Invite link"] --> JO["What they will see"]
  JO -->|Join| L["Crew list"]
  P --> L
  L --> F["A friend"]
  F --> SH["What they see"]
  F --> RM["Mute, remove, report"]
  L --> W["The week"]
```

```mermaid
stateDiagram-v2
  [*] --> Ready
  Ready --> Finding: GPS not ready
  Finding --> Ready
  Ready --> Running: Start
  Running --> AutoPaused: stopped moving
  AutoPaused --> Running: moving again
  Running --> Paused: Pause
  Paused --> Running: Resume
  Paused --> Done: Finish
  Running --> Done: Finish
  Done --> [*]: Done or Discard
```

These routes do not exist in the Release 1 build. A link to one opens Today.

## 11. Dead ends and gaps in the designs

**Drawn, but nothing opens them**

| Screen | Fix |
|---|---|
| `Glp-App` | No Medicine row on You. Leave out: held |
| `Menu-App` | The real + sheet has no menu row. Leave out: later |
| `Machine-History` | Only the machine sheet links to it. R1.2 |
| `Coach-Hurts` from a workout | Add "This hurts" to the lift's More sheet |
| `Gym-App` after a workout | One-Finished does not ask. R1.2 |

**Drawn, but not in Release 1:** Crew, Run's live screen, the figure on You, the session pads, "Find places near me" and "Search by name" in Build a plan and Gyms.

**Needed for Release 1, not drawn**

| Screen | Why |
|---|---|
| Consent for places | Asked before a place's name and equipment are backed up |
| Location question for Today's places | Needed before Today can say "At the gym" |
| Backup failed | One row in Account |
| Photo too blurry | Same form as too dark |
| Crash reports: yes or no | Asked once, at the end of first run |

Build these from the parts in DESIGN_SYSTEM. They follow `ConsentSheet` and `StateLine`.

**Loops and small breaks**

- `Routines` is still linked from Settings, Lifting. The plan replaced it, so that row opens the plan.
- Settings, Food sends all four targets to goal setup. A person who only wants more protein has no way to do it.
- `Import` "I'll come back when it arrives" needs a row in History, or the kept place is lost.
- `Health-Denied` cannot know that access was refused, only that nothing came.
- The Sick sheet has no date. Today must ask again, or training stays paused for good. Pick: ask after 5 days.

## 12. Full route table for Expo Router

```
src/app/
  _layout.tsx            stack, providers, link handling
  +not-found.tsx         opens Today
  (tabs)/
    _layout.tsx          Today, Progress, +, Coach, You
    index.tsx            Today
    progress.tsx         was trends.tsx
    log.tsx              the + button, never a screen
    coach.tsx            was crew.tsx in the bar
    you.tsx
  onboarding/
    index.tsx  age.tsx  restore.tsx  health.tsx  found.tsx  sports.tsx
  goal.tsx
  plan-builder.tsx
  plan/index.tsx  plan/[day].tsx
  check-in.tsx
  recovery.tsx
  add/index.tsx  add/water.tsx  add/weight.tsx      sheets
  food/index.tsx  search.tsx  scan.tsx  hand.tsx  item.tsx  photo.tsx
  session/[id].tsx                                  any sport
  mobility.tsx
  lift/index.tsx  workout.tsx  rest.tsx  picker.tsx  create.tsx  history.tsx
  lift/summary/[id].tsx  lift/exercise/[id].tsx
  import.tsx
  gyms/index.tsx  gyms/[id].tsx
  consent/[kind].tsx                                sheet
  subscribe.tsx                                     modal
  settings/index.tsx  settings/[area].tsx  settings/delete.tsx
```

| Kind | Routes | Behaviour |
|---|---|---|
| Tab | `/`, `/progress`, `/coach`, `/you` | Keep their scroll place |
| Sheet | `/add*`, `/consent/*`, `/food/item` | Pull down closes |
| Full screen, no swipe back | `/lift/workout`, `/session/[id]`, `/onboarding/*` | Leave only by its own buttons |
| Modal | `/subscribe`, `/lift/picker`, `/food/scan` | X closes |
| Push | Everything else | Swipe back |

Links from outside: `telic://` opens Today, `telic://recovery`, `telic://lift/workout`, `telic://check-in`, `telic://coach?at=<message>`. The old `?focus=recovery` and `?focus=workout` keep working.

A notification or link cannot pass the stop screen for under 18.

Going away: `/food` as a search screen, `/workout`, `/scan`, `/lift/routines`, `/lift/routine/[id]`, `/lift/program/[id]`, `/lift/import`, `/crew` in the bar. Each redirects to its new address for one release.

## 13. Every canvas screen

357 light boards and 132 dark ones. A star means it has a dark copy. Seven old ones that are being deleted are not listed.

**`/`**

`Today-After`* after the lift · `Today-After-Hurting` shoulder out, after the lift · `Today-Ask`* asking once · `Today-Checkin`* Monday check-in · `Today-Climb` somebody who climbs · `Today-Day1`* first day · `Today-Day1-Score`* first day with a score · `Today-Hurting` asks if the shoulder still hurts · `Today-Large` large text · `Today-Learned`* at the gym · `Today-Lighter` lighter picked · `Today-Lunch` lunch at work · `Today-Mobility` mobility picked · `Today-Morning`* morning at home · `Today-Morning-Good` morning, a full night · `Today-Morning-Large` morning, large text · `Today-Morning-NoSleep` morning, no sleep recorded · `Today-Morning-NoStages` morning, no sleep stages · `Today-Night` at night · `Today-NoHealth` Health not connected · `Today-Other` another workout · `Today-Partial` HRV missing · `Today-Paused`* paused · `Today-Rest` a rest day · `Today-Resume`* workout in progress · `Today-Resume-Hurting` shoulder out, workout in progress · `Today-Run` a run day · `Today-Session`* pick the session · `Today-Skipped` skipped · `Today-SoFar`* scrolled to so far

**`/add`**

`Sheet-1-After`* · `Sheet-1-All`* · `Sheet-1-Day1`* · `Sheet-1-Due`* · `Sheet-1-Large`* · `Sheet-1-Logged`* · `Sheet-1-Morning`* · `Sheet-1-Night`* · `Sheet-1-Workout`* · `Sheet-Usuals`*

**`/add/water`**

`Water-Sheet`*

**`/add/weight`**

`Water-Weight`*

**`/check-in`**

`Coach-Week`* · `Coach-Week-Easy` easier week · `Coach-Week-Large` large text · `Coach-Week-None` no changes · `Coach-Week-Set`* week 3 is set · `Coach-Week-Simple` one change · `Coach-Week-Thin` not enough logged · `Coach-Week-Why`* the numbers behind food

**`/coach`**

`Coach`* · `Coach-Back`* back from a pause · `Coach-First` before it reads anything · `Coach-Free` free taste · `Coach-Hurts`* something hurts · `Coach-Hurts-Large` something hurts, large text · `Coach-Lite` lighter model · `Coach-Offline` offline · `Coach-Photo` food from a photo · `Coach-Red` red flag symptoms · `Coach-Sheet` opened from Recovery · `Coach-Sick`* sick · `Coach-Time`* short on time · `Coach-Travel`* travelling

**`/crew`**

`Crew`* · `Crew-Challenge` a challenge together · `Crew-Empty`* nobody yet · `Crew-Finish` last week final · `Crew-Join` joining Dev · `Crew-Large` large text · `Crew-New` new challenge · `Crew-Offline` offline · `Crew-Pending` invite sent · `Crew-See` who sees what · `Crew-Start` signed out · `Crew-Week` the week

**`/crew/[person]`**

`Crew-Friend`* Maya · `Crew-Friend-Dev` Dev · `Crew-Friend-Large` Maya, large text · `Crew-Friend-Quiet` Maya not synced since Sunday · `Crew-Share`* what Maya sees

**`/crew/live/[id]`**

`Crew-Live`* · `Crew-Live-Lost` signal lost · `Crew-Live-Set` Dev's turn

**`/food`**

`Food-Day`* · `Food-Day-Day1` first day · `Food-Day-Empty`* nothing logged yet · `Food-Day-Group` foods eaten together · `Food-Day-Health` from Apple Health · `Food-Day-Large` large text · `Food-Day-Lift`* a food in the air · `Food-Day-Named` naming the meal · `Food-Day-Over` over the target · `Food-Day-Past` yesterday · `Food-Day-Removed` removed, with Undo · `Food-Day-Week`* the week

**`/food/hand`**

`Food-Hand` typed in by hand

**`/food/item`**

`Food-Panel`* how much · `Food-Panel-Edit`* fix an entry · `Food-Panel-Grams` how much in grams · `Food-Panel-Large` how much, large text · `Food-Panel-Meal` a saved meal

**`/food/photo`**

`Food-Photo` the camera · `Food-Photo-Ask` first time · `Food-Photo-Menu` · `Food-Photo-None` no food in it · `Food-Photo-Plate`* what’s on the plate · `Food-Photo-Used` free ones used

**`/food/place/[id]`**

`Menu-App`

**`/food/scan`**

`Food-Scan`* first time · `Food-Scan-Denied` camera off · `Food-Scan-Found`* found · `Food-Scan-Live` looking · `Food-Scan-Miss` not in Telic

**`/food/search`**

`Food-Line` several foods in one line · `Food-None` no match · `Food-Offline` offline · `Food-Results` typing · `Food-Results-Logged` logged in one tap · `Food-Search`* · `Food-Search-Day1`* first day · `Food-Search-Large` large text

**`/goal`**

`Goal-1-Direction`* · `Goal-7-Set`* · `Goal-Large-Own` large text · `Goal-Own-Cycle`* next in line · `Goal-Own-Week`* by weekday · `Goal-Path-Sheet` · `Goal-Sheet-Access` taps, large text · `Goal-Sheet-Directions` · `Goal-Sheet-Haptics` · `Goal-Sheet-Numbers` turns, spec changes · `Goal-Slide-Play`* · `Train-A-Landing`*

**`/gyms`**

`Gym-Add` · `Gym-App`* · `Gym-Arrive` · `Gym-Large` large text · `Gym-None` · `Gym-Page`* from You · `Gym-Travel` · `Gym-Which`

**`/gyms/[id]`**

`Gym-One`

**`/import`**

`Import`* · `Import-Columns` · `Import-Done` · `Import-File`* · `Import-Found`* · `Import-Steps`* · `Import-Strava` by email

**`/lift`**

`Lift`* · `Lift-Block` block mode · `Lift-Done`* done today · `Lift-Empty` no plan · `Lift-Hurting` shoulder out · `Lift-Large` large text · `Lift-Lighter`* lighter Upper · `Lift-Rest`* rest day

**`/lift/create`**

`Create-Exercise`* · `Create-Exercise-Filled` filled

**`/lift/exercise/[id]`**

`Exercise-History`* · `Machine-History`

**`/lift/history`**

`New-History`* · `New-History-Empty` empty · `New-History-Large` large text

**`/lift/picker`**

`Picker`* · `Picker-Added` two added · `Picker-Browse`* browsing · `Picker-Filter` filtered · `Picker-Large` large text · `Picker-None` no match · `Picker-Search` searching

**`/lift/summary/[id]`**

`One-Finished`* · `One-Finished-Hurting` shoulder out · `One-Finished-Past`* from history

**`/lift/workout`**

`Gym-Taken`* · `Machine-Play` · `One-Finish-Early`* · `One-How`* · `One-Hurting` shoulder out · `One-Lighter`* · `One-List`* · `One-Load-C` · `One-Next`* next lift · `One-Options`* · `One-Pair-A`* shared rounds · `One-Plates`* · `One-Removed` with Undo · `One-Rest`* · `One-Set`* · `One-Sort`* · `One-Superset`* · `One-Superset-Rest`* resting · `One-Taken`* · `One-Trash`* · `One-Workout`*

**`/medicine`**

`Glp-App`* · `Glp-Checkin`* two weeks after a new dose · `Glp-Checkin-Large` large text · `Glp-Evening` · `Glp-Fast` losing too fast · `Glp-Feel` · `Glp-Food` protein first · `Glp-Food-Plain` calories hidden · `Glp-Help` · `Glp-Large` large text · `Glp-Late` · `Glp-Late-Sheet` what happened · `Glp-Light-Week` · `Glp-Little`* · `Glp-Logged`* where · `Glp-Missed` · `Glp-Page` from You · `Glp-Pill` · `Glp-Pregnant` Pregnant turned on · `Glp-Progress-Large` large text · `Glp-Quiet` · `Glp-Recovery` relearning your usual · `Glp-Setup` · `Glp-Setup-Filled` filled from Apple Health · `Glp-Stop` · `Glp-Stopped` seven weeks after stopping · `Glp-Today` dose due · `Glp-Under-18` under 18 · `Glp-Week`

**`/mobility`**

`Mobility`* · `Mobility-Done` done · `Mobility-Hold` holding · `Mobility-Large` large text · `Mobility-Last` last stretch · `Mobility-Side` switched side

**`/onboarding`**

`Welcome`*

**`/onboarding/age`**

`Welcome-Age` · `Welcome-Under`

**`/onboarding/found`**

`Health-Found`* · `Health-Found-Few` a few nights · `Health-Found-None` no tracker

**`/onboarding/health`**

`Health`* · `Health-Denied` not allowed · `Health-Sheet` access sheet · `Health-Type`* type it in

**`/onboarding/sports`**

`Sport-1-Intake`*

**`/plan`**

`Day-C-Deck`* day · `Week-C-Block` block of weeks · `Week-C-Deck`* week · `Week-Sports` week, climbing first

**`/plan-builder`**

`Fit-1-Time`* · `Goal-Plan` after goal setup

**`/progress`**

`Progress`* · `Progress-Behind` behind the path · `Progress-Gap` ten days without a weigh-in · `Progress-Large` large text · `Progress-New` day 4 · `Progress-NoWeight` never weighed in · `Progress-Simple` no weight goal · `Progress-Sports` climbing first · `Progress-Start`* from the first day · `Progress-Week` since last week

**`/recovery`**

`Recovery`* · `Recovery-Day1`* first day with a score · `Recovery-Feel`* how you feel · `Recovery-First`* night 3 of 7 · `Recovery-Large` large text · `Recovery-NoHealth` Health off · `Recovery-NoSleep` no sleep recorded · `Recovery-NoStages` no sleep stages · `Recovery-Partial` no HRV · `Recovery-Scrub`* a good night, Dec 13

**`/run`**

`Run`* · `Run-Auto` · `Run-Done`* · `Run-Done-First` · `Run-Hike` · `Run-Indoor` · `Run-Live`* · `Run-Live-Large` large text · `Run-Map` · `Run-No-Location` · `Run-Offline` no map · `Run-Paused` · `Run-Ride` dark · `Run-Share` · `Run-Split` · `Run-Walk` · `Run-Watch` · `Run-Weak`

**`/session/[id]`**

`Session`* any sport · `Session-Done` done · `Session-Swim` swim

**`/settings`**

`Settings`* · `Settings-Search` search

**`/settings/about`**

`Settings-About`*

**`/settings/account`**

`Settings-Account`*

**`/settings/coach`**

`Settings-Coach`* Coach · `Settings-Coach-Memory` Coach, what it remembers

**`/settings/display`**

`Settings-Display`*

**`/settings/food`**

`Settings-Food`*

**`/settings/lifting`**

`Settings-Lifting`*

**`/settings/notifications`**

`Settings-Notifications`*

**`/settings/plan`**

`Plan-Active` Pro on · `Plan-Expired` Pro ended · `Settings-Plan`

**`/settings/privacy`**

`Settings-Privacy`*

**`/settings/profile`**

`Settings-About-you`*

**`/settings/recovery`**

`Settings-Recovery`*

**`/settings/today`**

`Settings-Today`* Today · `Settings-Today-NoPlaces` Today, location off · `Settings-Today-Off` Today, learning off

**`/settings/training`**

`Settings-Training`*

**`/subscribe`**

`Plan`* plan and purchase · `Plan-Large` large text · `Plan-Taste` free taste counter

**`/you`**

`You`* · `You-Large` large text

**`/you/figure`**

`Avatar-Edit`* · `Avatar-Looks` · `Avatar-Time` then, now and goal

**Old screens, do not build**

`Food`* · `New-Today` · `Rest` · `Routine-Editor` · `Routines` · `Scan` · `Summary`* · `Summary-Edit`

**Rules and parts, not screens**

`Add-Button` · `Avatar-Bodies` · `Avatar-Figure` · `Bottle-Build` · `Bottle-Catalog` · `Bottle-Rules` · `Fit-App` · `Fit-Rule` · `Food-Find` · `Glp-Research` · `Glp-Rules` · `Gym-Data` · `Gym-Research` · `Gym-Rules` · `Learn-Lab` · `Learn-Research` · `Learn-Rules` · `Machine-Kit` · `Machine-Sheet` · `Menu-Checks` · `Menu-Data` · `One-Load-Rules` · `Sheets-Compare` · `Sheets-Feel` · `Sheets-Research` · `Split-Sheet` · `Sport-Day-Sheet` · `Sport-Depth` · `Train-Step` · `Water-Sheet-Motion`

**Lock Screen and Dynamic Island (pictures)**

`Dynamic-Island` · `Lock-Screen`

