# Data

The parts between "made by" marks come from `src/contracts`, `docs/contracts/db` and `server/migrations`. Change the contract, then run `npm run contracts:write`. If this page and the code disagree, the code wins.

## 1. The shape of it

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  S["Screen: a workout<br/>with its sets"] -->|split| H["session record"]
  S -->|split| T["set records"]
  H --> R[("records<br/>on the phone")]
  T --> R
  R -->|"changed rows,<br/>after a yes"| D[("records<br/>in D1")]
  R -.-> L["tables that<br/>never leave"]
```

- `kind` and `id` name a record. `day`, `at` and `parent` are copies of fields inside the JSON, so a list can be found without reading it.
- `dirty = 1` means "changed since the last backup". There is no separate outbox table to keep in step.
- `version` is the server's number for the copy this one came from. `edited_at` is when the person made the change.
- A deleted record keeps its row, empty, until the server has heard about it.
- Of two copies the later edit counts, for the whole record. The profile, the prefs and the lifting settings hold many answers each, so there the phone goes by the field: it keeps what they were before it changed them, and when that copy was edited (`bases` in `kv`). It does so also while the copy waits to be sent again, as after a no. Against a copy older than that one, which has not seen it, the later edit counts for the whole record. So does one that was changed and not backed up before the update to release 1, because what had changed in it is not known. One limit is left: what a phone had already sent, and a no deleted before the other phone read it, can still give way to that phone's later copy. Closing it needs an edit time for each field. A recovery check that does not say how the person felt takes that from the other copy.
- The list of lifts is part of the workout, so there the later edit counts too. But no logged set may disappear with it. A lift that only the other copy has, and that still has sets once everything was read, goes back into the workout after the others. Until then it waits in `bases`. A lift that was removed stays away, because its sets were removed with it.
- After a yes, on this phone or another, a phone reads all the server holds before it sends, and then sends only what the server lacks or has older. A no keeps every edit time, so they still say which copy is right.

**Check, never clean.** Zod checks a record when it is saved, sent and received. The stored JSON stays exactly as it came, so a field written by a newer app is not lost by an older one.

**A damaged row** does not keep the log shut. It is set aside as it was, in `damaged` in `kv`, and the rest opens. The next sync then reads from the start, so a copy the server has comes back.

## 2. Units and times

| Thing | Stored as |
|---|---|
| Weight, length, water | kg, cm, ml |
| Distance | km |
| Effort of a set | reps left, 0 to 4 in half steps. RPE is 10 minus that |
| Effort of a session | 1 to 10, and whether it was a guess |
| An instant | UTC with milliseconds, `2026-12-29T19:26:00.000Z` |
| A day | the person's own calendar day, `2026-12-29`, worked out on the phone |
| Unknown | `null`, never 0 |

## 3. Every kind of record

`(one)` means there is one per person. Releases use the names in `acceptance.json`.

<!-- made:records-table -->
| Kind | Shape | Release | Yes it needs | Coach may read |
|---|---|---|---|---|
| `profile` (one) | Profile | R1 | body | yes |
| `prefs` (one) | LearnedPrefs | R1 | training | yes |
| `lifting` (one) | LiftingSettings | R1 | training | yes |
| `sports` (one) | SportList | R1 | training | yes |
| `setting` | SettingValue | R1 | training | yes |
| `session` | SessionRecord | R1 | training | yes |
| `set` | SetRecord | R1 | training | yes |
| `routine` | Routine | R1 | training | yes |
| `program` | Program | R1 | training | yes |
| `exercise` | Exercise | R1 | training | yes |
| `week` (one) | WeekPattern | R1 | training | yes |
| `planned` | PlannedSession | R1 | training | yes |
| `day_choice` | DayChoice | R1 | training | yes |
| `reminder` | Reminder | R1 | training | yes |
| `situation` | Situation | R1 | training | yes |
| `change` | PlanChange | R1 | training | yes |
| `health_workout` | HealthWorkout | R1 | training | yes |
| `food` | FoodEntry | R1 | food | yes |
| `own_food` | OwnFood | R1 | food | yes |
| `target` (one) | FoodTarget | R1 | food | yes |
| `water` | WaterEntry | R1 | food | yes |
| `bottle` | Bottle | R1 | food | **no** |
| `check` | RecoveryCheck | R1 | recovery | yes |
| `day` | DaySummary | R1 | recovery | yes |
| `night` | Night | R1 | recovery | yes |
| `measure` | BodyMeasure | R1 | body | yes |
| `goal` | GoalRecord | R1 | body | yes |
| `coach_prefs` (one) | CoachPrefs | R1 | training | yes |
| `coach_memory` | CoachMemory | R1 | training | yes |
| `coach_summary` (one) | CoachSummary | R1 | training | yes |
| `coach_message` | CoachMessage | R1 | training | yes |
| `gym` | Gym | R1 | places | yes |
| `figure` (one) | FigureLook | R1.2 | body | **no** |
| `route` | Route | R1.2 | location | **no** |
| `photo` | ProgressPhoto | LATER | photos | **no** |
| `medicine` | Medicine | HELD | medicine | **no** |
| `medicine_log` | MedicineLog | HELD | medicine | **no** |
<!-- /made -->

### Their fields

`?` means the field may be missing, on records made before it existed. `id`, `day` and `time` are the shapes above.

<!-- made:record-shapes -->
**Profile**

```
sex                  male / female, or null
birthYear            whole 1900 to 2100, or null
heightCm             number 50 to 260, or null
weightKg             number 20 to 400, or null
targetWeightKg       number 20 to 400, or null
goal                 lose / maintain / gain
intensity            gentle / steady / push
focus                lifting / running / hybrid / general
activity             low / moderate / high
weightUnit           lb / kg
workoutTime          HH:MM, or null
notificationsPerDay  whole 0 to 3
waterTargetMl        number 0 to 10000
noLossTargets        yes or no
```

**LearnedPrefs**

```
onSkippedWorkout  push / adjust, or null
onMissedFood      tighten / let-go, or null
snoozed           map
```

**LiftingSettings**

```
activeProgramId  text up to 120, or null
seeded           yes or no
askEffort        yes or no
restSec          { compound, two-muscle, isolation }
warmupRestSec    whole 0 to 1800
sound            yes or no
lockScreen       yes or no
focusAlerts      yes or no
bar              { lb, kg }
plates           { lb, kg }
```

**SportList**

```
sports  list of { id, name, aim, fixedDays }, max 12
```

**SettingValue**

```
value  text up to 500 or number or yes or no or list of text up to 200 or number, max 100
```

**SessionRecord**

```
id               id
kind             lift / run / mobility / sport
title            text up to 300
day              day
startedAt        time
endedAt          time, or null
run              RunLog, or null
mobility         MobilityProgress, or null
notes            text up to 2000
program?         { programId, routineId, dayIndex, week, deload, lighter? }, or null
rest?            { startedAt, endsAt, afterExercise, afterSet }, or null
lastSet?         { exercise, set }, or null
upNext?          text up to 120, or null
health?          { status, workoutId, kcal }, or null
changesAnswered? yes or no
importKey?       text up to 300
sportId?         sport id
sport?           SportLog, or null
effort?          Effort, or null
plannedId?       id, or null
gymId?           id, or null
liveId?          id, or null
exercises        list of { key, name, exerciseId?, plan?, swappedFor?, note?, skipped?, later?, machineId? }, max 60
```

**SetRecord**

```
id           id
weightKg     number 0 to 700, or null
reps         whole 0 to 1000, or null
done         yes or no
kind?        work / warmup
rir?         number 0 to 4, steps of 0.5, or null
style?       drop / failure
drop?        { weightKg, reps }
dropping?    yes or no
reopened?    set / drop
sessionId    id
exerciseKey  text up to 120
order        whole from 0
```

**Routine**

```
id         id
name       text up to 120
exercises  list of ExercisePlan, max 60
order      number
```

**Program**

```
id        id
name      text up to 120
kind      list / rotation / block
days      list of text up to 120, or null, max 60
position  whole from 0
lastDay   day, or null
block     { weeks, week, done }, or null
```

**Exercise**

```
id                text up to 120
name              text up to 200
liftType          compound / two-muscle / isolation
equipment         text up to 120
lowerBody         yes or no
primaryMuscles    list of text up to 120, max 20
secondaryMuscles  list of text up to 120, max 20
custom?           yes or no
repRange?         [whole from 0, whole from 0]
```

**WeekPattern**

```
mode  weekdays / cycle
days  list of list of { sportId, title, style, minutes, distanceKm, grade, routineId, fixed }, max 6, max 14
```

**PlannedSession**

```
id          id
day         day
order       whole from 0
sportId     sport id
routineId   text up to 120, or null
title       text up to 200
style?      text up to 120, or null
minutes     number 0 to 1440, or null
effort      easy / moderate / hard, or null
sets?       map
distanceKm? number 0 to 1000, or null
fixed       yes or no
status      planned / done / skipped
offer       { title, style?, minutes, effort, sets?, distanceKm?, reason, from }, or null
```

**DayChoice**

```
day        day
sportId    sport id
plannedId  id, or null
pick       full / lighter / mobility
routineId  text up to 120, or null
skipped    yes or no
```

**Reminder**

```
id     id
text   text up to 60
day    day
time   HH:MM
state  set / sent / cancelled
```

**Situation**

```
id       id
kind     hurting / sick / travel / short-on-time
from     day
until    day, or null
detail   list of text up to 120, max 10
minutes  whole 5 to 180, or null
```

**PlanChange**

```
id          id
at          time
by          coach / check-in / situation / you
area        foodLog / session / week / foodTarget / reminders / goal / memory
tool        text up to 60, or null
input       any
summary     text up to 120
why         text up to 200, or null
permission  ask / tell
status      waiting / applied / put-back / declined / failed / overtaken / expired
decidedAt   time, or null
putBackAt   time, or null
after       list of { kind, id, body }, max 60
before      list of { kind, id, body }, max 60
```

**HealthWorkout**

```
id          id
day         day
start       time
end         time
activity    text up to 120
minutes     number 0 to 1440
kcal        number 0 to 20000, or null
distanceKm  number from 0, or null
avgHr       number 20 to 260, or null
source      text up to 120
```

**FoodEntry**

```
id        id
day       day
at        time
meal      breakfast / lunch / dinner / snack
item      FoodItem
quantity  number 0 to 1000
source    search / line / barcode / recent / quick / photo / label / own / menu / coach
unit?     text up to 20
group?    id
guess?    { low, high }, or null
```

**OwnFood**

```
id     id
kind   food / meal
item   FoodItem
parts? list of { item, quantity }, max 50
```

**FoodTarget**

```
from        day
kcal        number 0 to 20000
proteinG    number 0 to 5000
carbsG      number 0 to 5000
fatG        number 0 to 5000
adjustKcal  whole -1000 to 1000
basis       { sex, restingKcal }
```

**WaterEntry**

```
id      id
day     day
at      time
ml      number 1 to 20000
vessel  text up to 120, or null
```

**Bottle**

```
id         id
name       text up to 120
shape      text up to 120
ml         number 100 to 5000
color      text up to 120
catalogId  text up to 120, or null
```

**RecoveryCheck**

```
day       day
viewedAt  time, or null
feel      whole 1 to 5, or null
waterMl   number 0 to 20000
```

**DaySummary**

```
day         day
score       number 0 to 100, or null
band        push / maintain / recover, or null
confidence  full / partial / calibrating / none
hrvMs       number 0 to 500, or null
hrvKind     sdnn / rmssd, or null
restingHr   number 20 to 200, or null
steps       whole from 0, or null
activeKcal  number 0 to 20000, or null
trainedMin  number 0 to 1440
load        number from 0, or null
kcal        number 0 to 20000, or null
proteinG    number 0 to 5000, or null
waterMl     number from 0, or null
```

**Night**

```
day        day
start      time
end        time
asleepMin  number 0 to 1440
inBedMin   number 0 to 1440
source     text up to 120
stages     list of { at, min, stage }, max 400
```

**BodyMeasure**

```
id      id
kind    weight / body-fat / waist / neck / shoulders / chest / hips / thigh / calf / arm
day     day
at      time
value   number 0 to 700
source  typed / apple-health
```

**GoalRecord**

```
id             id
direction      lose / recomp / maintain / maingain / gain / dirty
startedOn      day
endedOn        day, or null
startWeightKg  number 20 to 400, or null
landKg         { low, high }, or null
pace           { low, high }, or null
watch          list of strength / waist / weight / photo, max 4
holds          yes or no
better         list of { sportId, text, by }, max 20
```

**CoachPrefs**

```
enabled        yes or no
instructions   list of { id, text, on, blocked }, max 10
memoryEnabled  yes or no
may            { foodLog, session, week, foodTarget, reminders, goal }
see            { recovery, training, food, body, places, cycle, photos }
tone           direct / plain / warm
length         short / regular / detailed
numbers        yes or no
reach          { enabled, maxPerDay, morning, session, weekly, offTrack, food }
keepHistory    forever / 1y / 90d
```

**CoachMemory**

```
id          id
kind        fact / preference / constraint / pattern / event
text        text up to 120
from        said / fixed / pattern
messageId   id, or null
createdAt   time
lastUsedAt  time, or null
until       day, or null
status      live / older
replaces    id, or null
```

**CoachSummary**

```
throughMessageId  id
text              text up to 2400
madeAt            time
```

**CoachMessage**

```
id        id
at        time
turnId    id, or null
from      you / coach / system
kind      text / tool / card / safety / note
text      text up to 4000
about     { kind, id, label }, or null
changeId  id, or null
facts?    list of [text up to 120, text up to 120], max 30
origin    typed / voice / chip / reach, or null
reach?    { kind, place }, or null
tier      full / lighter / rules, or null
status    sent / queued / failed / stopped
photo?    text up to 120, or null
```

**Gym**. Never holds where the place is. The pin is in the phone-only table `pins`

```
id             id
name           text up to 40
kind           gym / home / work / hotel / park / pool / wall / track / court
listedId       text up to 100, or null
unit           lb / kg
usual          yes or no
visitingUntil  day, or null
facts          { len, lap, grade }
bars           { barbell, trap, ez }
plates         list of { size, pairs }, max 20
dumbbells      { top, step, missing }, or null
pieces         list of Piece, max 80
spotPlates     list of { spot, sizes }, max 40
```

**FigureLook**

```
build        male / female / neutral
shape        mine / plain
withFriends  yes or no
look         map
```

**Route**

```
id    id
line  text up to 20000
```

**ProgressPhoto**

```
id     id
day    day
at     time
pose   front / side / back
bytes  whole
```

**Medicine**

```
id         id
name       text up to 120
form       shot / pill
every      day / week
weekday    whole 0 to 6, or null
startedOn  day
stoppedOn  day, or null
```

**MedicineLog**

```
id          id
medicineId  id, or null
day         day
at          time
dose        text up to 120, or null
spot        text up to 120, or null
feels       list of text up to 120, max 10
note        text up to 2000, or null
```

**Effort**

```
value    whole 1 to 10
guessed  yes or no
```

**ExercisePlan**

```
key         text up to 120
exerciseId  text up to 120
name        text up to 200
liftType    compound / two-muscle / isolation
equipment   text up to 120
lowerBody   yes or no
sets        whole 0 to 30
repMin      whole 0 to 200
repMax      whole 0 to 200
stepKg      number 0 to 700, or null
restSec     whole 0 to 1800, or null
warmups     whole 0 to 5, or null
superset    text up to 120, or null
lastSet?    drop / failure
```

**FoodItem**

```
key              text up to 400
name             text up to 300
brand            text up to 300, or null
servingLabel     text up to 120
perServing       Nutrients
barcode          text up to 32, or null
gramsPerServing? number 0 to 5000, or null
mark?            confirmed / estimate / yours
kind?            basic / brand / dish
source?          usda / maker / chain / off
aka?             list of text up to 60, max 12
usual?           number 0 to 100
popularity?      number 0 to 1
```

**MobilityProgress**

```
routineId  text up to 120
done       list of whole from 0, max 200
```

**Nutrients**

```
kcal      number 0 to 20000
proteinG  number 0 to 5000, or null
carbsG    number 0 to 5000, or null
fatG      number 0 to 5000, or null
```

**Piece**

```
id           id
kind         text up to 120
state        guess / known / broken / off
source       guess / you / logged / crowd / list
count        whole 1 to 50
stack        { top, each, addons }, or null
emptyWeight  number 0 to 200, or null
brand        text up to 120, or null
```

**RunLog**

```
distanceKm    number 0 to 1000, or null
durationSec   number 0 to 604800, or null
indoor?       yes or no
distanceFrom? gps / steps / mixed / typed / watch
elapsedSec?   number 0 to 604800
splits?       list of Split, max 500
pauses?       list of { from, to, auto }, max 500
guesses?      list of { fromKm, toKm }, max 500
climbM?       number from 0, or null
avgHr?        number 20 to 260, or null
avgCadence?   whole 0 to 300, or null
```

**Split**

```
distanceKm  number from 0
sec         number from 0
avgHr       number 20 to 260, or null
```

**SportAim**

```
kind   grade / often / far / fast / minutes / date / strong / muscle / support / fun
value  any
unit   text up to 20, or null
by     day, or null
```

**SportLog**

```
minutes     number 0 to 1440, or null
style       text up to 120, or null
distanceKm? number 0 to 1000, or null
climbM?     number 0 to 20000, or null
poolM?      number 5 to 100, or null
laps?       whole from 0, or null
rounds?     { done, onSec, offSec }, or null
climbs?     list of { grade, scale, sent, at }, max 200
pieces?     list of { label, meters, done }, max 100
score?      { us, them }, or null
count?      whole 0 to 1000, or null
result?     text up to 120, or null
```
<!-- /made -->

## 4. What a person can agree to

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  Q{"Is there a yes<br/>for this kind?"} -->|no| P["Stays on<br/>the phone"]
  Q -->|yes| U["Sent, and checked<br/>again by the server"]
  U --> O["Switched off later"]
  O --> X["Deleted on<br/>the server"]
  X --> P
```

