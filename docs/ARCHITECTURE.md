# Architecture

How Telic is built, and why. Every choice is in section 6 with what it was compared to. The ones still open to you are cards in [DECISIONS.md](DECISIONS.md); the technical ones are compared in [technical-choices](specs/technical-choices.md).

## 1. Five-minute read

Telic is an iPhone app that works with no signal. SQLite on the phone holds the truth. A small Cloudflare Worker keeps a copy for people who agree to it, runs the coach, looks up food and knows who has paid.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  AH["Apple Health"] --> UI["Screens<br/>and hooks"]
  UI --> DO["Rules: pure<br/>functions"]
  UI --> DB[("SQLite<br/>on the phone")]
  DB <-->|"only after<br/>a yes"| W["Cloudflare<br/>Worker + D1"]
  W --> CL["Claude API"]
  RC["RevenueCat"] --> W
```

Five ideas explain most of it:

1. **The phone decides, the server remembers.** Every tap is finished on the phone.
2. **Rules are pure functions.** Scoring, progression, calorie floors and rest are plain TypeScript with tests. The model never does arithmetic that matters.
3. **Contracts are code.** One set of Zod schemas serves the app, the Worker and the coach's tools. Documents are generated from them.
4. **The coach proposes, the person approves.** Nothing moves until a yes.
5. **Nothing leaves without a yes.** Saying no to everything still leaves a working app.

Release 1 is Today, recovery, lifting, food, coach, settings, subscription, consent and account deletion. Later work is marked R1.1 (Crew), R1.2 (runs, live training), LATER or HELD, as in the PRD. R2 always means Cloudflare's file storage.

### Words that may be new

| Word | Means |
|---|---|
| Expo, EAS | the toolkit around React Native, and its cloud that compiles and signs the iPhone app without a Mac |
| Development build | our own app shell with our native code, loading JavaScript from a computer |
| HealthKit | Apple's on-device health database and its permissions |
| HRV, SDNN, RMSSD | beat-to-beat variation, and two formulas for it that cannot be compared |
| Live Activity | the live card on the Lock Screen and in the Dynamic Island |
| Entitlement | an Apple permission in the app's signature; also "has a paid plan" |
| Changed mark | a flag on a record that is not backed up yet (`dirty` in the code). There is no second list |
| Tombstone | a deleted record kept as an empty row, so other phones learn it is gone |
| SSE | server-sent events: a response that stays open and arrives in pieces |

## 2. What is wrong in today's code

I checked each of these in the code on this branch. All are fixed in Release 1.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  A["App opens"] --> B["Registers this phone.<br/>No limit"]
  B --> C["Uploads the log.<br/>No question asked"]
  C --> D["Server stores it.<br/>No check"]
  D --> E["Skipped records<br/>are sent forever"]
  D --> F["Restore: all of it<br/>in one answer"]
```

| # | Today | Fix |
|---|---|---|
| 1 | The app uploads food, workouts and body details 8 seconds after a change, before sign-in, without asking | Every switch that sends data is off until a yes is saved. Food search sends only the words. Local-only is a full mode, not an error |
| 2 | The device token sits in AsyncStorage | Keychain (`expo-secure-store`), moved on first start, old copy erased |
| 3 | Restore sends a whole history in one response | Pages of 500 with a cursor |
| 4 | The last write to *arrive* wins, so an old offline edit can beat a newer one | Edit time and version on every record; stale writes are refused with the winner |
| 5 | A record the server skips is never reported. It stays marked as changed and is sent again at every sync, forever | Each record gets an answer: accepted, stale or invalid, with a reason |
| 6 | Anyone can register phones without limit | A rate limit per address, and phones with no data are cleaned up after 30 days |
| 7 | The server stores any JSON under 64 KB | Zod check per kind; refused records are logged by kind and field, never by content |
| 8 | "Pro" is a switch on the phone. The server knows nothing about it | The server keeps the entitlement and checks it before every paid call |
| 9 | The whole log is one object in React state, handed to every screen | A store with selectors (C5) |
| 10 | No way to delete an account | `DELETE /v1/me`, which also ends Sign in with Apple |
| 11 | README and the Settings screen say the server is not deployed. It is: it answered with 401 tonight | Fix both texts |
| 12 | `coach.ts` tells people injury risk climbs past 1.5 times their usual load. Nothing supports it | Say what the load is and offer an easier day |
| 13 | The server has no route tests, no package file, and re-runs `schema.sql` on each deploy | Migrations, route tests, its own package file |

## 3. Real paths

### A. Finish a set with no signal, then sync

```mermaid
%%{init: {"sequence": {"width": 80, "actorMargin": 18, "boxMargin": 4, "noteMargin": 6, "messageMargin": 26, "mirrorActors": false}}}%%
sequenceDiagram
  participant App
  participant DB as telic.db
  participant W as Worker
  App->>App: next set
  App->>DB: set,<br/>marked
  App--xW: 8 s later: no signal
  Note over App: nothing<br/>shows
  App->>W: online: set, time, version
  W->>W: compare
  W-->>App: accepted, version 4
  App->>DB: clear<br/>the mark
```

- Each set is its own record, so two phones in one workout do not overwrite each other's sets.
- The mark sits on the record itself, so a set edited five times offline is sent once.
- The write happens in one transaction, at the latest 0.4 seconds after the tap.

### B. Ask the coach to change the plan

```mermaid
%%{init: {"sequence": {"width": 80, "actorMargin": 18, "boxMargin": 4, "noteMargin": 6, "messageMargin": 26, "mirrorActors": false}}}%%
sequenceDiagram
  participant App
  participant W as Worker
  participant C as Claude
  App->>App: red flags?
  App->>W: "Knee is<br/>sore"
  W->>W: paid?<br/>agreed?
  W->>C: message,<br/>tools
  C-->>W: needs<br/>this week
  W-->>App: words +<br/>question
  App->>W: answer from<br/>SQLite
  W->>C: goes on
  C-->>W: a change,<br/>as a form
  W-->>App: checked,<br/>as a card
  App->>App: Approve
```

- The model never writes to a database. Our code checks its form on the server and again on the phone.
- A phone cannot answer inside a response that is already streaming, so each lookup is a second request.
- Approving works offline and backs up like a set does.
- 24 tools: 7 look something up, 14 propose, 3 only show. API_SPEC lists them.
- The server keeps a half-done turn for 10 minutes and the finished answer for 24 hours, so sending twice gives the same answer once. Then only counts stay.

### Where the decision model sits

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 28, "padding": 8}}}%%
flowchart TB
  M["Your message"] --> R["Rules: red flags,<br/>plan, cap, consent"]
  R --> D1["decide: what is asked,<br/>which data, which model"]
  D1 --> C["Claude, with only<br/>the tools it needs"]
  C --> H["Rules: floors,<br/>sore parts, limits"]
  H --> D2["decide: is this what<br/>was asked?"]
  D2 --> Y["Card. You approve"]
