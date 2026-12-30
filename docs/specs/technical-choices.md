# Technical choices, compared

Each choice with its other options. The pick is first and is what is being built. Only T2 is hard to change later, and the owner chose it on December 29 (see [DECISIONS.md](../DECISIONS.md)), along with T1, T3 and T10. The reasons in full are in [ARCHITECTURE.md](../ARCHITECTURE.md), section 6.

## T10. Which iPhones do we support?
**Blocks:** task S0-10, tonight. The night uses the pick.

1. **iOS 18 and later (Recommended)** · iPhone XS and XR from 2018 and newer
2. **iOS 16.4 and later** · the oldest our packages allow
3. **Only the newest iOS** · least to test, drops many people

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  A["iOS 18 and up:<br/>iPhone XS, XR, 2018"] --> A2["Fewer versions<br/>to test"]
  B["iOS 16.4 and up:<br/>iPhone 8, X, 2017"] --> B2["Two more versions<br/>to test, no<br/>effort score"]
```

**Why.** Each older version is one more to test, and there is one tester. iOS 18 is the first with Apple's workout effort score. I have no numbers on who is still on older versions.
**If the pick is wrong:** low. Going lower later is easy. Going higher later drops people.

## T9. Which tool deploys the server?
**Blocks:** task S0-07, tonight. The night uses the pick.

1. **Wrangler, move after launch (Recommended)** · what deploys today
2. **Move to cf now** · Cloudflare's new recommended tool

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  W["Wrangler"] --> W2["Deploys today.<br/>Nothing changes"]
  C["cf, new on<br/>December 8"] --> C2["Config rewritten<br/>during the build"]
  W2 --> L["After launch:<br/>cf migrate"]
```

**Why.** `cf` became version 1.0 on December 8 and Cloudflare recommends it for all projects, but says existing Wrangler projects may stay. Moving changes the config and the deploy in the middle of the build.
**If the pick is wrong:** low. One command moves it.

## T2. Who owns a saved record?
**Blocks:** task S2-02: the first server migration, purchases, deletion. The one that matters most.

1. **A person (Recommended)** · a new phone gets a nameless account; signing in names it or joins it
2. **A phone** · as today, joined on every read
3. **Only signed-in people** · nobody else has rows

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  P1["Old phone"] --> X["A person: one<br/>set of rows"]
  P2["New phone"] --> X
  X ~~~ R
  R["The other way:<br/>rows for each phone"] --> M["Merged on<br/>every read"]
```

**Why.** Deletion, purchases and version numbers each need one owner. There is one user today, so the move is one migration. Free tries need an owner before anyone signs in, which rules out the third.
**If the pick is wrong:** medium. Joining a nameless account to an old one needs careful tests.

## T1. How is a record stored?
**Blocks:** task S2-02 and S2-03: both first migrations.

1. **One table, record as JSON (Recommended)** · a few search columns, checked by Zod
2. **A column for every field** · sets and foods in child tables
3. **JSON plus small tables** · extra tables where SQL is needed

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  N["Design adds a field"] --> A["1, 3: optional<br/>key in Zod"]
  N --> B["2: a migration<br/>on every phone"]
  A ~~~ Q
  Q["Best bench<br/>this year?"] --> A2["1: work it out<br/>in TypeScript"]
  Q --> B2["2, 3: one<br/>SQL query"]
```

**Why.** A made-up 5-year log (1,000 workouts, 12,775 foods) loaded in 59 ms on a server. A phone is slower. The designs still change nightly, which is when columns hurt.
**If the pick is wrong:** low. Going from the first to the third is adding a table.

## T8. How is app state held?
**Blocks:** task S2-04, before any lane starts.

1. **Zustand store, read by selectors (Recommended)** · the tested reducer stays
2. **Keep the React context** · as today
3. **Read SQLite directly** · live queries on each screen

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  T["You tick a set"] --> A["1: only that set<br/>draws again"]
  T --> B["2: every screen<br/>draws again"]
  B ~~~ C
  T --> C["3: like 1, but<br/>each read waits"]
