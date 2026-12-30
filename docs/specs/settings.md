# Settings

**Settled on December 29. If this file differs from [PRD.md](../PRD.md) or [joined.md](joined.md), they win.**

- Release 1 has the first level of every page, and what sits behind More where it is cheap and really works (X34). A row that does nothing yet is left out. SCHEMA section 10 marks the release of each key.
- Activity multipliers are 1.3, 1.45 and 1.6 (X36).
- Demo data is for development builds only (X22).

Tested in a desktop browser only, never on a phone.

## Purpose

One place to control Telic that gives a lot of control without a wall of switches. 130 real settings (171 rows counting links, facts and actions) across 13 pages, and no page shows more than about 14 rows at once.

How it stays calm:
1. **A hub** (`Settings.dc.html`) with search, "What you changed", and 14 entries in four groups. Each entry shows its current state under its name.
2. **Common first, the rest one tap in.** Every section shows its everyday rows. The rest sit behind one "More" row whose second line names what is inside.
3. **Search across everything**, including settings behind More, per-sport settings and things that live on other lanes' pages. A result opens the right page, scrolled to the row, which is tinted for 1.6 s.
4. **A quiet dot** marks any setting that differs from its default, on the row, on its More row and on the hub entry. "What you changed" lists them as "3:30, was 3:00" with Put back on each, and "Put everything back" at the end. A page with changes ends with "3 changed here".
5. **Reachable from the feature.** Every page opens at a section with `#section`, so a workout's rest screen can open `Settings-Lifting#rest`. The list of links is in the hub, `Settings`. Back returns to the screen you came from.
6. **Only what applies.** A person sees per-sport settings only for sports they do, the pregnancy switch only if Female, "In bed by" only if Bedtime is on.

Three directions were considered:
- **Picked: hub, sections with More, search and a changed list.**
- Rejected: one long page with collapsing groups. It is what the owner called overwhelming, and search has nowhere to land.
- Rejected: settings only inside each feature, no hub. Nothing to search, no single place to see or put back what you changed.

Sources for the pattern: Android settings guidelines (10 to 15 items a screen, status under the title, "Advanced" lists hidden titles, search results show a breadcrumb) https://source.android.com/docs/core/settings/settings-guidelines ; VS Code's modified marker, `@modified` filter and Reset Setting https://code.visualstudio.com/docs/getstarted/settings .

## Screens and states

Everything is drawn by one engine, `Settings.dc.html`, from one list of settings. Each page file is a small wrapper that opens the engine at a page.

| File | Page | New |
|---|---|---|
| `Settings.dc.html` (+ `-Dark`), `Settings-Search.dc.html` | Hub. Props: `page`, `theme`, `text`, `start` | new |
| `Settings-About-you` (+ `-Dark`) | Sex, born, height, weight, day-to-day activity, pregnant or breastfeeding | |
| `Settings-Display` (+ `-Dark`) | Units, theme, simple view, haptics, sounds, accessibility | new |
| `Settings-Training` (+ `-Dark`) | Your sports (one tap into each), your week, during a session | |
| `Settings-Lifting` (+ `-Dark`) | Effort, Rest timer, When rest ends, Logging, Places and plans | |
| `Settings-Today` (+ `-Dark`, `-Off`, `-NoPlaces` unchanged) | Learning, weekly check-in, places, forget | |
| `Settings-Food` (+ `-Dark`) | Goal, logging, water, weight, medicine | |
| `Settings-Recovery` (+ `-Dark`) | Sleep, score, how the score works | |
| `Settings-Notifications` (+ `-Dark`) | Cap, what can send, quiet hours, how they show | |
| `Settings-Privacy` (+ `-Dark`) | Permissions, sent to Telic, other people, on this iPhone, helping Telic, your data | new |
| `Settings-Account` (+ `-Dark`) | Sign in, data sources, backup | |
| `Settings-Plan` | Your plan | new |
| `Settings-About` (+ `-Dark`) | Version, credits, privacy in short | |
| `Settings-Coach` (+ `-Dark`) | Coach lane. The hub links to it and search indexes it | not mine |
| `Gym-Page` | Gyms lane. Hub entry "Places you train" | not mine |

Views inside a page (same file, Back steps out): `More` of a section, a sport, a pick list, How the score works, Export everything, Delete some of it, Delete everything, Privacy in short, What you changed.

States, set with the `start` prop on any wrapper, all also reachable by tapping:

| State | Where | What shows |
|---|---|---|
| Loading | none for settings: they are read from the phone before first paint | Actions show progress in the row: "Making the file", "Backing up", "Checking" |
| Empty | What you changed | "Nothing changed. Everything is as it came." |
| Empty | Search | "No setting matches "zzz"." |
| Offline (`offline`) | Account | Banner "No signal. Changes are saved here and sent later." Sign in, Fitbit connect, Back up now, Restore purchases and Delete everything (signed in) are dimmed with "Needs signal". Every switch still works |
| Error (`error`) | Export | "Could not make the file. Try again" |
| Denied (`denied`) | Notifications | Banner "Notifications are off for Telic." with Open iOS Settings. Hub entry says "Off in iOS Settings" |
| Denied (`denied`, `noplaces`) | Today | Banner "Location is off for Telic, so places are not used." "Use where I am" dimmed, Places hidden |
| Not asked | Privacy > Permissions | Row asks in place: "Let Telic use the camera?" Cancel / Allow, then iOS asks |
| Learning off (`off`) | Today | Dependent rows dimmed, nothing deleted |
| Signed out (default) / signed in (`signedin`) | Account, Privacy | Backup rows say "Sign in first" |
| Free (default) / Pro (`pro`) | Your plan | Pro adds "Billed by Apple" and "Manage in your Apple account" and hides See Pro |
| Large text (`text="large"`) | all | Type grows about 30%, rows wrap the value under the title, a segmented control with more than two choices becomes a pick list |
| Dark (`theme="dark"`, or Theme set to Dark) | all | Almanac dark tokens |