<!-- made:consents -->
| Yes | Covers | Asked | Release |
|---|---|---|---|
| `training` | Sessions, sets, plans, workouts from Apple Health, settings and coach chat | backup screen | R1 |
| `food` | Food and water logs, your own foods, targets | backup screen | R1 |
| `recovery` | Daily scores, HRV, resting heart rate, sleep stages, steps, how you felt | backup screen | R1 |
| `body` | Weight, waist, body fat, height, sex, birth year, goal | backup screen | R1 |
| `heart` | Heart rate, HRV and breathing readings through the day | backup screen | R1.1 |
| `coach` | Your messages, and the facts each answer needs, go to our server, to Cloudflare for sorting and to Anthropic for the answer | first coach message | R1 |
| `food_photo` | The photo goes to our server, to Cloudflare for sorting and to Anthropic for reading, and is not kept | first food photo | R1 |
| `places` | Their names and equipment. Never where they are: pins stay on this iPhone | first place added, if backup is on | R1 |
| `location` | The line and points of runs, walks, hikes and rides | after the first route | R1.2 |
| `crew` | Your name, scores, and the stats you choose, shown to the friends you choose | first time Crew opens | R1.1 |
| `photos` | The photos themselves | first progress photo | LATER |
| `medicine` | Doses and how you felt | first medicine entry | HELD |
| `cycle` | Cycle entries from Apple Health | first cycle entry | HELD |
<!-- /made -->

