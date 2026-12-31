# Server API

The full machine-readable version is `openapi.yaml`, made from `src/contracts/api`. The lists below are made from the same place.

## 1. Rules for every call

- **Address:** `https://api.telicapp.com`. Until the domain exists, `https://telic-api.ridha-pulse.workers.dev`, which stays up for builds that have it inside.
- **Who is asking:** `Authorization: Bearer <64 characters>`, from `POST /v1/devices`. The app keeps it in the keychain. The server knows only its hash.
- **Format:** JSON both ways, `Content-Type: application/json`. Unknown fields are ignored, never an error.
- **Versions:** paths start with `/v1`. New fields are optional. A change that would break an old app gets a new path.
- **App version:** every call sends `X-Telic-App: 1.0.0 (42)`, for logs and to know when an old call can go.
- **Waiting:** the app gives up after 10 seconds, 25 for a photo, and 30 without a new event on a coach stream.
- **Trying again:** only after no answer, `rate_limited`, `upstream` or `server_error`. After 1, 4 and 15 seconds, then at the next sync. Everything here is safe to send twice.

### Life of a request

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 30, "padding": 8}}}%%
flowchart TB
  A["Route and size"] --> B["Rate limit"]
  B --> C["Token"]
  C --> D["Body against<br/>its contract"]
  D --> E["Consent"]
  E --> F["Plan and cap"]
  F --> G["Work"]