```

- **Rules come first and last.** The decision model only narrows: fewer tools, a cheaper model for simple talk, a second look before the card.
- **It fails safely.** Slower than 0.4 seconds for the coach or 0.8 for a photo, an error, or not sure enough: use the strong model with every tool, and make the change wait for a tap even where the coach may act alone.
- **It can be steered** by text in a message or a food name. It can only answer with options we gave it, and every option has a way out ("other", "none of these").
- **No shopping for a yes.** When a rule refuses a change, the refusal is counted by what it would touch, over the whole chat. After the second, the coach stops asking and asks you.
- **Logged:** question, version, model, certainty, time, and whether you agreed. No person and no text.
- **Release 1 uses it for** coach messages, checking changes, telling a meal from a label or a menu, matching photo foods to the index, and matching exercise names on import. Later: whether a notification is worth it, and what to remember.
- **Never for** the recovery score, calories, targets, loads, or as the only safety check.

### C. Log a food photo

```mermaid
%%{init: {"sequence": {"width": 80, "actorMargin": 18, "boxMargin": 4, "noteMargin": 6, "messageMargin": 26, "mirrorActors": false}}}%%
sequenceDiagram
  participant App
  participant W as Worker
  participant C as Claude
  App->>App: drop place
  App->>W: photo
  W->>W: paid?<br/>agreed?
  W->>W: meal or<br/>label?
  W->>C: photo +<br/>form
  C-->>W: foods,<br/>amounts
  W->>W: match<br/>in index
  W-->>App: list with<br/>calories
  App->>App: fix, Log
```

- Calories come from the food index when there is a match. The model names foods and guesses amounts.
- The photo is dropped when the answer is sent.

### D. Find a food

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 28, "padding": 8}}}%%
flowchart TB
  T["You type"] --> P["Phone: your foods,<br/>then plain foods"]
  P --> S["Shown at once,<br/>also offline"]
  P --> N{"Signal?"}
  N -->|yes| W["Server: packaged<br/>and restaurant foods"]
  W --> U["Added underneath.<br/>Nothing moves"]
  B["Barcode"] --> W
```

- Only the words go to the server, without your log. They are not stored with the phone.
- A barcode is looked up in your own foods, then the packaged list, then Open Food Facts, which sits in a database of its own.

### E. Buy Pro

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 28, "padding": 8}}}%%
flowchart TB
  A["/subscribe:<br/>monthly or yearly"] --> P["Apple's own<br/>payment sheet"]
  P --> R["RevenueCat<br/>checks the receipt"]
  R --> W["Our server asks:<br/>is that so?"]
  W --> E["Stored: pro,<br/>until this date"]
  E --> C["Coach and photos<br/>open"]
```

- Two products. A founder pays the normal yearly price. If a price ever goes up, Apple lets us [keep current subscribers on theirs](https://developer.apple.com/help/app-store-connect/manage-subscriptions/manage-pricing-for-auto-renewable-subscriptions/), so the lock needs no third product. It ends if they let the plan end.
- Every coach message and photo is checked against the stored answer. The app only shows it.
- **Free tries** are counted on the server for the token in your phone's keychain. RevenueCat's own id changes with each reinstall, so it is never used for that.
- There is no weekly limit. After heavy use in a month a lighter model answers, once it has passed the safety questions. A daily guard stops abuse.

### F. This morning's score

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 28, "padding": 8}}}%%
flowchart TB
  H["Apple Health:<br/>sleep, HRV, pulse"] --> M["One night, from<br/>the best source"]
  M --> S["Score against<br/>your own usual"]
  L["Your last<br/>sessions"] --> S
  S --> T["Today: the session,<br/>and a lighter offer"]
  S --> N["Next notices"]
```

All of it runs on the phone, with no model and no signal. Something missing makes the score partial and says what. [scoring.md](scoring.md) has the numbers.

### G. Know which gym this is

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 28, "padding": 8}}}%%
flowchart TB
  O["App opens, or a<br/>workout starts"] --> L{"Location<br/>allowed?"}
  L -->|no| U["Your usual place"]
  L -->|yes| F["One fix"]
  F --> P["Compared with your<br/>pins, on the phone"]
  P --> W["Weights this<br/>place can load"]
  U --> W
```

Places are added by hand in Release 1. The fix and the pins never leave the phone, not even with a yes.

### H. A new phone

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 28, "padding": 8}}}%%
flowchart TB
  S["Sign in<br/>with Apple"] --> J["Phone joins<br/>your person"]
  J --> P["Pull pages<br/>of 500"]
  P --> C["Check each record<br/>against its contract"]
  C --> W["Write all<br/>in one go"]
  W --> T["Today opens"]
```

If it stops half way, nothing was written and it starts again. A field written by a newer version is kept as it came.

### I. From a task to your phone

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 28, "padding": 8}}}%%
flowchart TB
  T["Tests written<br/>from the PRD"] --> C["Code, in its<br/>own branch"]
  C --> V["All checks, then<br/>a second agent"]
  V --> W["Simulator walk<br/>on GitHub's Macs"]
  W --> R["build/r1"]
  R --> B["Expo build,<br/>4 at most"]
  B --> F["TestFlight:<br/>your iPhone"]
```

[GUARDRAILS](GUARDRAILS.md) section 3 has the dates. Only you submit to Apple.

## 4. Sync

Decided by you: last edit wins, per record, with an edit time and a version, and each set is its own record.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  IN["Change made<br/>from version N"] --> Q1{"Is N still<br/>the stored one?"}
  Q1 -->|yes| OK["Accept.<br/>Now N + 1"]
  Q1 -->|no| Q2{"Edited later<br/>than the stored?"}
  Q2 -->|yes| OK
  Q2 -->|no| ST["Refuse as stale,<br/>send the winner"]
  ST --> PH["Phone takes<br/>the winner"]
```

- **A lost answer is harmless.** The same change sent twice is recognised by its edit time and accepted once.
- **A wrong clock** cannot win forever: an edit time in the future is cut to the server's time.
- **Deletes** are tombstones with the same rules. Deleting beats an older edit and loses to a newer one. A removed workout takes its sets with it, whatever their edit time, unless the workout itself comes back by a later edit.
- **Old app builds** send no version. The server stamps those with the time they arrive, as today.
- **What this does not do:** merge two edits inside one record. If both phones rename the same routine, one name wins. The phone makes three exceptions: the profile, the preferences and the lifting settings are joined field by field; a lift that still has sets stays in its workout; and a recovery check that does not say how the person felt takes that from the other copy.

### Life of a record

```mermaid
stateDiagram-v2
  [*] --> OnPhone: created
  OnPhone --> Waiting: consent given
  Waiting --> BackedUp: accepted
  BackedUp --> Waiting: edited
  Waiting --> NeedsFix: invalid
  BackedUp --> Deleted: tombstone
```

Bringing it all back to a new phone (section 3, H) runs only where nothing is logged yet.

## 5. Consent, accounts and deletion

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  L["Local-only:<br/>where all start"] -->|"food search,<br/>coach"| N["Nameless:<br/>a token, no person"]
  N -->|"Sign in<br/>with Apple"| S["Signed in:<br/>backup possible"]
  S -->|"delete"| L