**Never sent, whatever is switched on:** where a place is, which screens were opened and when, spots marked "Not a gym", the Google sign-in, imported files, and anything in the tables marked "Leaves the phone: never".

## 5. Phone tables, Release 1

SQLite file `telic.db`, through Drizzle.

<!-- made:phone-r1 -->
#### `records`

Every record: food, sessions, sets, plan, goal, coach chat and the rest of the list below. **Kept:** until the person deletes it. Accepted deletions are removed. **Leaves the phone:** per kind, with the yes it needs.

| Column | Type | Rules |
|---|---|---|
| `kind` | text | key 1 |
| `id` | text | key 2 |
| `day` | text | may be null |
| `at` | text | may be null |
| `parent` | text | may be null |
| `body` | text | may be null |
| `version` | integer | default 0 |
| `edited_at` | text |  |
| `deleted` | integer | default 0 |
| `dirty` | integer | default 1 |
| `refused` | text | may be null |

Indexes: `(kind, day)`, `(edited_at) WHERE dirty = 1`, `(kind, parent) WHERE parent IS NOT NULL`.

#### `kv`

Phone-only settings, small marks such as "asked once". **Kept:** until deleted. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `key` | text | key |
| `value` | text |  |
| `updated_at` | integer |  |

#### `consents`