```

The first thing that fails answers. So nothing personal is read before the token is known, and nothing costs money before consent, plan and cap are checked.

### Errors

```json
{ "error": "consent_required", "message": "No stored yes for coach", "requestId": "01J...", "consent": "coach" }
```

`error` is a fixed code. The app picks the words a person sees. `message` is for logs and holds no personal data.

<!-- made:errors -->
| Code | Status | Means |
|---|---|---|
| `bad_request` | 400 | The body or query does not match its contract. `field` says where |
| `unauthorized` | 401 | No token, or one that has ended. The app gets a new one |
| `plan_required` | 402 | Needs the paid plan, and the free taste is used up |
| `consent_required` | 403 | No stored yes for this kind of data. `consent` names it |
| `too_young` | 403 | Known to be under 18: no targets, no coach |
| `not_found` | 404 | No such route or thing |
| `busy` | 409 | This turn is already running |
| `gone` | 410 | An invite was used or has ended |
| `too_large` | 413 | Over the size limit of the endpoint |
| `unsafe` | 422 | Refused by a safety rule, such as a target under the calorie floor |
| `rate_limited` | 429 | Too many requests in a minute. Wait `retryAfterSec` |
| `cap_reached` | 429 | The coach messages or photos of this period are used up. `resetsAt` says when more come |
| `server_error` | 500 | Our fault. The request id is in the log |
| `not_built` | 501 | Kept for old app builds |
| `upstream` | 502 | Claude, Cloudflare AI, the food source, Apple or RevenueCat did not answer well |
| `resting` | 503 | The daily spending limit was reached. Try later |
<!-- /made -->

`unauthorized`, `rate_limited` and `server_error` can come from any call.

### Limits

Per-minute limits use Cloudflare's rate limit binding. It counts per location and is approximate, which is fine against floods. Anything that costs money is counted exactly, in D1: coach messages, photos, and each day's AI spend. The numbers themselves are server settings, not in this public file.

## 2. Release 1

<!-- made:endpoints-r1 -->
#### `GET /v1/health`

Is the server up, and which version.

- Who: anyone · 60 a minute per address
- Get: 200 Health
- Errors: only the common ones
- Sent twice: only reads

#### `POST /v1/devices`

Register a phone. Called at the first thing that needs the server, never at first open. *Used by the installed app.*

- Who: anyone · 5 a minute per address · up to 1 KB
- Send: list. Get: 201 DeviceCreated
- Errors: `bad_request`, `rate_limited`
- Sent twice: makes a second, empty registration. Unused ones go after 30 days

#### `DELETE /v1/devices/current`

Sign out: end this phone's token. Data stays.

- Who: any phone · 10 a minute per phone
- Get: 204 nothing
- Errors: only the common ones
- Sent twice: refused the second time: the token has ended

#### `POST /v1/auth/apple`

Sign in with Apple and join this phone to that person. *Used by the installed app.*

- Who: any phone · 10 a minute per phone · up to 16 KB
- Send: AppleSignIn. Get: 200 SignedIn
- Errors: `bad_request`, `upstream`
- Sent twice: same person, same answer

#### `GET /v1/me`

Plan, what is left of each cap, and stored consents.

- Who: any phone · 30 a minute per phone
- Get: 200 Me
- Errors: only the common ones
- Sent twice: only reads

#### `DELETE /v1/me`

Delete everything on the server, end every token and Sign in with Apple.

- Who: any phone · 5 a minute per phone · up to 8 KB
- Send: AccountDelete. Get: 204 nothing
- Errors: `bad_request`, `upstream`
- Sent twice: refused the second time: the token has ended

#### `PUT /v1/consents`

Store what the person said yes or no to. A no deletes that kind of data.

- Who: any phone · 20 a minute per phone · up to 16 KB
- Send: ConsentPut. Get: 200 Me
- Errors: `bad_request`
- Sent twice: the later answer, by its own time, counts

#### `POST /v1/entries`

Send changed records. *Used by the installed app.*

- Who: signed in · 60 a minute per person · up to 4 MB
- Send: PushRequest. Get: 200 PushResponse
- Errors: `bad_request`, `consent_required`, `too_large`
- Sent twice: same edit time, same answer, no new version

#### `GET /v1/entries`

Read records changed since a cursor. *Used by the installed app.*

- Who: signed in · 60 a minute per person
- Query: `since`, `limit`. Get: 200 PullResponse
- Errors: `bad_request`
- Sent twice: only reads

#### `DELETE /v1/entries`

Delete every record of one kind ("Delete some of it").

- Who: signed in · 10 a minute per person
- Query: `kind`. Get: 204 nothing
- Errors: `bad_request`
- Sent twice: nothing left to delete

#### `GET /v1/foods/search`

Search the food index.

- Who: any phone · 60 a minute per phone
- Query: `q`, `limit`. Get: 200 FoodHits
- Errors: `bad_request`, `upstream`
- Sent twice: only reads. The words are not stored with the phone

#### `GET /v1/foods/barcode/{code}`

Look up a barcode.

- Who: any phone · 30 a minute per phone
- Get: 200 FoodFound
- Errors: `bad_request`, `not_found`, `upstream`
- Sent twice: only reads

#### `POST /v1/foods/photo`

Read a food photo. Answers as a stream.

- Who: any phone · needs the `food_photo` yes · paid, after the free taste · 6 a minute per person · up to 2.05078125 MB
- Send: PhotoRequest. Get: 200 stream of PhotoEvent
- Errors: `bad_request`, `busy`, `plan_required`, `consent_required`, `too_large`, `cap_reached`, `upstream`, `resting`
- Sent twice: counted once per photoId, and only if it gave a result

#### `POST /v1/exercises/match`

Match imported exercise names our own rules were unsure of.

- Who: any phone · needs the `training` yes · 20 a minute per phone · up to 256 KB
- Send: ExerciseMatchRequest. Get: 200 ExerciseMatches
- Errors: `bad_request`, `consent_required`, `upstream`
- Sent twice: only reads

#### `POST /v1/coach/turns`

Send the coach a message. Answers as a stream.

- Who: any phone · needs the `coach` yes · paid, after the free taste · 12 a minute per person · up to 700 KB
- Send: CoachTurn. Get: 200 stream of CoachEvent
- Errors: `bad_request`, `plan_required`, `consent_required`, `too_young`, `busy`, `too_large`, `cap_reached`, `upstream`, `resting`
- Sent twice: same turnId within 24 hours: the same answer, one model run, counted once

#### `POST /v1/coach/turns/{turnId}/results`

Give the coach the facts it asked for. Goes on as a stream.

- Who: any phone · needs the `coach` yes · 30 a minute per person · up to 256 KB
- Send: CoachResults. Get: 200 stream of CoachEvent
- Errors: `bad_request`, `consent_required`, `not_found`, `busy`, `too_large`, `upstream`, `resting`
- Sent twice: the same results again continue the same turn

#### `POST /v1/coach/chat`

Old stub. Always answers not_built. *Used by the installed app.*

- Who: any phone · 10 a minute per phone
- Get: 200 nothing
- Errors: `not_built`
- Sent twice: does nothing

#### `GET /v1/plan`

Until when a buyer locks the price, and what is left of the free tries.

- Who: any phone · 30 a minute per phone
- Get: 200 PlanOffer
- Errors: only the common ones
- Sent twice: only reads

#### `POST /v1/plan/refresh`

Ask RevenueCat again, right after a purchase or restore.

- Who: any phone · 10 a minute per person
- Get: 200 Me
- Errors: `upstream`
- Sent twice: same answer

#### `POST /v1/webhooks/revenuecat`

RevenueCat says a subscription changed.

- Who: RevenueCat · 600 a minute per address · up to 64 KB
- Send: RevenueCatHook. Get: 200 Ok
- Errors: `bad_request`, `upstream`
- Sent twice: event ids are kept; a repeat is answered 200 and ignored

#### `POST /v1/counts`

Add to the day totals for the plan sheet.

- Who: any phone · 10 a minute per phone · up to 8 KB
- Send: Counts. Get: 204 nothing
- Errors: `bad_request`
- Sent twice: counts twice. The totals are rough on purpose
<!-- /made -->

**On the test server only: `POST /walk/person`.** Apple's sign-in cannot be finished on a simulator, so a walk signs its phone in here, as a brand new person who does not exist. It is in no contract, and the app does not know it.

- Who: a phone, by its token. Nothing else that is sent is read, so nobody can ask to be somebody.
- Get: 200 `{ "account": "<id>" }`. Sent again after the answer: the same person, the same answer. Not made for two calls at the same moment.
- Refused: 401 without a token, 400 on a phone where somebody signed in with Apple.
- It answers only with both `ENVIRONMENT` and `WALK_SIGN_IN` set (`docs/ENV_SETUP.md`, section 4). On the live server it is a 404, like any path that does not exist.

## 3. Sync

```mermaid
%%{init: {"sequence": {"width": 80, "actorMargin": 18, "boxMargin": 4, "noteMargin": 6, "messageMargin": 26, "mirrorActors": false}}}%%
sequenceDiagram
  participant App
  participant W as Worker
  App->>W: POST /v1/entries,<br/>up to 500
  W-->>App: accepted + versions
  W-->>App: stale + the winner
  W-->>App: invalid + why
  App->>App: apply
  App->>W: GET /v1/entries?since=
  W-->>App: page + cursor