```

- **Local-only** is where everyone starts. Nothing they log goes anywhere, and every free feature works.
- **Nameless:** the phone has a token but no person. Food search sends only the words. The coach and photos send what each needs, after their own yes. Nothing is stored as a backup.
- **Signed in:** backup can be switched on, per category. It needs sign-in because nothing else could give the data back on a new phone.

**What is asked, and when.** Each yes is saved with its date and the wording shown, on the phone and the server. The server refuses data for a category without one.

| Asked | Covers |
|---|---|
| When backup is first offered, one screen with a row for each | training; food and water; sleep and recovery; weight and measures; heart readings |
| First place added, if backup is on | the names and equipment of places. Never where they are |
| Last step of the first run | start-up times and crash reports, with no health data |
| First coach message | what goes to our server, Cloudflare's decision model and Anthropic |
| First food photo | that photo, to the same three |
| First recorded route, R1.2 | routes |
| First cycle or medicine entry, HELD | that category |
| First progress photo, LATER | backup of those photos |

- Each has its own switch in Settings, off until you say yes. Off stops new uploads at once and asks whether to delete what is already stored.
- **After a no the server keeps no content of that kind.** What the server knew as deleted before that no stays as an empty row until the account is deleted: its id, its kind, when it was removed and which phone said so. Without that row the next yes would bring it back from another phone. A deletion that arrives during a no is not noted. `docs/SCHEMA.md`, section 8.
- **Where a place is never leaves the phone,** not even with a yes. Pins sit in their own table, and a test fails if any record can hold coordinates.
- Stored is not the same as sent to the model. A coach message carries only what the question needs.
- Nothing is used for ads, sold, used for training, or put in iCloud.

**Deleting an account** removes server rows, files and coach history, then ends Sign in with Apple. The phone keeps its data unless the person also erases it.

```mermaid
%%{init: {"sequence": {"width": 80, "actorMargin": 18, "boxMargin": 4, "noteMargin": 6, "messageMargin": 26, "mirrorActors": false}}}%%
sequenceDiagram
  participant App
  participant W as Worker
  participant A as Apple
  App->>App: cancel plan?
  App->>A: sign in once more
  A-->>App: one-time code
  App->>W: delete me<br/>+ code
  W->>W: destroy<br/>key, rows
  W->>A: revoke
  W-->>App: deleted
  W->>W: files, in<br/>a day