Each yes or no, when, and the wording shown. **Kept:** until the app is erased. **Leaves the phone:** the answers themselves.

| Column | Type | Rules |
|---|---|---|
| `kind` | text | key |
| `granted` | integer |  |
| `at` | text |  |
| `wording` | text |  |
| `sent` | integer | default 0 |

#### `food_cache`

Foods looked up before, for offline use. **Kept:** 90 days since last used. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `key` | text | key |
| `body` | text |  |
| `fetched_at` | text |  |

Indexes: `(fetched_at)`.

#### `notices`

What was planned and sent, to hold the daily limit. **Kept:** 14 days. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `day` | text |  |
| `kind` | text |  |
| `at` | text |  |
| `state` | text |  |

Indexes: `(day)`.

#### `opens`

Which screen was used first, and when, to order Today. **Kept:** 8 weeks, or until Forget is tapped. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `id` | integer | key |
| `at` | text |  |
| `minute` | integer |  |
| `screen` | text |  |
| `first` | integer |  |
| `day_kind` | text |  |
| `place_id` | text | may be null |

Indexes: `(at)`.

#### `pins`

Where a saved place is. **Kept:** with the place. Unnamed ones: 14 days. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `place_id` | text | key |
| `lat` | real |  |
| `lon` | real |  |
| `radius_m` | integer | default 150 |
| `named` | integer | default 1 |
| `used_at` | text |  |

#### `place_choices`

Which of two close places was meant. **Kept:** with the places. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `place_a` | text | key 1 |
| `place_b` | text | key 2 |
| `chosen` | text |  |

#### `place_cards`

The one-time "show this here?" answer, and how often a card was passed over. **Kept:** until Forget is tapped. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `place_id` | text | key 1 |
| `card` | text | key 2 |
| `answer` | text | may be null |
| `ignored` | integer | default 0 |
| `at` | text |  |

#### `coach_turns`

A message on its way, so none is lost or sent twice. **Kept:** until answered. **Leaves the phone:** as a coach message.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `message_id` | text |  |
| `state` | text |  |
| `partial` | text | may be null |
| `tries` | integer | default 0 |
| `started_at` | text |  |

#### `photo_queue`

Food photos waiting for signal, 5 at most. **Kept:** until read, or 7 days. **Leaves the phone:** as a food photo.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `file` | text |  |
| `taken_at` | text |  |
| `tries` | integer | default 0 |

#### `coach_fts`

Word search over the chat. **Kept:** with the messages. **Leaves the phone:** never.

#### `v1_food_entries`

The table before release 1, kept so the move can be undone. **Kept:** dropped one release later. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `day` | text |  |
| `at` | text |  |
| `body` | text |  |

Indexes: `CREATE INDEX food_entries_day ON "v1_food_entries" (day)`.

#### `v1_workout_sessions`

Same. **Kept:** same. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `day` | text |  |
| `started_at` | text |  |
| `ended_at` | text | may be null |
| `body` | text |  |

Indexes: `CREATE INDEX workout_sessions_day ON "v1_workout_sessions" (day)`.

#### `v1_recovery_checks`

Same. **Kept:** same. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `day` | text | key |
| `body` | text |  |
<!-- /made -->

## 6. Server tables, Release 1

Cloudflare D1, database `telic`. `person_id` always comes from the token, never from the request.

<!-- made:server-r1 -->
#### `people`

One row per person: Apple id if signed in, first name, adult or not. **Kept:** until deleted. Nameless and unused: 30 days.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `apple_sub` | text | may be null |
| `name` | text | may be null |
| `adult` | integer | may be null |
| `created_at` | text |  |
| `seen_at` | text |  |

#### `devices`

Phones and the hash of their token. **Kept:** until the account is deleted or 18 months unused. Signing out keeps the row, because what was sent before release 1 hangs on it, and puts `ended:` and its id in place of the hash.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `token_hash` | text |  |
| `account_id` | text | may be null, accounts |
| `created_at` | text |  |
| `person_id` | text | may be null, people |
| `seen_at` | text | may be null |

Indexes: `CREATE INDEX devices_account ON devices(account_id)`, `(person_id)`.

#### `records`

The backup: one row per record. **Kept:** until deleted. Deleted rows stay as empty rows until the account is deleted, also after a no, and a removed workout empties its sets too, whenever they were edited.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `id` | text | key 2 |
| `kind` | text |  |
| `version` | integer |  |
| `edited_at` | text |  |
| `seq` | integer |  |
| `body` | text | may be null |
| `deleted` | integer | default 0 |
| `device_id` | text | may be null |
| `received_at` | text |  |

Indexes: `(person_id, kind)`, `(person_id, seq, id)`, `(person_id, json_extract(body, '$.sessionId')) WHERE kind = 'set'`.

#### `version_floors`

After a no: the highest version that was deleted of each kind, so a new record starts above it. No id, no text. **Kept:** until the account is deleted.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `kind` | text | key 2 |
| `version` | integer |  |

#### `sync_clock`

One counter that orders every change. **Kept:** always.

| Column | Type | Rules |
|---|---|---|
| `id` | integer | key |
| `seq` | integer |  |

#### `consents`

What each person agreed to. **Kept:** until the account is deleted.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `kind` | text | key 2 |
| `granted` | integer |  |
| `at` | text |  |
| `wording` | text |  |

#### `counts`

How often something happened on a day, such as the plan sheet opening. No person, no phone. **Kept:** 13 months.