```

One change:

```json
{ "id": "set:s1.k1.0", "deleted": false, "editedAt": "2026-12-29T23:04:11.120Z", "baseVersion": 2,
  "body": { "id": "s1.k1.0", "sessionId": "s1", "exerciseKey": "k1", "order": 0, "weightKg": 93, "reps": 8, "done": true } }
```

The answer:

```json
{ "accepted": ["set:s1.k1.0"], "versions": { "set:s1.k1.0": 3 }, "stale": [], "invalid": [] }
```

- The rule is one pure function, `judge()` in `src/sync.ts`, used by the server and its tests. ARCHITECTURE section 4 draws it.
- A batch is one database transaction. The cursor is a number raised once per batch, so a page never misses a row written at the same moment.
- `invalid` with `no_consent` means the switch is off: the phone clears its mark and keeps the record.
- `unsafe` means a safety rule refused it, such as a food target under the floor.

## 4. Coach

```mermaid
%%{init: {"sequence": {"width": 80, "actorMargin": 18, "boxMargin": 4, "noteMargin": 6, "messageMargin": 26, "mirrorActors": false}}}%%
sequenceDiagram
  participant App
  participant W as Worker
  App->>W: POST /v1/coach/turns
  W-->>App: start, words
  W-->>App: need: get_trend
  Note over App: looks<br/>it up
  App->>W: POST .../results
  W-->>App: words, card, done