```

Asking Apple again at that moment means we never store an Apple token. Once the file key is gone the files cannot be read, even before they are erased.

## 6. Every choice

"Who" is **owner**, **going ahead** (my pick, in the DECISIONS table), **code** (it was there when I arrived; I found no recorded reason, so the why is mine) or **proposed**. "Undo" is how hard it is to reverse.

| # | Choice | Who | Undo |
|---|---|---|---|
| C1 | Expo and React Native | code | very hard |
| C2 | iPhone only | owner | medium |
| C3 | Expo Router | code | medium |
| C4 | Tamagui behind a kit | code | medium |
| C5 | One reducer in React context | code, change proposed | easy |
| C6 | SQLite on the phone is the truth | code, D14 | very hard |
| C7 | JSON body per row, with Drizzle | code, going ahead (T1) | hard |
| C8 | Zod contracts shared by both sides | proposed | easy |
| C9 | One server table, last edit wins | owner | hard |
| C10 | Rows owned by a person | owner | hard later |
| C11 | Cloudflare Workers and D1 | owner and code | medium |
| C12 | Own domain, `api.telicapp.com` | owner | very hard later |
| C13 | Device token plus Sign in with Apple | code | medium |
| C14 | Claude Sonnet 5.6 | going ahead (D13) | easy |
| C15 | Our own agent loop, tools on the phone | going ahead (T3) | medium |
| C16 | Our own food index | going ahead (T6) | easy |
| C17 | RevenueCat | owner | medium |
| C18 | HealthKit library | code | easy |
| C19 | Fitbit HRV through Google: out of Release 1 | owner | easy |
| C20 | Widgets in TypeScript | code | easy |
| C21 | EAS Build | code | easy |
| C22 | Maestro on GitHub's Macs | code | easy |
| C23 | Jest on pure code | code | easy |
| C24 | Expo Observe for errors | proposed | easy |
| C25 | Local notifications only | proposed for Release 1 | easy |
| C26 | RepDB names, our own exercise pictures | **your card 5** | easy |
| C27 | Over-the-air fixes | proposed | easy |
| C28 | R2 for raw health files | going ahead (T5) | easy |
| C29 | A decision model behind `decide()` | owner. Clef 2 is my pick | easy |
| C30 | MapLibre with our own map file, R1.2 | proposed | medium |
| C31 | Reanimated, Gesture Handler and SVG for motion and charts | code | easy |
| C32 | Answers arrive as server-sent events | proposed | easy |
| C33 | Two kinds of limits | proposed | easy |
| C34 | A separate test server | owner | easy |
| C35 | Wrangler, not Cloudflare's new `cf` tool | code, going ahead | easy |
| C36 | One look at your location, compared on the phone | proposed | easy |
| C37 | The keyboard's dictation, no speech module | proposed | easy |
| C38 | iOS 18 and later | going ahead | easy to widen |
| C39 | Coach chat and memory on the phone | going ahead (T4) | easy |
| C40 | Screens checked in a browser between walks | proposed | easy |
| C41 | The code and its tests come from different agents | proposed | easy |
| C42 | Public repository, one release branch | going ahead | easy |
| C43 | A Durable Object for each live session, R1.2 | proposed | easy |
| C44 | Swift for the recorder and the figure, R1.2 | proposed | medium |

### C1. Expo and React Native
- **Why:** your language, builds from Windows with no Mac, and most of the app is lists, forms and charts.
- **Not SwiftUI:** best access to widgets, Watch and HealthKit, but needs a Mac and a new language and shares nothing with the Worker.
- **Not Flutter:** good drawing, but Dart, and weaker HealthKit and widget support.
- **Costs:** a new SDK about three times a year. Native edges (3D, Watch, background recording) are harder than in Swift.
- **Change when:** a Watch app becomes the main product. That part would be Swift either way.

### C2. iPhone only
- **Why:** Apple Health is the data source, and one platform is what one person can finish.
- **Not Android too:** Health Connect is a second integration and a second set of tests. **Not web:** no health data.
- **Costs:** Android friends cannot join a Crew.
- **Change when:** Crew growth stalls because of it.

### C3. Expo Router
- **Why:** a file is a screen, deep links come free, and an agent can find a screen by its route.
- **Not React Navigation by hand:** Router sits on it; more code for the same thing. **Not a native navigation library:** smoother in places, outside Expo.
- **Costs:** route params are strings, so pass ids, never objects.
- **Ours, not the system's:** the tab bar (`TabBar` in `ui/kit`, given to Router's `Tabs`), because the + stands out over its top line and is touched there. The + sheet and the water sheet (`SheetFrame`), as transparent screens over the one before: iOS's own sheet floats in from the sides at a low height. Cost: the drag to close and the way up are our code.
- **Change when:** no reason in sight.

### C4. Tamagui behind a kit
- **Why it is fine:** ten files in `ui/kit` import it. Screens import the kit, so it can be swapped without touching them.
- **Weak spot:** it exists to share styles between web and native, which we do not do. Its config has sharp edges (a launch crash on December 20) and it is a large dependency.
- **I would use instead:** React Native styles with our `tokens.ts`. **Or NativeWind**, Tailwind for native, if you want the class names you know.
- **Costs of switching now:** a day or two and a full visual re-check, for nothing a user sees.
- **Change when:** it blocks an SDK upgrade or shows up in a profile.

### C5. One reducer in React context
- **Good:** every change goes through one tested function. Saving and sync hang off it.
- **Weak:** `useLog()` hands each screen the whole log, so any change redraws every screen that uses it. 28 files do.
- **Instead:** keep the reducer, hold it in a Zustand store, read through selectors. `useLog()` stays as a wrapper so screens move one at a time.
- **Not Redux Toolkit:** same idea, more ceremony. **Not live SQL queries:** every read turns async and the pure tests go.
- **Costs:** about half a day.
- **Change when:** in Release 1, before the coach.

### C6. SQLite on the phone is the truth
- **Why:** gyms have bad signal, and logging cannot wait. It is also the only way "no" to backup can work.
- **Not server first:** simpler with two devices, but every tap needs a network or a fake one.
- **Not a sync engine** (PowerSync, ElectricSQL, CloudKit): made for live merging between devices. A vendor in the middle of the most important data, and Apple forbids keeping personal health information in iCloud.
- **Costs:** we own migrations on phones we cannot reach. A bad one is the worst bug we can ship.
- **Change when:** an iPad or web version is edited at the same time as the phone.

### C7. JSON body per row, with Drizzle
- **What:** one `records` table: kind, id, day, parent, edit time, version, and the record as JSON. A changed record carries a mark until it is backed up. Today there are three tables and a key-value one.
- **Why:** a new optional field needs no migration, and designs still change nightly.
- **Not a table per kind:** clearer to look at, but about 25 tables with the same sync columns, and a new kind means a migration on every phone. **Not typed columns everywhere:** better SQL, and every design change becomes a migration.
- **Not a document store** (MMKV, Realm): no real queries, or a vendor that dropped its sync product.
- **Weak today:** nothing checks the JSON. A bad record is found when a screen crashes. C8 fixes that.
- **Costs:** no SQL over sets. Bests are worked out in TypeScript. I loaded a made-up 5-year log in 59 ms on a server; a phone is slower but far from a problem.
- **Change when:** opening takes over a second. Add one small table of bests.

### C8. Zod contracts shared by both sides
- **Why:** one definition gives the type, the check at run time, the API document and the coach's form.
- **Not tRPC:** fine for one deploy; we will have old app versions calling a new server for months.
- **Not OpenAPI first:** YAML as the source, and no checks inside the app.
- **Costs:** a small library in the app and a little time per request.
- **Change when:** I do not expect to.

### C9. One table on the server, last edit wins
- **What:** one row per record, keyed by person and `kind:id`. Section 4 has the rule.
- **Why:** a new kind of record needs no new table.
- **Not a table per kind:** repeats the phone's schema for data the server mostly just keeps.
- **Not CRDTs** (data types that merge edits from several places): right for shared documents, heavy for one person's log.
- **Costs:** the server cannot easily ask questions across people.
- **Change when:** Crew needs numbers. It gets small tables with only what is shared.

### C10. Rows owned by a person
- **Today:** rows belong to a phone. Signing in links phones, and every read merges them.
- **Instead:** a phone's first call makes a nameless person. Signing in names them, or joins the phone to the person who already has that Apple ID. Every table has one `person_id`.
- **Not joining on read:** purchases, versions, memory and deletion each need one owner. **Not sign-in first:** Apple asks apps to work without a login where they can.
- **Costs:** one careful migration now.
- **Change when:** now, while there is one user.

### C11. Cloudflare Workers and D1
- **Why:** you know it, there is no server to run, and D1 is SQLite like the phone.
- **Not Supabase:** Postgres, sign-in and files in one box, and a good fit too. A second system to learn, with row rules as the security model.
- **Not Firebase:** strong offline sync, but Google holds the health data and queries are limited.
- **Weak:** D1 stops at 10 GB and runs one query at a time (section 10).
- **Costs:** the paid Workers plan before launch. The free one allows 10 ms of computing per request, too little for the coach.
- **Change when:** the database nears 5 GB. Split by person, or give each person a Durable Object.

### C12. Own domain
- **Why:** Cloudflare calls `workers.dev` a hobby address and applies a browser check there that we cannot turn off. Invite links tie to the domain.
- **Not staying:** the old address must live as long as the oldest installed app. **Not looking the address up at start:** one more thing that can fail before the app opens.
- **Decided:** `api.telicapp.com`. You buy it by January 2, and task S8-06 moves the app over. The workers.dev address is used only until then, and stays up for builds that have it inside.

### C13. Device token plus Sign in with Apple
- **What:** the phone gets a random 256-bit token. The server keeps only its hash.
- **Why:** no passwords. Food search, the coach and photos work without signing in; backup needs it, or nothing could give the data back.
- **Not short tokens with refresh:** better if one leaks, but a phone offline for months must still sync. We make ours revocable instead.
- **Not Clerk or Auth0:** made for many sign-in methods. We need one.
- **Change when:** Android, which needs a second way in.

### C14. Claude Sonnet 5.6
- **Why:** strong with tools and tone, and no forced storage of prompts for 30 days, which Opus 5.6 and Fable 5.2 have. Anthropic's normal commercial retention still applies and must be in the privacy policy.
- **Not Opus 5.6:** twice the price for this job, and the storage rule. **Not Haiku 5.5:** about 20 times cheaper; used for simple messages, summaries and after heavy use, each only after it passes the same safety questions. It takes at most 20 strict tools, so our code checks more of its calls.
- **Change when:** the tests say a cheaper model is as good. The model is one server setting.

### C15. Our own agent loop, tools on the phone
- **What:** about 200 lines in the Worker: call the model, run what it asks for, repeat, at most 6 times.
- **Why:** the safety checks and caps are ours and readable. The phone answers data questions with the same functions the screens use, so numbers cannot disagree. It works for people who said no to backup.
- **Not the server's copy:** one trip fewer, but it can be behind, and the rules would have to run on the server too.
- **Not an agent framework** (Cloudflare Agents, LangGraph): made for long jobs. More to learn than it saves.
- **Costs:** one extra round trip per question. Close the app mid-answer and you send it again.
- **Change when:** the coach has to work while the app is closed.

### C16. Our own food index
- **Today:** the phone asks Open Food Facts directly. Free, uneven for US food, and [limited to 10 searches a minute](https://openfoodfacts.github.io/openfoodfacts-server/api/), with a warning not to search as someone types.
- **Instead:** plain foods (USDA) ship inside the app, so "egg" is found with no signal. The Worker adds packaged and restaurant foods from our own index. Open Food Facts is only the second try for a barcode.
- **No model orders the results:** it would need a connection and cost money on a free feature. The rules pass all 72 of the food design's test searches.
- **Not FatSecret:** its terms bar nutrition advice, by the design research. **Not the model for typed search:** slower, and it invents numbers.
- **Costs:** loading and refreshing it. Open Food Facts has share-alike terms, so its data stays in a database of its own.
- **Change when:** people cannot find what they eat. Count failed searches from day one.

### C17. RevenueCat
- **Why:** it checks receipts, renewals and refunds and tells our server.
- **Two products,** monthly and yearly. Founders pay the same yearly price and keep it.
- **Not our own StoreKit code:** no middleman, but the most expensive bugs in the app would live there. **Not a web checkout:** more setup and rules.
- **Costs:** a small share of sales past a free allowance. It sees an account id and purchases, never health data. LAUNCH notes a packaging problem to test on January 3.
- **Change when:** the fee is worth more than a week of work.

### C18. HealthKit library
- **What:** `@kingstinct/react-native-healthkit` 16. Typed and active, with the incremental reads section 7 needs.
- **Not our own Swift module:** more Swift to keep. **Not react-native-health:** older, slower to follow Apple.
- **Weak:** a small community project under our most important input. Two files use it, so replacing it stays small.
- **Change when:** it trails an iOS release by more than a month.

### C19. Fitbit HRV through Google
- **Out of Release 1.** Google caps an unverified app at 100 people until a security review. The code stays, switched off.
- **Other ways:** a data vendor for every wearable (another company holding health data), or scoring without HRV, marked partial. Release 1 does the second.
- **Change when:** the review is worth its price.

### C20. Widgets in TypeScript
- **What:** `expo-widgets` turns a TypeScript function into the Lock Screen card.
- **Not a Swift widget:** more control, a Swift target to maintain. **Not skipping it:** the rest countdown there is one of the best parts of the lifting logger.
- **Weak:** a young package. The function can only use what is written inside it.
- **Change when:** a design needs something it cannot draw.

### C21. EAS Build
- **Why:** signed iPhone builds without a Mac, and signing is set up there.
- **Not GitHub's Macs with Fastlane:** we would handle Apple certificates. We already compile the simulator app there, so it is a real plan B. **Not Xcode Cloud:** wants a native project in the repo.
- **Costs:** 15 iPhone builds a month on the free plan, in a slow queue.
- **Change when:** builds run out in launch month.

### C22. Maestro on GitHub's Macs
- **Why:** the only check that runs the real app: taps, SQLite, the Health sheet. Free while the repo is public.
- **Not Detox:** faster, but breaks more with new React Native versions. **Not Expo Simulators:** simpler, needs a paid plan.
- **Weak:** about 45 minutes, and Macs are often not free. It cannot test feel, camera or real health data.
- **Change when:** people stop running it. Split out a five-minute smoke test.

### C23. Jest on pure code
- **Why:** rules and database code run in Node in seconds, against real SQLite.
- **Not Vitest:** nicer, not worth a change by itself. **Not snapshots:** they break often and prove little.
- **Weak:** the Worker has one test file. Release 1 adds route tests in Cloudflare's own test runtime.
- **Change when:** the suite passes a minute.

### C24. Expo Observe for errors
- **Today:** nothing. If the app fails on someone's phone, we do not know.
- **Why:** no new vendor, and a random install id instead of a user. Apple's own reports cover native crashes.
- **Not Sentry:** the stronger tool, but it collects more by default, so it needs careful scrubbing in a health app. **Not nothing:** not for paying users.
- **Rule:** off until you agree. Then the error, the screen, the version and start-up times. Never a record.
- **Change when:** we cannot find a crash with it.

### C25. Local notifications only
- **Why:** rest alerts, the morning call and nudges are known on the phone ahead of time.
- **Not push for everything:** a push key, a schedule per person, time zones on the server. **Not push for the coach yet:** its own messages are written on the phone from rules and fixed templates, with no model.
- **Costs:** the morning text cannot quote a score the phone has not read.
- **Change when:** Crew. A nod from a friend needs push.

### C26. Exercise names from RepDB, pictures of our own
- **Today:** names, muscles, steps and pictures are downloaded from RepDB at install. We may ship its pictures but not republish them, and this repository is public.
- **Instead:** we draw our own from one posed figure (`scripts/pictures`). They are ours, so they are committed in `assets/exercises`. RepDB's stay in `assets/repdb`, which git ignores, until ours replace them. A lift without an approved picture shows its equipment.
- **Not buying a set:** one evening of work, but another company's look, and it could not sit in a public repository. It stays the fallback if every lift must have a picture at launch.
- **Weak:** 93 of about 600 are drawn, and nobody who trains has approved one yet. The names still depend on someone else's repository, so keep a private copy.
- **Change when:** you have looked at the 93.

### C27. Over-the-air fixes
- **What:** EAS Update ships new JavaScript in minutes without App Review.
- **Why:** a crash on launch day is fixed in an hour, not days.
- **Not leaving it off:** costs days in the week that matters most. **Not using it for features:** those go through Apple.
- **Costs:** an update must match the native build it runs in. A fingerprint check holds that.
- **Careful:** the app checks for one itself, after the first run. Nothing may touch the network before the age question.
- **Change when:** no reason in sight. Task S0-10 switches it on.

### C28. R2 for raw health files
- **Why:** a day of readings is one small file, and files have no size ceiling. Section 7 has the numbers.
- **Not rows in D1:** full at about 16 people a year. **Not packed rows in D1:** they share its 10 GB with the logs.
- **Costs:** one more place to delete from, so deletion first destroys the person's key.
- **Change when:** we need questions across many people's readings.

### C29. A decision model behind `decide()`
- **What:** a small model that picks from answers we wrote and says how sure it is. You asked for this kind of model. My pick is Clef 2 on Cloudflare; Jev speaks the same language, so changing is one setting.
- **Why Clef 2:** Cloudflare already hosts everything, says it keeps no inputs or outputs from Workers AI and trains on none of them, and the weights are open. So the consent screen names no extra company.
- **Not Jev direct:** cheaper per token, but its zero-retention terms are only on a custom plan. Cloudflare also resells Jev and marks it zero retention, but that list stops at 1.14 and the current version is 1.16.
- **Not Claude for these:** slower and dearer for a yes or no, and it writes text we would have to read.
- **Weak:** the model id has no date, so Cloudflare could change it under us. A fixed set of cases runs daily and warns if answers move.
- **Costs:** a fraction of the coach's own cost, about 0.1 to 0.2 seconds, and a labelled set of our own cases per decision. Until a decision is tuned on those, its answer is logged and the safe choice is used.
- **Change when:** Jev or a later Clef beats it on our own cases.

### C30. MapLibre with our own map file
- **What:** for run maps in R1.2. An open map engine draws our style from one world file kept in R2, served by a small Worker.
- **Not Apple Maps:** free and simple, but it cannot be restyled this far. **Not OpenFreeMap:** free, but it may stop without notice, and its tiles would need another style.
- **Costs:** a 141 GB file to refresh every three months, a domain, and a credit to OpenStreetMap on every map and shared picture.
- **Weak:** nobody has compiled it with SDK 58 yet. That build is the first task.
- **Change when:** that build fails, or the file host becomes a burden.

### C31. Reanimated, Gesture Handler and SVG
- **Why:** both run on the phone's drawing thread, so a drag stays smooth while JavaScript is busy. Expo ships matching versions. Charts are a few SVG lines each.
- **Not a chart library** (Victory, Skia charts): a big dependency to restyle into something this plain. **Not Lottie:** nothing in the designs needs it.
- **Costs:** two libraries that must match each SDK.
- **Change when:** a chart needs thousands of points. Then draw that one with Skia.

### C32. Answers arrive as server-sent events
- **What:** a normal request whose answer stays open and comes in pieces.
- **Why:** words show in a second or two, and nothing is held open between messages.
- **Not a WebSocket:** both sides can talk at any time, which one question at a time does not need. **Not waiting for the whole answer:** ten silent seconds feels broken.
- **Weak:** the phone cannot answer inside the stream, so a lookup is a second request.
- **Change when:** the coach should be interrupted by voice.

### C33. Two kinds of limits
- **What:** floods are stopped by Cloudflare's rate limits, counted roughly in each location. Anything that costs money is counted exactly in our database.
- **Why:** the first is free and fast, the second must be right.
- **Not one system for both:** exact counting on every request loads D1 for nothing.
- **Change when:** someone gets around it. Apple's App Attest is the next step.

### C34. A separate test server
- **What:** `telic-api-staging`, with its own empty database. Walks and development builds use it.
- **Why:** today a walk writes to the server your phone uses.
- **Not a local server only:** the simulator runs on GitHub's Macs. **Not test rows in the live database:** one mistake touches real data.
- **Costs:** two places for each secret.
- **Change when:** no reason in sight.

### C35. Wrangler, not `cf`
- **Why:** the deploy already works with it, and [existing projects may keep it](https://developers.cloudflare.com/agent-setup/antigravity-cli/).
- **Not `cf` now:** Cloudflare made it [the recommended tool on December 8](https://developers.cloudflare.com/changelog/post/2026-12-08-general-availability/). It is three weeks old, and moving changes the deploy during the build.
- **Change when:** after launch. `cf migrate` does it in one step.

### C36. One look at your location
- **What:** `expo-location` asks for one fix while the app is open. Our code compares it with your saved pins.
- **Not iOS geofences:** they need "Always" access and wake the app in the background, for a small gain. **Not Apple's place search:** its terms do not let us keep the results.
- **Costs:** a permission question, asked only when you add a place.
- **Change when:** routes come in R1.2. They get a recorder of their own.

### C37. The keyboard's dictation
- **Why:** the iPhone keyboard has a microphone already. It works in the coach and in food search, with nothing to build and no extra permission.
- **Not a speech module:** it gives the coach's own microphone button and live bars from the design. It is one more native part, two permissions, and a third-party package.
- **Change when:** the first update, if people talk to the coach.

### C38. iOS 18 and later
- **Why:** the packages allow 16.4. Each older version is one more to test, and you are the one tester. iOS 18 runs on iPhones back to the XS and XR from 2018, and is the first with Apple's workout effort score.
- **Not 16.4:** a few more people, two more versions of Lock Screen behaviour. **Not only the newest:** drops people for nothing we use.
- **Change when:** people ask. Lowering it later is easy, raising it is not.

### C39. Coach chat and memory on the phone
- **Why:** one rule for all data and one way to delete it. It also works for someone who said no to backup.
- **Not only on the server:** "forget this" would need a signal. **Not nowhere:** a coach that forgets your shoulder is a bad coach.
- **Costs:** each message carries what it needs, a few kilobytes.
- **Change when:** the coach has to think while the app is closed.

### C40. Screens checked in a browser between walks
- **What:** `npm run looks` opens every screen in the web preview, takes pictures, and finds cut-off text, small targets and missing labels.
- **Why:** a walk takes 45 minutes and the Macs are often busy. This takes minutes on any machine.
- **Not pictures compared pixel by pixel:** they fail on every small change, and people stop reading them.
- **Weak:** no Apple sheets, haptics, camera or Health. The walk still decides.

### C41. The code and its tests come from different agents
- **Why:** one that writes both can make the test agree with the mistake. A hook stops the coder from touching the test.
- **Not one agent for both:** cheaper, and you would be the one to find the holes.
- **Costs:** more of your weekly allowance for each task.
- **Change when:** the allowance is the limit. Then keep it for safety, sync and money.

### C42. Public repository, one release branch
- **Why public:** GitHub's Macs are free only then. **Why `build/r1`:** `main` can deploy the live server, so agents never go near it.
- **Not private now:** a month's included Mac time is about one walk.
- **Costs:** anyone can read the plan and the code. Prices, costs and design pictures stay out.
- **Change when:** at launch, if you want it closed. What was public may have been copied.

### C43. A Durable Object for each live session, R1.2
- **What:** a tiny server that exists for one session and holds both phones' sockets.
- **Why:** two phones must agree on the turn and one clock within a second.
- **Not asking every few seconds:** rest timers drift apart. **Not phone to phone:** fails when you train apart.
- **Change when:** no reason in sight. Everything else in Crew works without it.

### C44. Swift for the recorder and the figure, R1.2
- **Why:** recording with the screen locked needs its own location session, or iOS leaves gaps. The figure is rebuilt while you drag, too slow in JavaScript.
- **Not `expo-location` for runs:** its background mode misses that session. **Not a ready 3D body model:** the best known one may not be used commercially.
- **Costs:** Swift we have to keep. Your language is TypeScript, so it stays small and behind one file each.
- **Change when:** Expo's new location module leaves beta.

## 7. Raw Apple Health data

You decided everything may leave the phone. This is how, without breaking the database.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  H["Apple Health"] -->|"only what is new"| P["Phone: one packed<br/>file per day"]
  P --> Q{"Yes for this<br/>category?"}
  Q -->|no| S["Stays on<br/>the phone"]
  Q -->|yes| W["Worker"]
  W --> F["R2: file, locked with<br/>the person's key"]
  W --> I["D1: one<br/>index row"]
```