## Interactions

- **Switch**: tap toggles, saved at once. No Save button anywhere.
- **Segmented**: tap picks. Used for 2 to 4 short choices.
- **Stepper**: minus and plus, dimmed at the ends. Steps and limits are in the table.
- **Pick**: opens a list, tap picks and returns.
- **More**: opens the rest of that section. Its dot shows when something inside is changed.
- **Destructive actions** ask in the row itself: "Forget 8 weeks of opens? Cancel / Forget". No sheet, no hold. The row then shows a check and what happened.
- **Search**: filters as you type on title, extra search words, page, section and option names. All words must match. Title matches first. At most 14 results. Each shows title, "Page › Section" and the current value. Clear with the x.
- **Put back**: sets one key to its default. "Put everything back" asks first. Facts about you (sex, birth year) and permissions are never in the list.
- **Units**: US / Metric sets weight, distance, height, water and temperature together. If they are mixed, neither is selected. Energy, week start and clock are separate.
- **Theme**: iPhone / Light / Dark takes effect at once on every screen.
- **Places** (Today): tap a place to rename, with Save and Delete in the row.
- **Permissions**: "Not asked" asks in place first. Allowed or Off opens iOS Settings, since only iOS can change it. In the prototype the value flips to stand in for that.
- **Export**: pick CSV or JSON, "Make the file", then the row becomes the file with Share. Works offline and without an account.
- **Delete everything**: a screen that says what goes, that Apple Health copies stay, and (on Pro) that Apple still bills until cancelled. Then the in-row question. After: "Everything is deleted. Telic is as new." with Start again.
- **Sign in / out**: Sign out asks, and says everything stays on the phone.
- **Restore purchases**: "Checking", then "No plan found for this Apple account" or "Found it. Pro is on."
- **Back**: from a view inside a page, steps out. From a page, goes to the screen it was opened from, else the hub. From the hub, to You.
- Motion: the segmented pill slides 200 ms, the arrival tint fades 600 ms. Both are off under Reduce Motion or `a11y.motion = Reduced`.

## Data it reads and writes

Store: one `settings` record per scope, holding **only the keys the person changed**. A missing key means the default in the table. That is what makes "What you changed" and "Put back" exact, and lets a default improve later for everyone who never touched it.