```

Events look like this, one blank line apart:

```
event: need
data: {"type":"need","calls":[{"callId":"c1","tool":"get_trend","input":{"metric":"sleep","days":30}}]}
```

<!-- made:coach-events -->
| Event | Carries | Means |
|---|---|---|
| `start` | turnId: id; tier: full / lighter / rules |  |
| `tool` | callId: text; tool: get_today / get_week_plan / get_session / get_food_log / get_trend / find_exercises / search_food / propose_move_session / propose_swap_exercise / propose_shorten_session / propose_lighter_session / propose_week_change / propose_travel / propose_pain / propose_pause / propose_food_target / propose_food_log / propose_water / propose_reminder / propose_goal / memory / start_activity / show_card / escalate; label: text up to 120; status: running / ok / failed | A line such as "Checking the week". Our words, never the model's |
| `delta` | text: text | More of the answer |
| `need` | calls: list of { callId, tool, input }, max 8 | The stream ends after this. The phone looks each one up and posts to /results |
| `card` | change: PlanChange; hold: yes or no | A checked proposal. `hold`: press and hold to agree, because it changes the plan |
| `show` | tool: get_today / get_week_plan / get_session / get_food_log / get_trend / find_exercises / search_food / propose_move_session / propose_swap_exercise / propose_shorten_session / propose_lighter_session / propose_week_change / propose_travel / propose_pain / propose_pause / propose_food_target / propose_food_log / propose_water / propose_reminder / propose_goal / memory / start_activity / show_card / escalate; input: any | A read-only card, or a button that opens a screen |
| `safety` | kind: red_flag / crisis / eating | The phone shows its reviewed help and drops any text of this turn |
| `done` | tier: full / lighter / rules; stop: end / limit; left: whole, or null |  |
| `error` | error: upstream / resting / server_error; message: text; again: yes or no | What arrived before it stays on screen |
<!-- /made -->

A line starting with `:` is a sign of life and is skipped. A stream that stops without `done`, `need` or `error` has failed: the app keeps the words it got, marks the message, and offers to try again with the same `turnId`, which is not counted twice.

### What the coach may ask for

No tool sends or deletes anything, and none can set a weight. `propose` makes a card that waits, unless you chose "do and tell" for that area. A pain or illness change is never switched off.

<!-- made:coach-tools -->
| Tool | Sort | Reads or changes | Turned off by |
|---|---|---|---|
| `get_today` | read | day, planned, day_choice, food, target, situation | see.recovery, see.training, see.food |
| `get_week_plan` | read | planned, week, session | see.training |
| `get_session` | read | planned, session, set, routine | see.training |
| `get_food_log` | read | food, water, target | see.food |
| `get_trend` | read | day, night, measure, session, set, food, health_workout | see.recovery, see.training, see.food, see.body |
| `find_exercises` | read | exercise, gym | see.training |
| `search_food` | read | own_food, food | see.food |
| `propose_move_session` | propose | planned | may.session |
| `propose_swap_exercise` | propose | planned, routine | may.session |
| `propose_shorten_session` | propose | planned | may.session |
| `propose_lighter_session` | propose | planned, day_choice | may.session |
| `propose_week_change` | propose | planned, week, routine, setting | may.week |
| `propose_travel` | propose | planned, situation | may.week |
| `propose_pain` | propose | planned, situation | never off |
| `propose_pause` | propose | planned, situation, target | never off |
| `propose_food_target` | propose | target | may.foodTarget |
| `propose_food_log` | propose | food | may.foodLog |
| `propose_water` | propose | water | may.foodLog |
| `propose_reminder` | propose | reminder | may.reminders |
| `propose_goal` | propose | goal | may.goal |
| `memory` | propose | coach_memory | may.memory |
| `start_activity` | show | planned |  |
| `show_card` | show | day, food, session | see.recovery, see.training, see.food |
| `escalate` | show |  |  |
<!-- /made -->

### The lighter model

Models before 5.6, the lighter one included, take at most 20 strict tools. The coach has 24. So with that model only the proposals are strict, and our own code checks the rest, as it does for every call anyway.

### Small decisions by a decision model

A decision model picks from answers we wrote and says how sure it is. ARCHITECTURE section 3 shows where each one sits. Until a decision is tuned on our own cases its answers are only logged, with one exception: a yes on the safety questions counts from the first day.

<!-- made:decisions -->
| Decision | Why | If unsure or down | Release |
|---|---|---|---|
| `coach.route` | Pick the model and the data before spending on the big one. | Use the full model with every tool. The word lists on the phone have already looked for red flags, and the model can still call for help itself. | R1 |
| `coach.check_change` | A second look at a proposed change before its card is shown. | Show the card and wait for a tap, even where the person chose "do and tell". The rules have already removed what loads the sore part. | R1 |
| `coach.same_change` | Notice a declined change that comes back in other words. | Compare by what the change touches and in which direction. That catches the same change without a model. | R1 |
| `food.photo_kind` | A label is read, a meal is estimated, a menu is picked from. | Read it as food: turning away real food is worse than paying for one read. The person checks the list before anything is logged. | R1 |
| `food.match` | Join a food the photo model named to an entry in our index. | Keep the photo model's own numbers, marked as an estimate. | R1 |
| `import.exercise` | Join another app's exercise name to ours. | Keep it as the person's own exercise under the name in the file, and let them join it by hand. | R1 |
| `notice.worth` | Hold back a notification that would not help. | Do not send. | R1.1 |
| `memory.keep` | Remember lasting facts only, and notice when a new one replaces an old one. | Do not remember it. | R1.1 |
<!-- /made -->

## 5. Food photo

The answer is a stream, so the first food shows while the rest is being read. A photo counts only when it gave a result.

<!-- made:photo-events -->
| Event | Carries | Means |
|---|---|---|
| `kind` | kind: food / label / menu | What the photo shows, about a second in |
| `item` | food: { item, or, servings, grams, gramsLow, gramsHigh, sure } | One food, already matched to our foods when there is a match |
| `nothing` | why: no_food / dark / blurry | Not counted |
| `done` | addedFat: none / tsp / tbsp; low: number 0 to 20000; high: number 0 to 20000; left: whole |  |
| `error` | error: upstream / resting / server_error; message: text | Not counted |
<!-- /made -->

Search answers from the phone first. The server adds packaged and restaurant foods. A barcode is looked up in the person's own foods, then our index, then Open Food Facts.

## 6. Purchases

```mermaid
%%{init: {"sequence": {"width": 80, "actorMargin": 18, "boxMargin": 4, "noteMargin": 6, "messageMargin": 26, "mirrorActors": false}}}%%
sequenceDiagram
  participant App
  participant R as RevenueCat
  participant W as Worker
  App->>R: buys, as our<br/>person id
  R->>W: webhook
  W->>R: is that so?
  R-->>W: yes, until<br/>Jan 29
  App->>W: POST /v1/plan/refresh
  W-->>App: plan: pro