**How big.** I packed made-up days with realistic counts:

| Person | A day | A year |
|---|---|---|
| Older Apple Watch, about 300 heart readings plus a workout | 4 KB | 1.4 MB |
| Watch Series 12, if every five-second reading is kept (17,280) | 17 KB | 6 MB |
| The same day as database rows | 1 to 2 MB | 630 MB |

Apple has not said whether the new Watch stores every reading, so 17 KB is the top end.

**So D1 does not fit it as rows:** 10 GB would be full at about 16 people a year. Packed files in R2 have no such ceiling, and 1,000 people at the top end are 6 GB a year. D1 keeps the logs, the daily totals and the index.

- **Sending:** once a day in the background or on opening, over Wi-Fi by default. A late reading replaces that day's file.
- **First time:** the last 60 days, which is what the score uses. Older history only if the person asks.
- **Locked:** each person has a random key, stored wrapped by a server secret. R2 encrypts each file with it.
- **Kept:** until the switch goes off, the person deletes it, or the account is deleted. Raw heart readings older than 13 months are thinned to one a minute. That number is my pick.
- **The coach** gets a summary worked out from it, never the file.

**In stages, to protect the date:**

| Stage | What is sent | When |
|---|---|---|
| 1 | logs, daily totals, sleep stages, workouts, weight | Release 1 |
| 2 | heart rate, HRV and other readings | R1.1, same consent |
| 3 | routes, cycle, medicine, progress photos | with their features, each asked separately |