| Scope | Where it lives | Syncs |
|---|---|---|
| `account` | `settings` record, `{ key: value }`, synced with the account (last edit wins per key: store `updatedAt` per key, not per record) | yes |
| `device` | on this phone only (theme, haptics, sounds, Face ID, screen awake, Today's learning and places) | no |
| `sport` | account record, keys `sport.<id>.<name>`, `<id>` from [sports.md](sports.md), part B. Removed with the sport; kept 30 days in case it comes back | yes |
| `gym` | not here. Every per-place field is in the gyms lane SPEC. Settings only links to it | |
| `derived` | not stored (`units.system`) | |

Rules:
- Values are stored canonical: seconds, minutes from midnight (bedtime and quiet hours may pass 1440 for after midnight), ml, kg, cm, km. Units are display only.
- Enum values are stored as stable ids (lower case, no spaces: `"last_time"`), not the label. The table shows labels.
- Unknown keys from a newer app version are kept, not dropped.
- A key whose default depends on the sport's shape (`sport.<id>.autoPause`) takes the default of that shape.
- `me.*` are facts, not preferences: stored in the profile, not shown in What you changed.
- Search index is built from the same list at build time: title, `kw`, page, section, options.
- The app loads one list as data and draws every page from it.

## The full settings table

Which release each key ships in is in [SCHEMA.md](../SCHEMA.md), section 10.

| Key | Type | Options | Default | Scope | Where shown | What it changes |
|---|---|---|---|---|---|---|
| `me.sex` | enum | Male / Female | none (a fact or an action) | account | About you | Calorie floor (1,500 male, 1,200 female) and resting energy formula. |
| `me.born` | year | 1920 to 18 years ago | none (a fact or an action) | account | About you | Age for resting energy and heart rate zones. Telic is for adults: setup stops under 18. |
| `me.height` | read only |  | none (a fact or an action) | account | About you | Read from Apple Health, or typed at setup. Feeds resting energy. |
| `me.weight` | link | opens Progress | none (a fact or an action) | account | About you | Latest weigh-in. Opens Progress. |
| `me.activity` | enum | Mostly sitting / Some walking / Active job | Some walking | account | About you | Multiplier on resting energy outside training: 1.3, 1.45, 1.6. |
| `me.pregnant` | bool |  | off | account | About you (only when me.sex is Female) | On: no weight loss target, no calorie deficit, medicine tracking asks to call the prescriber. |
| `units.system` | enum, derived | US / Metric | none (a fact or an action) | derived | Units and display | Not stored. Sets the six unit keys below at once. Shows no choice when they are mixed. |
| `units.weight` | enum | lb / kg | lb | account | Units and display > More | Body weight and loads everywhere. A place can use the other unit for its own plates. |
| `units.distance` | enum | mi / km | mi | account | Units and display > More | Distance, pace and speed. Rowing stays in meters, swimming follows its own setting. |
| `units.height` | enum | ft, in / cm | ft, in | account | Units and display > More | Height and body measurements. |
| `units.water` | enum | oz / ml | oz | account | Units and display > More | Water amounts and bottle sizes. Steps change with the unit. |
| `units.energy` | enum | kcal / kJ | kcal | account | Units and display > More | Food and burn energy. |
| `units.temp` | enum | °F / °C | °F | account | Units and display > More | Weather on outdoor sessions and wrist temperature. |
| `time.weekStart` | enum | Monday / Sunday / Saturday | Monday | account | Units and display > More | First day of the week in the plan, Progress, Crew and the weekly check-in. |
| `time.clock` | enum | iPhone / 12-hour / 24-hour | iPhone | account | Units and display > More | How times are written. iPhone follows the system setting. |
| `look.theme` | enum | iPhone / Light / Dark | iPhone | device | Units and display > Look | Colour theme. iPhone follows the system. |
| `look.simple` | bool |  | off | account | Units and display > Look | Shows the simple forms of Progress and the weekly check-in. |
| `look.text` | read only |  | Follows iPhone | account | Units and display > Look | No setting. Telic follows Dynamic Type up to the largest accessibility size. |
| `feel.haptics` | enum | Off / Light / Full | Full | device | Units and display > Sound and touch | Off: none. Light: confirmations only. Full: every drawn haptic. |
| `feel.sounds` | bool |  | on | device | Units and display > Sound and touch | In-app sounds. The rest timer tone has its own switch. |
| `a11y.motion` | enum | iPhone / Reduced | iPhone | device | Units and display > Accessibility | Reduced: no slides or fills, things appear in place. iPhone follows Reduce Motion. |
| `a11y.tapHold` | bool |  | off | account | Units and display > Accessibility | Every hold to confirm becomes tap, then tap again. |
| `a11y.patterns` | bool |  | off | account | Units and display > Accessibility | Charts, recovery states and body map gain patterns and marks. |
| `a11y.leftHand` | bool |  | off | device | Units and display > Accessibility > More | Mirrors steppers and the set check to the left edge in live sessions. |
| `a11y.speak` | bool |  | off | account | Units and display > Accessibility > More | VoiceOver reads 3:00 as 3 minutes and 185 x 6 as 185 pounds, 6 reps. |
| `a11y.bigKeys` | bool |  | off | device | Units and display > Accessibility > More | Number keypad keys grow from 56 to 68 pt. |
| `train.sports` | link | opens Sport-1-Intake | none (a fact or an action) | account | Training > Your sports | Opens the sports list. The first one is the main sport. |
| `train.week` | link | opens Week-C-Deck | none (a fact or an action) | account | Training > Your week | Opens the week plan. |
| `train.time` | link | opens Settings-Today | none (a fact or an action) | account | Training > Your week | Learned from when sessions start. Opens Today settings. |
| `train.length` | enum | 30 min / 45 min / 60 min / 75 min / 90 min / No limit | 60 min | account | Training > Your week | The plan fits a session inside this. Short on time in the coach overrides it for a day. |
| `train.restIdeas` | bool |  | on | account | Training > Your week > More | Rest days can suggest a walk or mobility. Off: the day just says Rest. |
| `train.missed` | enum | Let it go / Move it | Let it go | account | Training > Your week > More | Let it go: the week carries on. Move it: the session shifts to the next free day. |
| `train.fixed` | bool |  | on | account | Training > Your week > More | Days marked fixed never move when the week is rebuilt. |
| `session.live` | bool |  | on | device | Training > During a session | Live Activity for a session: rest countdown, run pace, round clock. |
| `session.awake` | bool |  | on | device | Training > During a session | Stops auto-lock while a session screen is open. |
| `session.health` | bool |  | on | account | Training > During a session | Writes each finished session as a workout. Each sport can turn its own off. |
| `session.effort` | bool |  | on | account | Training > During a session | One 1 to 10 number after any session. Skipped or off: filled from the kind of session, marked as a guess. |
| `hr.max` | enum | From your age / From your sessions / Set my own | From your age | account | Training > During a session > More | Source for heart rate zones. |
| `hr.maxOwn` | number | 140 bpm to 220 bpm, step 1 | 190 bpm | account | Training > During a session > More (only when hr.max is Set my own) | Used when Max heart rate is Set my own. |
| `session.count` | bool |  | on | account | Training > During a session > More | Three second count before a timed session starts. |
| `session.auto` | bool |  | on | account | Training > During a session > More | A workout that lands in Apple Health fills the planned session for that day. |
| `sport.<id>.effort` | bool |  | on | sport | Training > a sport (shapes: all) | Overrides the general switch for this sport. |
| `sport.<id>.health` | bool |  | on | sport | Training > a sport (shapes: all) | Overrides the general switch for this sport. |
| `sport.<id>.autoPause` | bool |  | run: on, ride: on, foot: off | sport | Training > a sport (shapes: run ride foot) | Clock and distance pause when you stand still. |
| `sport.<id>.splits` | bool |  | run: on, ride: on, row: on, foot: off | sport | Training > a sport (shapes: run ride row foot) | A buzz and a line each mile or km (500 m rowing). |
| `sport.<id>.voice` | bool |  | off | sport | Training > a sport (shapes: run ride row foot) | Speaks time and pace at each split over your music. |
| `sport.<id>.show` | enum | Pace / Speed / Heart rate | run: Pace, ride: Speed, foot: Pace, row: Pace | sport | Training > a sport (shapes: run ride foot row) | The headline number on the live screen. |
| `sport.<id>.poolUnit` | enum | yd / m | yd | sport | Training > a sport (shapes: swim) | Unit for lengths and pace per 100. Pool length belongs to the place. |
| `sport.<id>.grade` | enum | V scale / Font | V scale | sport | Training > a sport (shapes: climb) | How boulder grades are written. |
| `sport.<id>.rope` | enum | YDS / French | YDS | sport | Training > a sport (shapes: climb) | How rope grades are written. |
| `sport.<id>.tries` | bool |  | on | sport | Training > a sport (shapes: climb) | Logs tries on each climb, not only sends. |
| `sport.<id>.holdSound` | bool |  | on | sport | Training > a sport (shapes: flow) | Tone at the end of each timed hold. |
| `sport.<id>.sidePause` | number | 0 sec to 15 sec, step 1 | 5 sec | sport | Training > a sport (shapes: flow) | Gap between left and right. |
| `sport.<id>.score` | bool |  | off | sport | Training > a sport (shapes: court field) | Adds won and lost to the log. |
| `sport.<id>.round` | number | 1:00 (60 s) to 10:00 (600 s), step 30 | 3:00 (180 s) | sport | Training > a sport (shapes: rounds) | Round length for the round clock. |
| `sport.<id>.roundRest` | number | 0:15 (15 s) to 5:00 (300 s), step 15 | 1:00 (60 s) | sport | Training > a sport (shapes: rounds) | Rest between rounds. |
| `sport.<id>.bell` | bool |  | on | sport | Training > a sport (shapes: rounds) | Bell at the start and end of a round. |
| `sport.<id>.lifts` | bool |  | off | sport | Training > a sport (shapes: mixed) | Lets a mixed session carry logged lifts. |
| `lift.effort.ask` | bool |  | on | account | Lifting > Effort | Shows the effort row after a set is checked. |
| `lift.effort.scale` | enum | RPE / RIR | RPE | account | Lifting > Effort | RPE: 10 is nothing left. RIR: reps you had left. Stored as reps left either way. |
| `lift.effort.when` | enum | Every set / Last set | Every set | account | Lifting > Effort > More (only when lift.effort.ask is true) | Which sets ask for effort. |
| `lift.effort.half` | bool |  | off | account | Lifting > Effort > More | Allows 8.5 and 9.5 on the RPE scale. |
| `lift.effort.warm` | bool |  | off | account | Lifting > Effort > More | Warm-up sets ask for effort too. |
| `lift.rest.auto` | bool |  | on | account | Lifting > Rest timer | Checking a set starts the rest countdown. |
| `lift.rest.big` | number | 0:15 (15 s) to 10:00 (600 s), step 15 | 3:00 (180 s) | account | Lifting > Rest timer | Rest after squat, deadlift, bench and other big lifts. |
| `lift.rest.two` | number | 0:15 (15 s) to 10:00 (600 s), step 15 | 2:00 (120 s) | account | Lifting > Rest timer | Rest after rows, presses and similar. |
| `lift.rest.iso` | number | 0:15 (15 s) to 10:00 (600 s), step 15 | 1:30 (90 s) | account | Lifting > Rest timer | Rest after single-joint lifts. |
| `lift.rest.warm` | number | 0:15 (15 s) to 10:00 (600 s), step 15 | 1:00 (60 s) | account | Lifting > Rest timer > More | Rest after a warm-up set. |
| `lift.rest.superset` | number | 0:00 (0 s) to 2:00 (120 s), step 15 | 0:00 (0 s) | account | Lifting > Rest timer > More | Gap inside a superset. 0:00 goes straight on. |
| `lift.rest.bump` | enum | +15 s / +30 s / +1 min | +15 s | account | Lifting > Rest timer > More | What the plus on the rest screen adds. |
| `lift.rest.sound` | bool |  | on | device | Lifting > When rest ends | Plays a tone when a rest ends. |
| `lift.rest.buzz` | bool |  | on | device | Lifting > When rest ends | Haptic when a rest ends. |
| `lift.rest.focus` | bool |  | on | device | Lifting > When rest ends | Sends the rest-over notice as Time Sensitive. |
| `lift.log.start` | enum | Last time / Empty | Last time | account | Lifting > Logging | Last time: your own numbers from the last session of that lift. Never a prescribed weight. |
| `lift.plates.show` | bool |  | on | account | Lifting > Logging | Plate picture for barbell lifts. Which plates comes from the place you are at. |
| `lift.log.max` | bool |  | on | account | Lifting > Logging > More | Shows an estimated one-rep max on history and Progress. |
| `lift.log.formula` | enum | Epley / Brzycki | Epley | account | Lifting > Logging > More (only when lift.log.max is true) | Formula for the estimate. |
| `lift.log.records` | bool |  | on | account | Lifting > Logging > More | A quiet mark on a set that beats your best. |
| `lift.log.dumbbell` | enum | Each / Both | Each | account | Lifting > Logging > More | 185 lb each hand, or the pair together. |
| `lift.log.body` | bool |  | on | account | Lifting > Logging > More | Counts your body weight in volume for bodyweight lifts. |
| `lift.log.warmVolume` | bool |  | off | account | Lifting > Logging > More | Warm-up sets count toward sets per muscle. |
| `lift.gyms` | link | opens Gym-Page | none (a fact or an action) | gym | Lifting > Places and plans | Opens the places page. Bars, plates and machines are kept per place. |
| `lift.routines` | link | opens the plan, `Week-C-Deck` | none (a fact or an action) | account | Lifting > Places and plans | Opens the training plan. |
| `lift.import` | link | opens Import | none (a fact or an action) | account | Lifting > Places and plans | Opens import. |
| `today.learn` | bool |  | on | device | Today | Today orders itself from what you open and when. Off: fixed order. |
| `today.place` | bool |  | on | device | Today | Lets Today use the place you are at. Needs Location. |
| `today.checkin` | enum | Monday / Tuesday / Wednesday / Thursday / Friday / Saturday / Sunday | Monday | account | Today | Day the weekly check-in appears. |
| `today.first` | enum | Let Today decide / Recovery / Training / Food | Let Today decide | account | Today > More | Pins one card to the top whatever Today has learned. |
| `today.card.recovery` | bool |  | on | account | Today > More | Recovery card on Today. |
| `today.card.food` | bool |  | on | account | Today > More | Food card on Today. |
| `today.card.water` | bool |  | on | account | Today > More | Water on Today. |
| `today.card.crew` | bool |  | on | account | Today > More | Crew line on Today. |
| `today.places` | list |  | none (a fact or an action) | device | Today > Places | Places Today knows. Rename or delete one. Kept on this iPhone only. |
| `today.forget` | action |  | none (a fact or an action) | device | Today | Deletes the open history. Places stay. |
| `food.goal` | link | opens Goal-1-Direction | none (a fact or an action) | account | Food > Goal | Opens goal setup. Targets change only there. |
| `food.targets` | read only |  | 2,800 kcal, 140 g protein | account | Food > Goal | Read only. Set by the goal, inside the calorie floor and weekly cap. |
| `food.numbers` | enum | Calories and protein / Calories and all macros / Protein only | Calories and protein | account | Food > Logging | Which numbers the food day shows. Protein only hides calories everywhere. |
| `food.count` | enum | Eaten / Left | Left | account | Food > Logging | Whether the day counts up or shows what is left. |
| `food.group` | enum | Meal / Time | Time | account | Food > Logging > More | Groups the day by meal, or one list by time. |
| `food.dayEnds` | enum | Midnight / 2 am / 4 am | Midnight | account | Food > Logging > More | Food logged before this counts for the day before. |
| `food.amounts` | enum | Servings / Grams / Hands | Servings | account | Food > Logging > More | The amount a food opens with. |
| `food.health.write` | bool |  | on | account | Food > Logging > More | Writes energy and macros for each food. |
| `food.health.read` | bool |  | on | account | Food > Logging > More | Food other apps wrote to Apple Health shows in the day, read only. |
| `water.goal` | number | 32 oz (stored as 946 ml) to 200 oz (stored as 5915 ml), step 8 | 96 oz (stored as 2839 ml) | account | Food > Water | Daily water goal. Stored in ml. |
| `water.bottle` | link | opens Bottle-Catalog | none (a fact or an action) | account | Food > Water | Opens the bottle catalog. |
| `water.other` | bool |  | off | account | Food > Water > More | Other drinks count toward water. |
| `water.health` | bool |  | on | account | Food > Water > More | Writes each drink. |
| `weight.show` | enum | Trend / Each day | Trend | account | Food > Weight | Trend smooths daily swings. Each day shows the raw weigh-in. |
| `weight.hide` | bool |  | off | account | Food > Weight | Weight shows as up, level or down. The number stays in Apple Health. |
| `glp.link` | link | opens Glp-Setup | none (a fact or an action) | account | Food > Medicine | Opens the medicine log. Its own settings live there. |
| `sleep.target` | number | 6h 00m (360 min) to 10h 00m (600 min), step 15 | 8h 00m (480 min) | account | Recovery > Sleep | Sleep is scored against this number. |
| `sleep.bed.on` | bool |  | off | account | Recovery > Sleep | Sets an in-bed-by time for wind-down and Crew. |
| `sleep.bed.at` | number | 20:00 to 02:00, step 15 | 23:00 | account | Recovery > Sleep (only when sleep.bed.on is true) | The bedtime. |
| `recovery.feel` | bool |  | on | account | Recovery > Score | One tap in the morning. It can lower the call, never raise it. |
| `recovery.show` | enum | Word and number / Word only | Word and number | account | Recovery > Score | Word only hides the 0 to 100 number. |
| `recovery.how` | screen |  | none (a fact or an action) | account | Recovery > Score | Opens the explanation. |
| `recovery.source` | enum | Best available / Apple Watch / Fitbit | Best available | account | Recovery > Score > More | Which device wins when two report the same night. |
| `recovery.baseline` | enum | 30 days / 60 days | 30 days | account | Recovery > Score > More | Length of your own baseline. |
| `recovery.naps` | bool |  | on | account | Recovery > Score > More | Naps count toward sleep debt. |
| `recovery.sick` | bool |  | on | account | Recovery > Score > More | A quiet line when resting heart rate and temperature rise together. |
| `notif.cap` | enum | Off / 1 / 2 / 3 | 2 | account | Notifications | Hard cap on what Telic sends by itself in a day. 3 is the most there is. |
| `notif.coach` | link | opens Settings-Coach | none (a fact or an action) | account | Notifications > What can send them | The coach picks its own, inside this cap. Opens Coach settings. |
| `notif.winddown` | bool |  | on | account | Notifications > What can send them | 30 minutes before bedtime, if one is set. |
| `notif.crew` | bool |  | on | account | Notifications > What can send them | Nods and invites, bundled into one a day. |
| `notif.weigh` | bool |  | off | account | Notifications > What can send them > More | Morning reminder on days with no weigh-in. |
| `notif.water` | bool |  | off | account | Notifications > What can send them > More | One afternoon reminder when under half the goal. |
| `notif.food` | bool |  | off | account | Notifications > What can send them > More | One evening reminder when nothing is logged. |
| `notif.places` | bool |  | on | account | Notifications > What can send them > More | Reports about a place you use. |
| `notif.backup` | bool |  | on | account | Notifications > What can send them > More | When a week passes with no backup. |
| `notif.quiet.on` | bool |  | on | account | Notifications > Quiet hours | Nothing is sent inside quiet hours. Held items go out after, if still useful. |
| `notif.quiet.from` | number | 18:00 to 02:00, step 30 | 22:00 | account | Notifications > Quiet hours (only when notif.quiet.on is true) | Start of quiet hours. |
| `notif.quiet.to` | number | 04:00 to 11:00, step 30 | 07:00 | account | Notifications > Quiet hours (only when notif.quiet.on is true) | End of quiet hours. |
| `notif.numbers` | bool |  | on | account | Notifications > How they show | Off: notifications say what, never how much. |
| `notif.sound` | bool |  | on | device | Notifications > How they show | Notification sound. |
| `notif.badge` | bool |  | off | device | Notifications > How they show > More | App icon badge for an unread coach message. |
| `notif.summary` | bool |  | off | account | Notifications > How they show > More | Holds everything for one morning summary. |
| `perm.health` | iOS permission |  | none (a fact or an action) | device | Privacy and data > Permissions | iOS permission. Telic cannot see which read types are allowed, only that data arrives. |
| `perm.notif` | iOS permission |  | none (a fact or an action) | device | Privacy and data > Permissions | iOS permission. |
| `perm.location` | iOS permission |  | none (a fact or an action) | device | Privacy and data > Permissions | iOS permission, While Using. |
| `perm.camera` | iOS permission |  | none (a fact or an action) | device | Privacy and data > Permissions | iOS permission. |
| `perm.motion` | iOS permission |  | none (a fact or an action) | device | Privacy and data > Permissions | iOS permission, Motion and Fitness. |
| `send.training` | bool |  | on | account | Privacy and data > Sent to Telic | Sessions, sets and plans may be stored on the Telic server. Off: they stay on this iPhone and are removed from the server at the next sync. |
| `send.food` | bool |  | on | account | Privacy and data > Sent to Telic | Same rule, for food and water logs. |
| `send.recovery` | bool |  | on | account | Privacy and data > Sent to Telic | Same rule, for daily sleep, HRV and resting heart rate. |
| `send.body` | bool |  | on | account | Privacy and data > Sent to Telic | Same rule, for weigh-ins and measurements. |
| `send.location` | bool |  | off | account | Privacy and data > Sent to Telic > More | Asked for by itself the first time a route or place would be sent. Off until then. |
| `send.medicine` | bool |  | off | account | Privacy and data > Sent to Telic > More | Asked for by itself the first time. Off until then. |
| `send.photos` | bool |  | off | account | Privacy and data > Sent to Telic > More | Asked for by itself at the first food photo. Off until then. |
| `privacy.crew` | link | opens Crew-Share | none (a fact or an action) | account | Privacy and data > Other people | Opens Crew sharing. |
| `privacy.coach` | link | opens Settings-Coach | none (a fact or an action) | account | Privacy and data > Other people | Opens Coach settings. |
| `privacy.lock` | bool |  | off | device | Privacy and data > On this iPhone | Asks for Face ID when Telic opens. |
| `privacy.switcher` | bool |  | off | device | Privacy and data > On this iPhone | Covers the screen in the app switcher. |
| `privacy.crash` | bool |  | off | account | Privacy and data > Helping Telic | Crash logs with no health data. Asked once, at the end of first run. Off until a yes. |
| `privacy.usage` | bool |  | off | account | Privacy and data > Helping Telic | Screen and tap counts. Never health values, food or places. |
| `data.export` | screen |  | none (a fact or an action) | account | Privacy and data > Your data | Builds one zip on the phone and opens the share sheet. |
| `data.import` | link | opens Import | none (a fact or an action) | account | Privacy and data > Your data | Opens import. |
| `data.deleteSome` | screen |  | none (a fact or an action) | account | Privacy and data > Your data | Opens the list of kinds to delete. |
| `data.delete` | screen |  | none (a fact or an action) | account | Privacy and data > Your data | Opens the delete screen. |
| `acct.signin` | action |  | none (a fact or an action) | account | Account | Sign in backs up logs and unlocks Crew. Sign out keeps everything on this iPhone. |
| `src.health` | link | opens Health | none (a fact or an action) | account | Account > Data sources | Opens the Apple Health screen. |
| `src.fitbit` | action |  | none (a fact or an action) | account | Account > Data sources | Connects or disconnects Fitbit. |
| `src.demo` (development builds only) | bool |  | off | device | Account > Data sources > More | Fills the app with sample data. Your own data is untouched and hidden while on. |
| `backup.on` | bool |  | on | account | Account > Backup (needs sign in) | Encrypted copy on the Telic server. Needs sign in. |
| `backup.cell` | bool |  | on | account | Account > Backup > More (needs sign in) | Off: backs up on Wi-Fi only. |
| `backup.now` | action |  | none (a fact or an action) | account | Account > Backup > More (needs sign in) | Runs a backup. |
| `plan.current` | read only |  | none (a fact or an action) | account | Your plan | Shows Free or Pro, from the App Store. |
| `plan.manage` | action |  | none (a fact or an action) | account | Your plan (only when @plan is Pro) | Opens the App Store subscription page. |
| `plan.restore` | action |  | none (a fact or an action) | account | Your plan | Asks the App Store for past purchases. |
| `about.version` | read only |  | Version 0.1.0 | account | About | App version. |
| `about.repdb` | link | opens https://repdb.co | none (a fact or an action) | account | About | Opens repdb.co. |
| `about.privacy` | screen |  | none (a fact or an action) | account | About | Opens the summary. |

Owned by other lanes and linked, not repeated here: every `coach.*` key ([coach.md](coach.md), part B), every per-place field ([gyms.md](gyms.md)), what the crew sees ([crew.md](crew.md)), medicine settings (GLP-1 screens).

### The 3 a day cap

- `notif.cap` is the hard limit on notifications Telic starts by itself in one local day. 3 is the most the control offers. Default 2.
- Counted: coach reach-outs (the coach's own "At most" can only be lower; the lower number wins), wind-down, Crew (bundled into one), weigh-in, water, food, place changes, backup trouble.
- Never counted: the end of a rest you started, a session you are in, dose reminders you scheduled yourself, and anything shown only inside the app.
- When more want to go than the cap allows, order is: coach morning call, before a session, wind-down, then the rest by time. What does not fit is dropped, not queued for tomorrow.
- Quiet hours hold everything. A held item goes out after quiet hours only if it is still useful, and still counts.
- There is one pair of quiet hours, `notif.quiet.*`. The coach page shows it read only, with a link.

### Removed or moved from the old screens

| Was | Now |
|---|---|
| Lifting > Equipment (bar, plates) | Per place, on the places page. Lifting keeps `lift.plates.show` |
| Lifting > Reset to defaults | What you changed, with Put back per setting |
| Lifting > Lock Screen countdown | `session.live` on Training, for every sport |
| Training > Training focus (Lifting, Running, Both, General) | Your sports, in the person's order |
| Training > Day-to-day activity | About you |
| Training > Usual lift time | Usual training time |
| About you > Units | Units and display |
| Account > Plan preview | Gone. Your plan shows the real plan |
| Food > four target rows | One read-only Targets row. Targets still change only through goal setup |

## Server endpoints and third parties

| Need | What | Notes |
|---|---|---|
| Settings sync | `GET /v1/settings`, `PATCH /v1/settings` with `{ key: { value, updatedAt } }`; server keeps the newer per key and rejects stale writes | Same sync rule as every record (decided). No new service |
| Export | Built on the phone from the local database into one zip, shared with the iOS share sheet. No server | CSV: one file per kind. JSON: one file per kind, same fields |
| Delete everything | `DELETE /v1/me` removes the account, backup and crew membership, then the phone wipes its database and keys | Apple requires in-app deletion wherever accounts can be created: guideline 5.1.1(v), https://developer.apple.com/app-store/review/guidelines/ . Deleting does not cancel a subscription; the screen says so |
| Delete some | `DELETE /v1/records?kind=<kind>` plus the local delete | |
| Category switches (`send.*`) | Turning one off stops upload and removes that category from the server at the next sync | Owner decision 7. Health data never for ads or data mining: guideline 5.1.3(i), same link. Never iCloud: 5.1.3(ii) |
| Your plan | Plan state from `GET /v1/me` (`plan: "free" or "pro"`), fed by RevenueCat. Restore calls RevenueCat restore. Manage opens the Apple subscriptions page | No price is shown on this page |
| Permissions | iOS: HealthKit, notifications, location (When In Use), camera, motion | HealthKit never tells an app whether read access was granted, so the row shows "Connected" when data arrives, not a per-type list. Apple docs, not re-checked tonight: https://developer.apple.com/documentation/healthkit/hkhealthstore/authorizationstatus(for:) |
| Alert through Focus | Time Sensitive notification level, needs the Time Sensitive Notifications capability on the app id. No Apple approval, no cost | Not re-checked tonight: https://developer.apple.com/documentation/usernotifications/unnotificationinterruptionlevel/timesensitive . Critical alerts are a different thing and are not used |
| Face ID lock | LocalAuthentication, needs `NSFaceIDUsageDescription` | |
| Lock Screen and Dynamic Island | ActivityKit Live Activity | |
| Fitbit | Google Health connection, as already designed on Account | Existing, unchanged |

Nothing here costs money or needs a new account.

## Acceptance checks

1. Given a new install, when I open Settings, then "What you changed" says Nothing and no row has a dot.
2. Given Lifting, when I change Big compounds from 3:00 to 3:30, then the row shows a dot, the page ends with "1 changed here", the hub's Lifting entry shows a dot and "What you changed" lists "Big compounds, 3:30, was 3:00".
3. Given that list, when I tap Put back, then the value is 3:00 everywhere, the dots are gone and the key is absent from the stored record.
4. Given three changed settings, when I tap Put everything back and confirm, then all three are at their defaults, and sex and birth year are untouched.
5. Given the hub, when I type "superset", then one result "Between paired lifts, Lifting › Rest timer, 0:00" shows; when I tap it, Lifting opens inside More of Rest timer with that row tinted.
6. Given the hub, when I type "plates", then results include "Show plates to load" and "Places you train", and the second opens the places page.
7. Given the hub, when I type "zzz", then it says no setting matches and shows no rows.
8. Given Lifting, then there is no bar or plate control, and "Places you train" opens the places page.
9. Given a person whose sports are climbing, biking, lifting and mobility, when I open Training, then exactly those four are listed in that order with Main on the first, and no running setting appears anywhere, including in search.
10. Given Biking, then "Big number" defaults to Speed; given a run sport, to Pace.
11. Given Units set to Metric, then weight, distance, height, water and temperature are metric, Daily water reads in ml, and switching Weight alone back to lb leaves neither US nor Metric selected.
12. Given `notif.cap` is 2 and four things want to send today, then two go out in the order above and two are dropped.
13. Given `notif.cap` is Off, then nothing Telic starts is sent, and a rest timer I started still alerts.
14. Given quiet hours 22:00 to 07:00, when something is due at 23:00, then nothing is sent before 07:00.
15. Given notifications are off in iOS, when I open Notifications, then the banner shows and Open iOS Settings opens the app's iOS page.
16. Given no signal, when I flip any switch, then it changes at once and syncs later, and Back up now is dimmed with "Needs signal".
17. Given Export, when I tap Make the file with no signal and no account, then a zip is made and the share sheet opens.
18. Given Delete everything confirmed, then the server account, backup and local data are gone, Apple Health is untouched, and the app is at Welcome.
19. Given a Pro plan, when I open Delete everything, then it says Apple still bills until I cancel.
20. Given Free, when I open Your plan, then it says Free, what is free, what is Pro, no price, See Pro, Restore purchases, and that nothing is lost if I stop.
21. Given `send.food` turned off, then food stops uploading and is removed from the server at the next sync, and stays on the phone.
22. Given the largest text size, then no text is cut off, and three-way choices open as a list.
23. Given Female, then "Pregnant or breastfeeding" shows; given it is on, then no weight loss target can be set.
24. Given birth year under 18, then setup stops (decided); the field accepts 1920 to 18 years ago.
25. Given a link `Settings-Lifting#rest` from a workout, then Lifting opens scrolled to Rest timer and Back returns to the workout.

## Settings it adds

All of the table. The old screens had about 30 controls; this has 130.

## What needs the owner

The privacy policy, the terms and a support address: LAUNCH, section 12.

## Assumptions

- Sample person is the default from [sports.md](sports.md), part B (climbs first, then bikes, lifts, mobility; 18:00). The existing lifter's numbers on Food and About you are unchanged, except birth year, shown as 1996.
- The shape of a sport decides its settings. A sport with no special settings still gets the two common ones.
- The plan screen is `Plan.dc.html` (pricing lane). See Pro links there; it did not exist when this was checked.
- Hash links work in the app as route params (`/settings/lifting?at=rest`). On the canvas they work when a file is opened with `#rest`; I could not check that inside the canvas's own Play view.
- Board sizes: `Settings-Lifting` and `Settings-Lifting-Dark` are now 402 x 874 and their boards (1454 tall) should be resized.
- Per-sport and deep settings have not been tested with real users; the split between visible and More is judgment.