```

- The webhook only says "look again". The plan is always read back from RevenueCat, so a faked webhook changes nothing.
- The refresh covers a slow webhook, so paid parts open within seconds.
- When `ends_at` passes, the next paid request or `GET /v1/me` asks RevenueCat again. If RevenueCat is down, the last answer holds for 3 more days.
- A plan is also asked about when the last answer is a day old, so a refund whose message was lost ends it. Before somebody without a plan and without a free try is refused, RevenueCat is asked too, at most once a minute.
- One question can be about up to 30 ids. All of it together is given up after 6 seconds, or when an id that matters does not answer, and then the last answer stands.
- The webhook's `Authorization` header is `REVENUECAT_WEBHOOK_SECRET`, alone or after `Bearer`. When RevenueCat cannot be asked, the message is answered with an error and RevenueCat sends it again.
- **Pro** means active, cancelled but still paid for, or in Apple's billing grace. The phone shows the state; the server decides.
- `GET /v1/plan` says until when a buyer locks the yearly price, by the server's clock. There are two products, monthly and yearly, on the screen `/subscribe`. Prices come from the App Store and are nowhere in this repository, and neither are the limits.
- **Free tries** are counted for our own token, which sits in the keychain and in practice outlives a reinstall, though Apple does not promise it. RevenueCat's anonymous id changes on every reinstall, so it is never used. We give RevenueCat our person id.
- **No weekly limit on messages.** `cap` in `GET /v1/me` is the free try, or the daily guard against abuse. `cap_reached` never comes with a price.
- After heavy use in a month the coach answers with a lighter model (`ai.tier`) and says so. It stays off until that model passes the safety questions.
- `POST /v1/counts` adds to totals for a day. It has no person, no phone and no free text.
- Signing in moves the purchase from the nameless person to the named one. RevenueCat still knows it by the nameless person's id, so the server keeps that id, asks about it, and removes it there when the account is deleted. An answer is kept only when it is about every id the person has at that moment: a phone that signs in meanwhile makes the server ask again.
- **Founding member** goes on when the next year is bought by the end of the old one, Apple's grace time included. Bought a second later, or after a refund, it is a new plan. The 3 days above are only for a RevenueCat that is down.
- A phone that changes from one Apple ID to another takes along how many free tries it has used.
- A turn or photo sent again is not refused for the try it used itself: for 24 hours after its answer, and while it is being answered. The route then asks no model again. A try whose answer never ended goes back after 10 minutes.
- So a route that asks a model calls `takeTry` before it, and `countAnswer` after it **however it ended, also when the phone has hung up**: inside `ctx.waitUntil`, with the time it gave to `takeTry` as `takenAt`. Without that, whoever hangs up in time gets their try back every 10 minutes. Cloudflare gives `waitUntil` [30 seconds](https://developers.cloudflare.com/workers/runtime-apis/context/#waituntil) after the phone has gone. An answer that can take longer has to be counted, or stopped and counted, before they are over.
- The daily caps start again at midnight UTC, and `resetsAt` says when. The server has no time zone it can trust: one sent by the phone would start the day again.
- A purchase in Apple's sandbox opens paid parts too, because TestFlight and App Review buy there.
- How many free tries are used is deleted with the person, at the end of `DELETE /v1/me`, so a deletion that stops half way gives none back.

## 7. Bodies

`?` means the field may be left out.

<!-- made:payloads -->
**DeviceCreated**

```
token  text up to 64
```

**AppleSignIn**

```
identityToken  text up to 8192
name           text up to 120, or null
nonce?         text up to 200
```

**SignedIn**

```
account    text
hasBackup? yes or no
```

**Me**

```
plan           free / pro
state          none / active / cancelled / billing_retry / expired / pending
productId      any
founder        yes or no
nextProductId  any
renewsAt       time, or null
endsAt         time, or null
graceEndsAt    time, or null
checkedAt      time, or null
signedIn       yes or no
coach          { enabled, cap }
photos         { limit, used, resetsAt }
ai             { tier, lighterUntil }
consents       list of Consent, max 20
```

**PlanOffer**. By the server clock. There is one monthly and one yearly plan, for everyone. Prices always come from the App Store, never from here

```
foundingEndsAt  time, or null
messagesLeft    whole from 0
photosLeft      whole from 0
```

**Counts**. Added to a total for the day. The phone that sent it is not stored

```
day     day
counts  list of { name, detail, times }, max 60
```

**ConsentPut**. A no also deletes what the server holds of that kind

```
consents  list of Consent, max 20
```

**Consent**

```
kind     ConsentKind
granted  yes or no
at       time
wording  text up to 40
```

**AccountDelete**

```
appleCode  text up to 2048, or null
```

**PushRequest**

```
changes  list of Change, max 500
```

**Change**

```
id           text up to 200
deleted      yes or no
body         any
editedAt?    time
baseVersion? whole from 0
```

**PushResponse**

```
accepted  list of text, max 500
versions? map
stale?    list of { id, version, editedAt, deleted, body }, max 500
invalid?  list of { id, reason, field }, max 500
```

**PullResponse**

```
entries  list of { id, body, updatedAt, version? }, max 500
deleted? list of text, max 500
cursor?  text
more?    yes or no
```

**FoodHits**

```
items  list of FoodItem, max 50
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