Stage 1 fits the records table, so Release 1 needs no R2. The consent screen names stage 2 from day one, and its tables and endpoint are in the schema.

A plain warning: the more we hold, the worse a leak would be, and several US states have health privacy laws with their own consent rules. The lawyer who reads the policy needs to see this section.

## 8. Boundaries a linter enforces

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  app["app: screens"] --> ui["ui: components"]
  ui --> state["state: store, hooks"]
  state --> data["data and native"]
  data --> domain["domain: pure rules"]
  domain --> contracts["contracts: Zod"]
  server["server"] --> contracts
```

An import may go down along the arrows, never up. Screens and components stop at `state`. The error message starts with the rule's name, so it leads back here. The rules are in `scripts/lint` and need no package.

| Rule | Says | Broken today |
|---|---|---|
| B1 | `contracts` imports `zod` and itself only | new |
| B2 | `domain` is pure: no React, network, clock or random numbers | 3 |
| B3 | `data` never imports `state`, `ui` or `app` | 2 |
| B4 | `native` imports `domain` types only | 0 |
| B5 | `state` never imports a component or a screen | 0 |
| B6 | components never import `data`, `native` or a screen | 11 |
| B7 | screens never import `data` or `native`; they use hooks | 15 |
| B8 | server and app share `src/contracts` and nothing else | 0 |
| B9 | one way in: only `ui/kit` uses Tamagui and icons, only `data` stores or fetches, only `native` schedules or locates | 1 |

I ran them on `workout-pages`: 32 breaks. Fix those, then turn the rules on as errors. After that, no `eslint-disable` for a `B` rule.

**Which file wins:**

| Question | Answered by | Made from it |
|---|---|---|
| Shape of a record or request | Zod in `src/contracts` | types, `openapi.yaml` |
| Tables on the phone | `MIGRATIONS` in `src/data/db/migrations.ts` | Drizzle must match; a test compares |
| Tables on the server | SQL files in `server/migrations` | same |
| What the coach can do | `src/contracts/coach/tools.ts` | the model's tool list |

SCHEMA.md is generated from these. If a document and the code disagree, the code wins.

### Where every file goes

`+` is new.

```
telic/
├─ app.config.ts            entitlements, plugins, permission texts
├─ eas.json                 build profiles and public variables
├─ eslint.config.js         lint, including the boundaries
├─ assets/
│  ├─ exercises/          + our own drawings, committed
│  └─ repdb/              + RepDB's pictures, never committed
├─ .maestro/                simulator walks, one file per flow
├─ .github/workflows/       checks, walk, server deploy
├─ scripts/                 set-up and CI helpers
├─ docs/                    SCHEMA.md and openapi.yaml are generated
├─ src/
│  ├─ contracts/          + Zod only, shared with the server
│  │  ├─ common.ts          ids, days, units
│  │  ├─ entities/          one file per area
│  │  ├─ records.ts         every record: shape, consent, who reads it
│  │  ├─ settings.ts        every setting: key, default, limits
│  │  ├─ api/               one entry per endpoint
│  │  └─ coach/tools.ts     what the coach may call
│  ├─ domain/               rules: pure functions, tests beside them
│  │  ├─ lifting/           sessions, progression, rest, warm-ups
│  │  ├─ score.ts plan.ts nutrition.ts sleep.ts ...
│  │  ├─ load.ts          + minutes x effort, every sport
│  │  └─ safety.ts        + red flags, calorie floors, loss limits
│  ├─ data/                 everything that stores or fetches
│  │  ├─ db/                schema, migrations, client, one repo per area
│  │  ├─ api/             + http.ts, sync.ts, coachStream.ts
│  │  ├─ health/          + Apple Health, Google Health, merge, demo
│  │  ├─ foods/           + search, barcode, photo, recents
│  │  ├─ consent.ts       + what was agreed, checked before any upload
│  │  ├─ purchases.ts     + RevenueCat
│  │  ├─ secrets.ts       + keychain
│  │  ├─ exercises/         library, search, matching
│  │  └─ import/            files from other apps
│  ├─ native/               x.ios.ts is real, x.ts is its empty twin
│  │  ├─ restAlerts liveActivity healthWorkout WorkoutActivity
│  │  ├─ notices          + the 3 a day
│  │  ├─ background       + overnight refresh
│  │  └─ recorder         + R1.2, runs and rides
│  ├─ state/                store and hooks: all a screen talks to
│  ├─ ui/
│  │  ├─ tokens.ts          the only raw colours and sizes
│  │  ├─ kit/               the only Tamagui and Lucide
│  │  └─ <area>/            lift, food, coach, settings
│  ├─ app/                  one file per route, no logic
│  └─ generated/            made at install, never committed
└─ server/
   ├─ package.json        + its own tests and types
   ├─ wrangler.toml         bindings, limits, public variables
   ├─ migrations/         + 0001_baseline.sql, 0002_...
   └─ src/
      ├─ index.ts           finds the route, turns errors into JSON
      ├─ router.ts        + built from contracts/api
      ├─ routes/          + parse, call a service, answer
      ├─ services/        + sync, coach loop, food, entitlement, deletion
      ├─ prompts/         + the coach's fixed text, versioned
      ├─ db/              + Drizzle schema and queries
      └─ apple.ts           Sign in with Apple checks