| Column | Type | Rules |
|---|---|---|
| `day` | text | key 1 |
| `name` | text | key 2 |
| `detail` | text | key 3, default '' |
| `times` | integer |  |

#### `entitlements`

Free or paid, and until when. **Kept:** until the account is deleted.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key, people, deleted with it |
| `plan` | text |  |
| `state` | text |  |
| `product` | text | may be null |
| `next_product` | text | may be null |
| `store` | text | may be null |
| `sandbox` | integer | default 0 |
| `ends_at` | text | may be null |
| `grace_ends_at` | text | may be null |
| `founder` | integer | default 0 |
| `checked_at` | text |  |
| `customer_id` | text | may be null |

Indexes: `(ends_at)`.

#### `purchase_ids`

Ids at RevenueCat from before signing in, so a purchase made then is still found. **Kept:** until the account is deleted.

| Column | Type | Rules |
|---|---|---|
| `customer_id` | text | key |
| `person_id` | text | people, deleted with it |
| `added_at` | text |  |

Indexes: `(person_id)`.

#### `hook_events`

RevenueCat events already handled. **Kept:** 90 days.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `type` | text |  |
| `received_at` | text |  |

#### `usage`

Coach messages, photos and AI spend per period. **Kept:** 13 months.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `what` | text | key 2 |
| `period` | text | key 3 |
| `used` | integer | default 0 |

#### `counted`

Turn and photo ids already counted, and tries taken for an answer under way. **Kept:** 7 days.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `id` | text | key 2 |
| `at` | text |  |

Indexes: `(at)`.

#### `spend_days`

Everyone's AI spend per day. **Kept:** 13 months.

| Column | Type | Rules |
|---|---|---|
| `day` | text | key |
| `micro_usd` | integer | default 0 |

#### `coach_turns`

A turn in progress, its answer for a safe resend, then only its counts. **Kept:** half-done turn 10 minutes, answer 24 hours, counts 30 days.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key 2 |
| `person_id` | text | key 1, people, deleted with it |
| `status` | text |  |
| `state` | text | may be null |
| `result` | text | may be null |
| `route` | text |  |
| `tools` | text | may be null |
| `calls` | integer | default 0 |
| `model` | text |  |
| `input_tokens` | integer | default 0 |
| `cached_tokens` | integer | default 0 |
| `output_tokens` | integer | default 0 |
| `first_ms` | integer | may be null |
| `total_ms` | integer | may be null |
| `stopped_by` | text | may be null |
| `started_at` | text |  |
| `touched_at` | text |  |

Indexes: `(touched_at)`.

#### `coach_refusals`

Changes the rules refused, counted by target. **Kept:** 7 days.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `target` | text | key 2 |
| `reason` | text |  |
| `times` | integer | default 1 |
| `last_at` | text |  |

#### `decision_log`

The decision model's answers and certainty. No person, no text. **Kept:** 90 days.

| Column | Type | Rules |
|---|---|---|
| `id` | integer | key |
| `at` | text |  |
| `decision` | text |  |
| `version` | integer |  |
| `question` | text |  |
| `model` | text |  |
| `p` | real | may be null |
| `value` | text |  |
| `settled_by` | text |  |
| `ms` | integer |  |
| `input_tokens` | integer |  |
| `outcome` | text | may be null |

Indexes: `(at)`, `(decision, version, at)`.

#### `foods`

Packaged and restaurant foods, from USDA and chains. Plain foods ship inside the app. **Kept:** replaced by each load.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `source` | text |  |
| `kind` | text |  |
| `name` | text |  |
| `brand` | text | may be null |
| `aka` | text | may be null |
| `barcode` | text | may be null |
| `serving_label` | text |  |
| `serving_g` | real | may be null |
| `kcal` | real |  |
| `protein_g` | real | may be null |
| `carbs_g` | real | may be null |
| `fat_g` | real | may be null |
| `confirmed` | integer |  |
| `usual` | real | default 1 |
| `popularity` | real | default 0 |
| `checked_at` | text |  |

Indexes: `unique (barcode) WHERE barcode IS NOT NULL`.

#### `foods_fts`

Its word search. **Kept:** with foods.

#### `accounts`

Before release 1. Copied to people. **Kept:** dropped once the new server is proven.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `apple_sub` | text |  |
| `name` | text | may be null |
| `created_at` | text |  |

#### `entries`

Before release 1. Copied to records. **Kept:** dropped once the new server is proven.

| Column | Type | Rules |
|---|---|---|
| `device_id` | text | key 1, devices |
| `id` | text | key 2 |
| `kind` | text |  |
| `body` | text | may be null |
| `deleted` | integer | default 0 |
| `updated_at` | text |  |
<!-- /made -->

## 7. Migrations

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  A["App opens"] --> B{"user_version<br/>behind?"}
  B -->|no| G["Load"]
  B -->|yes| C["Next step,<br/>one transaction"]
  C -->|works| B
  C -->|fails| E["Nothing changed.<br/>Say so, write nothing"]