**Nutrients**

```
kcal      number 0 to 20000
proteinG  number 0 to 5000, or null
carbsG    number 0 to 5000, or null
fatG      number 0 to 5000, or null
```

**PhotoRequest**

```
photoId    id
image      { type, base64 }
takenAt    time
localHour  whole 0 to 23
```

**ExerciseMatchRequest**. Names our own matching was unsure of, each with its nearest library lifts. Never the file

```
names  list of { name, options }, max 60
```

**ExerciseMatches**

```
matches  list of { name, id, p }, max 60
```

**CoachTurn**

```
turnId    id
text      text up to 4000
image     { type, base64 }, or null
origin    typed / voice / chip / reach
about     { kind, id, label }, or null
now       { at, day, clock, zone }
profile   text up to 1500
today     text up to 4000, or null
week      text up to 3000, or null
history   list of { from, text }, max 24
summary   text up to 2400, or null
memories  list of CoachMemory, max 30
prefs     CoachPrefs
```

**CoachResults**

```
results  list of { callId, ok, content }, max 8
```

**ApiError**

```
error          bad_request / unauthorized / plan_required / consent_required / too_young / not_found / busy / gone / too_large / unsafe / rate_limited / cap_reached / server_error / not_built / upstream / resting
message        text
requestId      text
field?         text
consent?       text
retryAfterSec? whole
resetsAt?      text
```
<!-- /made -->

## 8. After Release 1

Drafted so the data fits. Not built.

<!-- made:endpoints-later -->
#### `PUT /v1/health-files/{category}/{day}`

Store one day of readings, gzip JSON.

- Who: signed in · 120 a minute per person · up to 1 MB · R1.1
- Send: HealthFile. Get: 204 nothing
- Errors: `bad_request`, `consent_required`, `too_large`
- Sent twice: replaces that day's file