```

- A number, limit or decision goes in `domain`.
- A new native call gets both files, `x.ios.ts` and `x.ts`, in one commit.
- Screens hold layout and hooks. No fetch, no SQL, no sums.

## 9. Native parts and background work

Each new package needs a new phone build.

| Package | For | Release |
|---|---|---|
| `react-native-purchases` 11, not 12: 12 has no CocoaPods | subscription | 1 |
| `expo-image-picker`, `expo-image-manipulator` | food photo | 1 |
| `expo-background-task` | overnight refresh | 1 |
| `expo-updates` | fixes without review | 1 |
| `expo-observe` | errors, after a yes | 1 |
| `expo-age-range` | age group, where the law asks | 1 |
| `zod`, `zustand` | contracts, store. JavaScript only | 1 |
| `expo-location` | one fix, while in use, to know which saved place this is | 1 |
| `expo-task-manager` | needed by background work | 1 |
| `expo-build-properties` | the oldest iOS we support | 1 |
| our own `telic-recorder` | points, steps and height with the screen locked | 1.2 |
| `@maplibre/maplibre-react-native` | run maps | 1.2 |
| our own Metal view | avatar and the 3D bottle | 1.2 |

Later packages wait. Adding them now puts permission questions in front of App Review for things the app does not do.

**In the background, iOS decides when,** so everything also happens on opening:

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  T1["iOS lets us run,<br/>often at night"] --> R["Refresh"]
  T2["New sleep<br/>or HRV"] --> R
  T3["You open<br/>the app"] --> R
  R --> A["Read Apple Health"]
  A --> B["Score, next notices"]
  B --> C["Back up, if agreed"]
```