```

**Rules**

1. A shipped step is never edited, on either side. Add a new one.
2. Steps only add or copy. Dropping a table waits one release.
3. Every phone step has a test that starts from a real older file, one per shipped version.
4. A new optional field is not a migration. Make it `optional()` in its contract.
5. Renaming or removing a field: add the new one, read both, stop writing the old one a release later.
6. Server migrations run before the new Worker is deployed, and the old Worker must still work after them.

**Phone, in order**

| Step | What | State |
|---|---|---|
| 1 | food, workouts, checks, key-value | shipped, frozen |
| 2 | `records` and the rest of section 5. Moves every food, drink, workout, check, routine, program, own exercise and answer about backup, and splits sets out. No older build noted when a record was edited. So it gets the time in the record, or no later than the last backup. What still waited to be sent gets the time that list was last written | Release 1 |
| later | drafts in `db/phone/later.ts` | with their feature |

**Server, in order**

| File | What | State |
|---|---|---|
| `0001_baseline.sql` | what is live today, word for word | safe to run again |
| `0002_people.sql` | people, `records`, consents, and a copy of every entry | Release 1 |
| `0003_plan.sql` | entitlement and use | Release 1 |
| `0004_coach.sql` | coach turns, refusals, decision log | Release 1 |
| `0005_foods.sql` | packaged and restaurant foods | Release 1 |
| `0006_records.sql` | everything from `entries` once more, each set as a record of its own, a number for each row, and `version_floors` | Release 1. Safe to run again |
| `0007_purchases.sql` | the ids at RevenueCat that a person joined with, and the one a plan was found under | Release 1 |
| `off/0001_products.sql` | Open Food Facts, in its own database `telic-off` | Release 1, if you say yes to it |
| `later/*.sql` | health files, Crew, routes, the shared gym list | numbered when they ship |

The first run on the live database: `wrangler d1 migrations apply telic --remote` records `0001` and changes nothing, then adds the rest. The deploy workflow must switch to it from `schema.sql`. Between the migration and the new Worker, a phone may still write to the old table. So once the new Worker answers, run `0006` a second time: it takes only what is newer.

```bash
npx wrangler d1 execute telic --remote --file=migrations/0006_records.sql   # in server/, with the owner
```

**A phone that changed hands.** The old server moved a phone to another Apple ID by changing `account_id`, and did not note when. So for such a phone, where `account_id` and `person_id` differ, nobody can tell who wrote what is in `entries`. An entry whose writer is not certain goes to neither person:

- To the first person only when `records` has the same id for them, from the same time or later. That proves it is theirs.
- To the second person, none of what is there. Nothing proves that it was written after the move. What comes after this step is theirs.
- All others stay in `entries`, on a parked row of `devices` (`<phone>:parked:<n>`) that has no person and no account. They are never copied to `records`, no route reads them, and no sign-in takes them over. They go only with the phone: whoever deletes a phone's row deletes its parked rows too.

`0006` does this in every run, and the Worker does it when such a phone calls (`leaveEntries` in `server/src/people.ts`). Neither deletes anything.

## 8. How long things are kept

| What | Kept |
|---|---|
| A person's records | until they delete them |
| Deleted records on the server | as empty rows until the account is deleted, so a phone that was away learns about them. A row has the id, the kind, when it was removed, when the server heard of it, which phone said so, and its version and place in the history. Nothing of what was in it, but the id can say something: that of a morning check shows its date, that of a set the key of its lift |
| After a no | everything of that kind goes at once. What the server had been told to delete while there was a yes stays as those empty rows, or the next yes would bring it back from another phone. Beside them stays one number for each kind, in `version_floors` |
| A deletion that arrives at the server during a no | accepted, not noted. So after the next yes an older copy on another phone can bring that record back |
| Coach messages | as set in Settings: forever, 1 year or 90 days |
| Coach text on the server while answering | until the turn ends, at most 10 minutes |
| Food photos | not kept |
| Server logs | 7 days: route, status, time, request id |
| Everything after "Delete everything" | rows at once, files within a day. Cloudflare's own database history keeps old states for up to 30 days, then they are gone |

A job each night removes what is past its date.

## 9. Drafted for later

These are not created in Release 1. They are here so that nothing saved now has to change.

### Phone

<!-- made:phone-later -->
#### `health_uploads`

Which days of readings still have to be sent. **Kept:** until sent. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `category` | text | key 1 |
| `day` | text | key 2 |
| `bytes` | integer |  |
| `state` | text |  |
| `edited_at` | text |  |

#### `health_anchors`

Where the last read of Apple Health stopped. **Kept:** until access is reset. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `type` | text | key |
| `anchor` | text |  |
| `at` | text |  |

#### `crew_cache`

The last Crew page seen, for offline. **Kept:** replaced each time. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `key` | text | key |
| `body` | text |  |
| `fetched_at` | text |  |

#### `tracks`

Where the points file of a recorded route is. **Kept:** with its session. **Leaves the phone:** the file, with the routes yes.

| Column | Type | Rules |
|---|---|---|
| `session_id` | text | key |
| `file` | text |  |
| `points` | integer | default 0 |
| `edited_at` | text |  |
| `sent` | integer | default 0 |

#### `last_weights`

Last weight per place and machine. **Kept:** with the place. **Leaves the phone:** never: worked out again from sets.

| Column | Type | Rules |
|---|---|---|
| `place_id` | text | key 1 |
| `exercise_id` | text | key 2 |
| `machine_id` | text | key 3, default '' |
| `weight_kg` | real |  |
| `reps` | integer | may be null |
| `at` | text |  |

#### `ignored_spots`

Spots marked "Not a gym". **Kept:** until deleted. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `id` | integer | key |
| `lat` | real |  |
| `lon` | real |  |
| `created_at` | text |  |

#### `place_cells`

The public place list for squares near the person. **Kept:** 7 days. **Leaves the phone:** never.

| Column | Type | Rules |
|---|---|---|
| `cell` | text | key |
| `body` | text |  |
| `etag` | text | may be null |
| `fetched_at` | text |  |

#### `reports_out`

Equipment reports waiting to be sent, with their random key. **Kept:** until taken back. **Leaves the phone:** without any link to the person.

| Column | Type | Rules |
|---|---|---|
| `id` | integer | key |
| `place_id` | text |  |
| `piece` | text |  |
| `action` | text |  |
| `day` | text |  |
| `reporter_key` | text |  |
| `sent_at` | text | may be null |
<!-- /made -->

### Server

<!-- made:server-later -->
#### `file_keys`

Each person's file key, wrapped by a server secret. **Kept:** until heart readings are turned off or the account is deleted.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key, people, deleted with it |
| `wrapped_key` | text |  |
| `created_at` | text |  |

#### `health_files`

One row per file of readings in R2. **Kept:** with the file.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `category` | text | key 2 |
| `day` | text | key 3 |
| `bytes` | integer |  |
| `edited_at` | text |  |

#### `erase_queue`

R2 folders to erase. No person. **Kept:** 30 days after done.

| Column | Type | Rules |
|---|---|---|
| `prefix` | text | key |
| `asked_at` | text |  |
| `done_at` | text | may be null |

#### `crew_invites`

Invites, as a hash. **Kept:** 14 days.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `code_hash` | text |  |
| `person_id` | text | people, deleted with it |
| `ends_at` | text |  |
| `used_at` | text | may be null |
| `cancelled_at` | text | may be null |

Indexes: `(person_id)`.

#### `crew_friends`

Who is a friend of whom. **Kept:** until removed.

| Column | Type | Rules |
|---|---|---|
| `a` | text | key 1, people, deleted with it |
| `b` | text | key 2, people, deleted with it |
| `since` | text |  |

Indexes: `(b)`.

#### `crew_blocks`

Blocked people. **Kept:** until removed.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `blocked_id` | text | key 2, people, deleted with it |
| `at` | text |  |

#### `crew_mutes`

Friends and challenges that send no notifications. **Kept:** until changed.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `target` | text | key 2 |

#### `crew_levels`

What each friend may see: off, trend or full. "*" is everyone. **Kept:** until changed.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `viewer` | text | key 2, default '*' |
| `stat` | text | key 3 |
| `level` | integer |  |
| `edited_at` | text |  |

#### `crew_prefs`

Sharing paused, and which boards were joined. **Kept:** until changed.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key, people, deleted with it |
| `paused_at` | text | may be null |
| `zone` | text |  |
| `boards` | text | default '[]' |

#### `crew_days`

Shared stats per day, only up to the highest level a friend has. **Kept:** 14 days.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `day` | text | key 2 |
| `stat` | text | key 3 |
| `trend` | text | may be null |
| `full` | text | may be null |
| `version` | integer |  |
| `edited_at` | text |  |

#### `crew_score_days`

What boards and challenges add up. **Kept:** 13 weeks.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `day` | text | key 2 |
| `load` | integer | may be null |
| `planned` | integer | may be null |
| `done` | integer | may be null |
| `on_time` | integer | may be null |
| `steps` | integer | may be null |
| `sessions` | integer | may be null |
| `protein_hit` | integer | may be null |
| `flags` | integer | default 0 |
| `version` | integer |  |

Indexes: `(day)`.

#### `crew_score_weeks`

A person's usual week, fixed on Monday. **Kept:** 13 weeks.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `week` | text | key 2 |
| `usual_load` | integer | may be null |
| `usual_steps` | integer | may be null |
| `sat_out` | integer | default 0 |
| `locked_at` | text | may be null |

#### `crew_challenges`

Challenges. **Kept:** 13 weeks after the end.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `host_id` | text | may be null, people |
| `kind` | text |  |
| `options` | text |  |
| `starts` | text |  |
| `ends` | text |  |
| `state` | text |  |

#### `crew_members`

Who is in a challenge, and how it ended. **Kept:** with the challenge.

| Column | Type | Rules |
|---|---|---|
| `challenge_id` | text | key 1, crew_challenges, deleted with it |
| `person_id` | text | key 2, people, deleted with it |
| `state` | text |  |
| `joined_at` | text | may be null |
| `final_score` | integer | may be null |
| `final_place` | integer | may be null |

Indexes: `(person_id, state)`.

#### `crew_nods`

Nods. **Kept:** 8 weeks.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `friend_id` | text | key 2, people, deleted with it |
| `day` | text | key 3 |

#### `crew_reports`

Reports a person at Telic must read. **Kept:** 12 months.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `person_id` | text | may be null, people |
| `about` | text |  |
| `about_id` | text |  |
| `reason` | text |  |
| `at` | text |  |
| `handled_at` | text | may be null |
| `action` | text | may be null |

#### `push_tokens`

Where to send notifications. **Kept:** until signed out.

| Column | Type | Rules |
|---|---|---|
| `device_id` | text | key, devices, deleted with it |
| `token` | text |  |
| `at` | text |  |

#### `tracks`

One row per points file in R2. **Kept:** with its session.

| Column | Type | Rules |
|---|---|---|
| `person_id` | text | key 1, people, deleted with it |
| `session_id` | text | key 2 |
| `bytes` | integer |  |
| `edited_at` | text |  |

#### `live_sessions`

Finds a live session. The session itself is in a Durable Object. **Kept:** 7 days.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `person_id` | text | people, deleted with it |
| `other_id` | text | may be null, people |
| `code_hash` | text | may be null |
| `state` | text |  |
| `started_at` | text |  |
| `ended_at` | text | may be null |

#### `place_reports`

Equipment reports with a random key, no person. **Kept:** 90 days.

| Column | Type | Rules |
|---|---|---|
| `place_id` | text | key 1 |
| `piece` | text | key 2 |
| `reporter_key` | text | key 3 |
| `action` | text |  |
| `day` | text |  |
| `cell` | text |  |

Indexes: `(cell)`.

#### `place_suggestions`

Suggested gyms with a random key. **Kept:** 12 months.

| Column | Type | Rules |
|---|---|---|
| `id` | text | key |
| `name` | text |  |
| `lat` | real |  |
| `lon` | real |  |
| `cell` | text |  |
| `reporter_key` | text |  |
| `day` | text |  |

Indexes: `(cell)`.

#### `place_flags`

Reports people say are made up. **Kept:** 12 months.

| Column | Type | Rules |
|---|---|---|
| `place_id` | text | key 1 |
| `piece` | text | key 2 |
| `times` | integer | default 1 |
| `handled_at` | text | may be null |
<!-- /made -->

## 10. Settings

One `setting` record per changed key. No record means the default, which is what makes "What you changed" exact.

<!-- made:settings -->
| Key | Values | Default | Kept | Release |
|---|---|---|---|---|
| `units.weight` | lb, kg | lb | backed up | R1 |
| `units.distance` | mi, km | mi | backed up | R1 |
| `units.height` | ft_in, cm | ft_in | backed up | R1 |
| `units.water` | oz, ml | oz | backed up | R1 |
| `units.energy` | kcal, kj | kcal | backed up | R1 |
| `units.temp` | f, c | f | backed up | R1 |
| `time.weekStart` | monday, sunday, saturday | monday | backed up | R1 |
| `time.clock` | iphone, 12_hour, 24_hour | iphone | backed up | R1 |
| `look.theme` | iphone, light, dark | iphone | this phone | R1 |
| `look.simple` | on, off | off | backed up | R1 |
| `feel.haptics` | off, light, full | full | this phone | R1 |
| `feel.sounds` | on, off | on | this phone | R1 |
| `a11y.motion` | iphone, reduced | iphone | this phone | R1 |
| `a11y.tapHold` | on, off | off | backed up | R1 |
| `a11y.patterns` | on, off | off | backed up | R1 |
| `a11y.leftHand` | on, off | off | this phone | R1 |
| `a11y.speak` | on, off | off | backed up | R1 |
| `a11y.bigKeys` | on, off | off | this phone | R1 |
| `train.length` | 30_min, 45_min, 60_min, 75_min, 90_min, no_limit | 60_min | backed up | R1 |
| `train.restIdeas` | on, off | on | backed up | R1 |
| `train.missed` | let_it_go, move_it | let_it_go | backed up | R1 |
| `train.fixed` | on, off | on | backed up | R1 |
| `session.live` | on, off | on | this phone | R1 |
| `session.awake` | on, off | on | this phone | R1 |
| `session.health` | on, off | on | backed up | R1 |
| `session.effort` | on, off | on | backed up | R1 |
| `hr.max` | from_your_age, from_your_sessions, set_my_own | from_your_age | backed up | R1 |
| `hr.maxOwn` | 140 to 220 bpm, step 1 | 190 | backed up | R1 |
| `session.count` | on, off | on | backed up | R1 |
| `session.auto` | on, off | on | backed up | R1 |
| `sport.*.effort` | on, off | on | per sport | R1 |
| `sport.*.health` | on, off | on | per sport | R1 |
| `sport.*.autoPause` | on, off | run: on, ride: on, foot: off | per sport | R1.2 |
| `sport.*.splits` | on, off | run: on, ride: on, row: on, foot: off | per sport | R1.2 |
| `sport.*.voice` | on, off | off | per sport | R1.2 |
| `sport.*.show` | pace, speed, heart_rate | run: pace, ride: speed, foot: pace, row: pace | per sport | R1.2 |
| `sport.*.poolUnit` | yd, m | yd | per sport | R1.1 |
| `sport.*.grade` | v_scale, font | v_scale | per sport | R1.1 |
| `sport.*.rope` | yds, french | yds | per sport | R1.1 |
| `sport.*.tries` | on, off | on | per sport | R1.1 |
| `sport.*.holdSound` | on, off | on | per sport | R1 |
| `sport.*.sidePause` | 0 to 15 sec, step 1 | 5 | per sport | R1 |
| `sport.*.score` | on, off | off | per sport | R1.1 |
| `sport.*.round` | 60 to 600 sec, step 30 | 180 | per sport | R1.1 |
| `sport.*.roundRest` | 15 to 300 sec, step 15 | 60 | per sport | R1.1 |
| `sport.*.bell` | on, off | on | per sport | R1.1 |
| `sport.*.lifts` | on, off | off | per sport | R1.1 |
| `lift.effort.ask` | on, off | on | backed up | R1 |
| `lift.effort.scale` | rpe, rir | rpe | backed up | R1 |
| `lift.effort.when` | every_set, last_set | every_set | backed up | R1 |
| `lift.effort.half` | on, off | off | backed up | R1 |
| `lift.effort.warm` | on, off | off | backed up | R1 |
| `lift.rest.auto` | on, off | on | backed up | R1 |
| `lift.rest.big` | 15 to 600 sec, step 15 | 180 | backed up | R1 |
| `lift.rest.two` | 15 to 600 sec, step 15 | 120 | backed up | R1 |
| `lift.rest.iso` | 15 to 600 sec, step 15 | 90 | backed up | R1 |
| `lift.rest.warm` | 15 to 600 sec, step 15 | 60 | backed up | R1 |
| `lift.rest.superset` | 0 to 120 sec, step 15 | 0 | backed up | R1 |
| `lift.rest.bump` | plus_15_s, plus_30_s, plus_1_min | plus_15_s | backed up | R1 |
| `lift.rest.sound` | on, off | on | this phone | R1 |
| `lift.rest.buzz` | on, off | on | this phone | R1 |
| `lift.rest.focus` | on, off | on | this phone | R1 |
| `lift.log.start` | last_time, empty | last_time | backed up | R1 |
| `lift.plates.show` | on, off | on | backed up | R1 |
| `lift.log.max` | on, off | on | backed up | R1 |
| `lift.log.formula` | epley, brzycki | epley | backed up | R1 |
| `lift.log.records` | on, off | on | backed up | R1 |
| `lift.log.dumbbell` | each, both | each | backed up | R1 |
| `lift.log.body` | on, off | on | backed up | R1 |
| `lift.log.warmVolume` | on, off | off | backed up | R1 |
| `today.learn` | on, off | on | this phone | R1 |
| `today.place` | on, off | on | this phone | R1 |
| `today.checkin` | monday, tuesday, wednesday, thursday, friday, saturday, sunday | monday | backed up | R1 |
| `today.first` | let_today_decide, recovery, training, food | let_today_decide | backed up | R1 |
| `today.card.recovery` | on, off | on | backed up | R1 |
| `today.card.food` | on, off | on | backed up | R1 |
| `today.card.water` | on, off | on | backed up | R1 |
| `today.card.crew` | on, off | on | backed up | R1.1 |
| `food.numbers` | calories_and_protein, calories_and_all_macros, protein_only | calories_and_protein | backed up | R1 |
| `food.count` | eaten, left | left | backed up | R1 |
| `food.group` | meal, time | time | backed up | R1 |
| `food.dayEnds` | midnight, 2_am, 4_am | midnight | backed up | R1 |
| `food.amounts` | servings, grams, hands | servings | backed up | R1 |
| `food.health.write` | on, off | on | backed up | R1 |
| `food.health.read` | on, off | on | backed up | R1 |
| `water.goal` | 946 to 5915 ml, step 1 | 2839 | backed up | R1 |
| `water.other` | on, off | off | backed up | R1 |
| `water.health` | on, off | on | backed up | R1 |
| `weight.show` | trend, each_day | trend | backed up | R1 |
| `weight.hide` | on, off | off | backed up | R1 |
| `sleep.target` | 360 to 600 min, step 15 | 480 | backed up | R1 |
| `sleep.bed.on` | on, off | off | backed up | R1 |
| `sleep.bed.at` | 1200 to 1560 clock-min, step 15 | 1380 | backed up | R1 |
| `recovery.feel` | on, off | on | backed up | R1 |
| `recovery.show` | word_and_number, word_only | word_and_number | backed up | R1 |
| `recovery.source` | best_available, apple_watch, fitbit | best_available | backed up | R1 |
| `recovery.baseline` | 30_days, 60_days | 30_days | backed up | R1 |
| `recovery.naps` | on, off | on | backed up | R1 |
| `recovery.sick` | on, off | on | backed up | R1 |
| `notif.cap` | off, 1, 2, 3 | 2 | backed up | R1 |
| `notif.winddown` | on, off | on | backed up | R1 |
| `notif.crew` | on, off | on | backed up | R1.1 |
| `notif.weigh` | on, off | off | backed up | R1 |
| `notif.water` | on, off | off | backed up | R1 |
| `notif.food` | on, off | off | backed up | R1 |
| `notif.places` | on, off | on | backed up | LATER |
| `notif.backup` | on, off | on | backed up | R1 |
| `notif.quiet.on` | on, off | on | backed up | R1 |
| `notif.quiet.from` | 1080 to 1560 clock-min, step 30 | 1320 | backed up | R1 |
| `notif.quiet.to` | 240 to 660 clock-min, step 30 | 420 | backed up | R1 |
| `notif.numbers` | on, off | on | backed up | R1 |
| `notif.sound` | on, off | on | this phone | R1 |
| `notif.badge` | on, off | off | this phone | R1 |
| `notif.summary` | on, off | off | backed up | R1 |
| `privacy.lock` | on, off | off | this phone | R1 |
| `privacy.switcher` | on, off | off | this phone | R1 |
| `privacy.crash` | on, off | off | backed up | R1 |
| `privacy.usage` | on, off | off | backed up | R1 |
| `backup.cell` | on, off | on | backed up | R1 |
<!-- /made -->