#### `GET /v1/health-files`

Which days are stored.

- Who: signed in · 30 a minute per person · R1.1
- Query: `since`. Get: 200 HealthFileList
- Errors: only the common ones
- Sent twice: only reads

#### `GET /v1/health-files/{category}/{day}`

Read one day's file.

- Who: signed in · 120 a minute per person · R1.1
- Get: 200 HealthFile
- Errors: `not_found`
- Sent twice: only reads

#### `PUT /v1/tracks/{sessionId}`

Store the points of a recorded route.

- Who: signed in · needs the `location` yes · 30 a minute per person · up to 5 MB · R1.2
- Send: TrackPut. Get: 204 nothing
- Errors: `bad_request`, `consent_required`, `too_large`
- Sent twice: replaces the file

#### `GET /v1/tracks/{sessionId}`

Read your own points file.

- Who: signed in · 60 a minute per person · R1.2
- Get: 200 TrackPut
- Errors: `not_found`
- Sent twice: only reads

#### `DELETE /v1/tracks/{sessionId}`

Delete the points file. Also happens when the session is deleted.

- Who: signed in · 30 a minute per person · R1.2
- Get: 204 nothing
- Errors: only the common ones
- Sent twice: nothing left to delete

#### `GET /v1/crew/sessions/{sessionId}/line`

A friend's route, with the start and end cut off by the server.

- Who: signed in · 30 a minute per person · R1.2
- Get: 200 CutLine
- Errors: `not_found`
- Sent twice: only reads

#### `PUT /v1/devices/current/push`

Where to send Crew notifications.

- Who: signed in · 10 a minute per phone · up to 4 KB · R1.1
- Send: PushToken. Get: 204 nothing
- Errors: `bad_request`
- Sent twice: same token, no change

#### `GET /v1/crew`

Boards, challenges, friends and what each may see. Read on opening and every 60 seconds while on screen.

- Who: signed in · 12 a minute per person · R1.1
- Get: 200 Crew
- Errors: only the common ones
- Sent twice: only reads. Unchanged: 304 by ETag

#### `GET /v1/crew/as/{viewer}`

Exactly what one friend gets, or "everyone". Feeds the preview.

- Who: signed in · 30 a minute per person · R1.1
- Get: 200 CrewPerson
- Errors: `not_found`
- Sent twice: only reads

#### `PUT /v1/crew/levels/{viewer}`

Choose what one friend sees, or "everyone" without a rule of their own.

- Who: signed in · 30 a minute per person · up to 2 KB · R1.1
- Send: CrewLevels. Get: 204 nothing
- Errors: `bad_request`, `not_found`
- Sent twice: same choice, no change

#### `DELETE /v1/crew/levels/{viewer}`

Same as everyone again.

- Who: signed in · 30 a minute per person · R1.1
- Get: 204 nothing
- Errors: `not_found`
- Sent twice: no change

#### `PUT /v1/crew/prefs`

Pause sharing, join boards, sit a week out.

- Who: signed in · 30 a minute per person · up to 2 KB · R1.1
- Send: CrewPrefsPut. Get: 204 nothing
- Errors: `bad_request`
- Sent twice: same choice, no change

#### `PUT /v1/crew/days/{day}`

Share a day. Holds only what at least one friend may see.

- Who: signed in · needs the `crew` yes · 10 a minute per person · up to 16 KB · R1.1
- Send: CrewDayPut. Get: 204 nothing
- Errors: `bad_request`, `consent_required`
- Sent twice: replaces that day. Refused once the week is locked

#### `POST /v1/crew/invites`

Make an invite that works once, for 14 days.

- Who: signed in · 5 a minute per person · R1.1
- Get: 201 InviteCreated
- Errors: `rate_limited`
- Sent twice: makes a second invite

#### `DELETE /v1/crew/invites/{id}`

Take an invite back.

- Who: signed in · 10 a minute per person · R1.1
- Get: 204 nothing
- Errors: `not_found`
- Sent twice: finds nothing the second time

#### `POST /v1/crew/invites/accept`

Join a friend, with what they may see set in the same step.

- Who: signed in · needs the `crew` yes · 5 a minute per person · up to 2 KB · R1.1
- Send: InviteAccept. Get: 200 CrewPerson
- Errors: `bad_request`, `gone`, `consent_required`
- Sent twice: says gone the second time