- Rest alerts are set for the exact time in advance, so they do not depend on this.
- Health data cannot be read while the phone is locked, so the first notification of the day never quotes a score.
- iOS allows a background run at most every 15 minutes and usually gives far fewer. Swiping the app away stops them until it is opened.

## 10. Where this breaks

### Size

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  U1["1,000 daily users"] --> A["Nothing to do"]
  A --> U2["2,000 for a year"]
  U2 --> B["D1 near 10 GB:<br/>split by person"]
  B --> U3["8,000 daily users"]
  U3 --> C["Past the writes in the plan:<br/>small extra charges"]
```

These are sums from record sizes, not measurements under load.

| What | Limit | Reached at about | Then |
|---|---|---|---|
| D1 storage | 10 GB, cannot be raised | 2,000 daily users for a year, at 5 MB each | pack old bodies, then split by person |
| D1 writes in the plan | 50 million rows a month | 8,000 daily users at 200 rows a day | pay per extra million |
| D1 speed | one query at a time | hundreds of requests a second, far off | batch, read copies |
| Worker requests in the plan | 10 million a month | 8,000 daily users at 40 a day | pay per extra million |
| Claude spend | our own daily cap | set in config | raise it on purpose |
| Phone memory | the whole log loads at start | several years, or a huge import | load a year, query the rest |
| iPhone builds | 15 a month free | launch week | paid plan |

Set alerts at 5 GB and at 80% of the Claude cap.

### Failure

| If | The person sees | We do |
|---|---|---|
| Our server is down | logging, Today and plans work; the coach says it is not there | retry quietly, longer each time, up to an hour |
| The decision model is slow or down | nothing, or a card that asks | the safe choice of each decision |
| Claude is slow or down | "The coach is busy. Try again", their text is kept | one retry, then stop. Safety replies come from the phone |
| The app dies mid-set | at most the last 0.4 s is lost | save at once on leaving the screen |
| A save fails, such as on a full phone | the app says so under the screen and tries again every few seconds | keep what is on screen until it is written |
| A phone migration fails | old data stays; the app says so and does not write | one transaction per step; upgrade tests from every shipped version |
| Health access is off | partial score, and why | iOS never says a read was refused; we infer it |
| RevenueCat's message is lost | the plan looks out of date | the server asks again when the plan's end date passes |
| D1 hits a limit | backup pauses, nothing lost | the records stay marked and go later |

The worst realistic case is a bad migration on phones. It is why a shipped migration is never edited.

### Security

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  X["Anyone: the<br/>repo is public"] -->|"token, contract,<br/>limits"| W["Worker"]
  O["Another user"] -->|"owner comes<br/>from the token"| W
  W --> D["Your rows"]
  D ~~~ M
  M["Model output"] -->|"checked form,<br/>your tap"| P["Your plan"]
```

| Line | What could go wrong | What holds it |
|---|---|---|
| Phone to Worker | stolen token, flooding | token as a hash, revocable, size and rate limits |
| Person to person | reading someone else's rows | `person_id` comes from the token, never the request; a test tries to cross |
| Text to a model | a food name that says "ignore your rules" | models can only fill in forms or pick our options; limits are code; you approve |
| Model to you | wrong or unsafe advice | floors and red flags are code, not prompt |
| Webhooks in | someone pretends to be RevenueCat | a shared secret, and we ask RevenueCat before trusting it |
| The repo | a leaked key | no secrets, no real people, secret scanning |
| Your accounts | one stolen laptop | two-step sign-in, one token per job |

### Data that gets special care

Places, routes, cycle and medicine, and progress photos are asked for separately. A friend's phone only ever gets a route the server has already cut at both ends. Medicine records are never shown to the coach, Crew, logs or notifications. The Google sign-in stays in the keychain. Logs on the server hold route, status, time and a request id, never a body. Every record in `records.ts` names its consent and who may read it; a test fails if one does not.

## 11. From today to there

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  S1["Step 1: Contracts move in"] --> S2["Step 2: Consent gate,<br/>keychain token"]
  S2 --> S3["Step 3: Server: migrations,<br/>owner, versions"]
  S3 --> S4["Step 4: Phone: migration 2,<br/>sets as records"]
  S4 --> S5["Step 5: Store with selectors,<br/>lint rules on"]
  S5 --> S6["Step 6: Features"]
```

| Step | Proof it is done |
|---|---|
| 1 | contract check passes; a saved version 1 log still loads |
| 2 | a test shows no request before a yes |
| 3 | the installed app still syncs; stale and invalid are answered |
| 4 | upgrade test from version 1 keeps every set |
| 5 | lint clean, 32 breaks gone |
| 6 | the checks in the PRD |

The installed app keeps working throughout: endpoints stay, new fields are optional.

**Training together (R1.2).** Each person keeps their own session and sets. A live session, one Durable Object that both phones hold a socket to, links them and shares the turn and one clock. If one phone loses signal, the other carries on.

Not used: Tailwind, Docker, Prisma, Postgres, Next.js.

## Sources

Read December 29, 2026: [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/), [background tasks](https://docs.expo.dev/versions/v58.0.0/sdk/background-task/), [Observe](https://docs.expo.dev/versions/v58.0.0/sdk/observe/), [Expo plans](https://expo.dev/pricing) (page copy from October), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [D1 plan](https://developers.cloudflare.com/d1/platform/pricing/), [R2 encryption with our own key](https://developers.cloudflare.com/r2/examples/ssec/), [HealthKit background delivery](https://developer.apple.com/documentation/healthkit/hkhealthstore/enablebackgrounddelivery(for:frequency:withcompletion:)), [five-second heart rate](https://blakecrosley.com/blog/five-second-heart-rate-healthkit), [App Review guidelines](https://developer.apple.com/app-store/review/guidelines/), [cf and Wrangler](https://developers.cloudflare.com/cf/wrangler/), [Workers AI data use](https://developers.cloudflare.com/workers-ai/platform/data-usage/), [Clef 2](https://developers.cloudflare.com/workers-ai/models/clef-2/), [Jev prices and terms](https://typesafe.ai/pricing), [Anthropic data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention).