```

**Why.** 28 files read the whole log through one hook today, so ticking a set redraws them all.
**If the pick is wrong:** low. The hook keeps its name, and screens move one at a time.

## T6. Where does food search run?
**Blocks:** tasks S3-01 and S3-02.

1. **Plain foods inside the app (Recommended)** · the server adds packaged and restaurant foods
2. **Server only** · the phone knows only what you logged
3. **Ask Open Food Facts directly** · as today

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  T["You type: egg,<br/>no signal"] --> C["1: found<br/>at once"]
  T --> A["2: if logged<br/>before"]
  T --> B["3: nothing"]
  A ~~~ X
  X["Their site<br/>is down"] --> A2["1, 2: nothing<br/>changes"]
  X --> B2["3: search<br/>is broken"]
```

**Why.** "Egg" must be found with no signal. Open Food Facts allows 10 searches a minute and asks apps not to search as you type. The search passes its 72 test cases.
**If the pick is wrong:** low. Each log entry keeps its own numbers.

## T3. Where does the coach run?
**Blocks:** task S6-03.

1. **A normal server request (Recommended)** · the phone looks facts up and answers
2. **One small server per person** · an open line to the phone
3. **In the background** · answers from the server's copy, then notifies

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  M["You send, then<br/>close the app"] --> A["1: stops.<br/>Send again"]
  M --> B["2: waits for<br/>the phone"]
  M --> C["3: finishes,<br/>notifies you"]
  B ~~~ F
  F["Needs today's food"] --> A2["1, 2: phone answers,<br/>same as on screen"]
  F --> C2["3: server copy,<br/>can be behind"]
```

**Why.** The phone's own functions already work these numbers out, so the coach cannot disagree with the screen. It also works for someone who said no to backup. In every case nothing is saved before your tap.
**If the pick is wrong:** medium. The tools stay, only where the loop runs changes.

## T4. Where does the coach remember?
**Blocks:** task S6-06, first on the cut list.

1. **On the phone, backed up (Recommended)** · sent along when it matters
2. **Only on the server** · needs a signal to forget
3. **Nowhere** · each chat starts fresh

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  F["You tap:<br/>forget this"] --> A["1: gone now, from<br/>backup at next sync"]
  F --> B["2: needs signal"]
  A ~~~ N
  N["You said no<br/>to backup"] --> A2["1: memory<br/>still works"]
  N --> B2["2: no memory"]
```

**Why.** One rule for all data and one way to delete it.
**If the pick is wrong:** low.

## T5. Where do heart readings go?
**Blocks:** nothing in Release 1. The consent screen names them from day one.

1. **Packed files, one a day (Recommended)** · in R2, Cloudflare's file storage
2. **A database row per reading** · full at about 16 people a year
3. **Packed rows in the database** · shares 10 GB with the logs

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 32, "padding": 8}}}%%
flowchart TB
  D["A day on a new Watch:<br/>17,280 readings"] --> A["1: a 17 KB file,<br/>no ceiling"]
  D --> B["2: 17,280 rows.<br/>Full at 16 people"]
  A ~~~ C
  D --> C["3: a 17 KB row,<br/>shares 10 GB"]
```

**Why.** A generated day packs to 4 KB for an older Watch and 17 KB at most for the newest.
**If the pick is wrong:** low. Files can be loaded elsewhere later.

## Smaller, going ahead
- Backup needs Sign in with Apple. The coach, photos and food search do not.
- Crash reports are off until a yes, asked once at the end of the first run.
- The keyboard's own dictation in Release 1. The coach's microphone button waits, and is hidden.
- The plan sheet is counted as totals per day, with no person and no phone. No analytics company.
- The repository stays public until launch, because GitHub's Macs are free only then.
- The agent that writes the code never writes its acceptance test.