#### `PUT /v1/crew/people/{personId}/mute`

Stop or start notifications from one friend.

- Who: signed in · 30 a minute per person · up to 1 KB · R1.1
- Send: Mute. Get: 204 nothing
- Errors: `bad_request`, `not_found`
- Sent twice: same choice, no change

#### `DELETE /v1/crew/people/{personId}`

Remove or block. Neither sees the other from now on, and nobody is told.

- Who: signed in · 10 a minute per person · R1.1
- Query: `block`. Get: 204 nothing
- Errors: `not_found`
- Sent twice: finds nothing the second time

#### `DELETE /v1/crew/blocks/{personId}`

Unblock.

- Who: signed in · 10 a minute per person · R1.1
- Get: 204 nothing
- Errors: `not_found`
- Sent twice: finds nothing the second time

#### `POST /v1/crew/challenges`

Start a challenge.

- Who: signed in · needs the `crew` yes · 5 a minute per person · up to 4 KB · R1.1
- Send: ChallengeNew. Get: 201 Challenge
- Errors: `bad_request`, `consent_required`, `rate_limited`
- Sent twice: same id, same challenge

#### `POST /v1/crew/challenges/{id}`

Join, leave, invite, remove someone, or end it.

- Who: signed in · 20 a minute per person · up to 1 KB · R1.1
- Send: ChallengeAct. Get: 204 nothing
- Errors: `bad_request`, `not_found`, `gone`
- Sent twice: no change

#### `PUT /v1/crew/nods/{personId}/{day}`

Nod at a friend's day.

- Who: signed in · 30 a minute per person · R1.1
- Get: 204 nothing
- Errors: `not_found`
- Sent twice: same nod, no change

#### `DELETE /v1/crew/nods/{personId}/{day}`

Take a nod back.

- Who: signed in · 30 a minute per person · R1.1
- Get: 204 nothing
- Errors: `not_found`
- Sent twice: no change

#### `POST /v1/crew/reports`

Report a name, a score or behaviour to a person at Telic.

- Who: signed in · 5 a minute per person · up to 2 KB · R1.1
- Send: CrewReport. Get: 202 nothing
- Errors: `bad_request`, `not_found`
- Sent twice: joined to the first report

#### `POST /v1/live`

Start training together.

- Who: signed in · 5 a minute per person · up to 1 KB · R1.2
- Send: LiveNew. Get: 201 LiveTicket
- Errors: `bad_request`, `not_found`, `rate_limited`
- Sent twice: makes a second live session

#### `POST /v1/live/join`

Join with the code, or get a new ticket after a gap.

- Who: signed in · 10 a minute per person · up to 1 KB · R1.2
- Send: LiveJoin. Get: 200 LiveTicket
- Errors: `bad_request`, `not_found`, `gone`, `rate_limited`
- Sent twice: a new ticket

#### `GET /v1/live/{liveId}/socket`

The live session, over a WebSocket.

- Who: signed in · 30 a minute per person · R1.2
- Get: 101 nothing
- Errors: `not_found`, `gone`
- Sent twice: reconnects

#### `GET /v1/places/{cell}`

The public place list for one map square.

- Who: anyone · 60 a minute per address · LATER
- Get: 200 list
- Errors: `not_found`
- Sent twice: only reads

#### `GET /v1/places/{cell}/reports`

What people reported in that square.

- Who: anyone · 60 a minute per address · LATER
- Get: 200 PlaceReports
- Errors: only the common ones
- Sent twice: only reads

#### `POST /v1/reports`

Report equipment as broken, working, new or gone. Never tied to a person.

- Who: anyone · 10 a minute per address · up to 4 KB · LATER
- Send: PlaceReport. Get: 204 nothing
- Errors: `bad_request`, `rate_limited`
- Sent twice: one say per key, place and piece

#### `DELETE /v1/reports`

Take back every report made with these keys.

- Who: anyone · 5 a minute per address · up to 16 KB · LATER
- Send: PlaceForget. Get: 204 nothing
- Errors: `bad_request`
- Sent twice: nothing left to delete

#### `POST /v1/places/suggest`

Suggest a gym that is not on the list.

- Who: anyone · 3 a minute per address · up to 4 KB · LATER
- Send: PlaceSuggest. Get: 202 nothing
- Errors: `bad_request`, `rate_limited`
- Sent twice: one say per key
<!-- /made -->
