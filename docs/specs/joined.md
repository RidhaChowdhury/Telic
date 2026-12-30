# How the parts fit together

Written on December 29 after the ten parts were joined into one app on the canvas. Where it differs from another file in this folder, this one is newer.
Tested in a desktop browser at 402 wide only: not on a phone, not with VoiceOver, not with real permissions, Apple sign-in or the store.

## 1. Behaviour to build (new or changed tonight)

### Tab bar and the add button
- Order everywhere: Today, Progress, +, Coach, You. Crew keeps its own bar until it ships.
- The + is **Dock** (owner's pick). Exact values: [addbutton.md](addbutton.md). There is no long press. A hold is a slow tap.
- While a workout is under way a 1.5 pt ink ring sits just outside the disc's collar, on all four tabs. Label "Log. Workout running", otherwise "Log". The ring goes when the workout is finished.
- Coach leaves 16 pt between the message field and the bar, because the disc rises 8 pt above it.

### The place you train at drives the picker, the swaps and the plates
- One record, `currentPlace`: `{ name, kind, pieces: id -> known|guess|broken|off, unit, bar_weight, plates[], dumbbell_step }`. It is where the person said "I'm here", else the usual place, else none.
- `available(exercise, place)`: true when every needed piece is `known` or `guess`, or there is no place. Needs are a table per library id. Example: `incline-dumbbell-press` needs dumbbells and an adjustable bench. `barbell-bench-press` needs a flat or an adjustable bench. The full table is `NEEDS` in `Picker.dc.html`; copy it, it covers the 59 picker lifts and the workout's swaps. An exercise with no row falls back by equipment: barbell needs a platform or rack, dumbbell needs dumbbells, cable needs a cable tower, everything else is available.
- Picker: chip "At <place>" on by default when there is a place, and absent when there is none. Searching also lists lifts that are not possible there, under "Somewhere else", with "Not at <place>" on the row. They can still be added.
- "Taken?" in a workout offers only swaps that are possible at the place. If none are, the swap heading is not shown.
- The workout's plates, bar and dumbbell jump come from the place. Sheets name the place ("Save for Home", "Everything at Oak Street Gym").
- Six pieces were added to the equipment catalogue because lifts need them: shoulder press machine, lateral raise machine, pec deck, preacher curl, standing calf raise, seated calf raise. Ids: `spress mraise pec preach calf scalf`.

### Exercise pictures
- The new clay pictures are in the workout card and How to (start and finish side by side, no captions), Lift, the week and a day of the plan. No line drawings are left on any lifting screen.
- A short plan name maps to a library id ("Bench press, Barbell" -> `barbell-bench-press`): table `SAME` in `Lift.dc.html`. No match shows the equipment picture. Never show a different lift.

### Plan, purchase, Your plan
- Two products. Founders pay the normal yearly price, locked for as long as they stay subscribed. Details: [paywall.md](paywall.md).
- One "Your plan" page, drawn by `Plan.dc.html`: `Settings-Plan` (free), `Plan-Active`, `Plan-Expired`. The settings engine no longer has a plan page. "See Telic Pro" on it opens the sheet.
- The sheet shows "Saved. It sends when Pro is on." only when there really is an unsent message, and "Your photo is kept" only when there is a photo.
- No weekly message limit for payers. Daily guards only.
- Buying anywhere switches Coach, photos and Settings to Pro at once. The chat is where it was left. Free photos and free messages are counted once per person and survive leaving the screen.

### Low recovery
- The score is shown plainly. The planned session stays. Words: "Lighter is an option." (other sports "Easier is an option."). A past low day in Recovery says "A low day."
- No red tint, no red tag, no red dot or bar for a low score anywhere. The Recover tag is ink.
- Recovery's Today row: "Upper, 52 min. Lighter, 40 min, if you want it". If lighter was picked on Today it says "Lighter Upper, 40 min".
- Weight suggestions in a workout hold back ("a lighter session never pushes up") only when the person picked the lighter session. A low score alone changes nothing there.
- The three voices in goal setup all keep the session and mention the lighter one.
- "Easier week" in the weekly check-in is an offer with a tick, like the others. It covers other sports too: one set less on each lift, other sessions shorter.

### Taking something back
- There is no Undo button in the app. A logged thing shows a check; tapping the check again takes it off.
- Adding, splitting, saving and logging show no note. Only a removal does: "Whey shake removed", 4 to 8 seconds.
- Where the removed thing no longer has a check to tap (a food in the day, a lift in a workout, a sport in the list, a day of the plan), the whole note is the control: "Seated Cable Row removed · Tap to put back".
- A logged set is taken back by tapping its check, also while the rest timer runs. "Undo set" is gone.

### First run, sign-in and restore (`Welcome.dc.html`)
- First screen: Continue, "I already use Telic", and "Nothing leaves this iPhone until you say yes. What you agree to is never sold or used for ads."
- Restore states: `back` (sign in), `found` (counts and the last save time), `restoring` (progress), `restored`, `stopped` (carries on where it was), `none` (no backup under this account), `failed` (Apple did not finish), `offline`. None of them send anything from the new phone.
- After a restore, Today opens without Health and offers "Connect Health": Apple Health permission is per phone. A subscription comes back with the App Store account, not with the backup.
- Sign-in from Settings > Account now says what is kept, where, what never happens and what is asked separately, and the button is "Agree and sign in with Apple". That is the backup consent. A failed sign-in says "Apple could not sign you in. Nothing was sent or changed." with Try again.
- Birth year is asked once, on the second screen. It is gone from the typed Health form and from what was found in Health.

### Permissions
| Permission | Asked | Refused |
|---|---|---|
| Notifications | Once, as a card on Today after the first finished session ("Your morning call"). The iOS box only opens after "Turn on notifications". "Not now" does not spend the iOS question | Never asked again. Settings > Notifications shows it is off, with a way to iOS Settings |
| Microphone | Not in Release 1: the iPhone keyboard dictates. Later, on the first tap on a microphone in Coach | "Microphone is off for Telic. Typing does everything speaking does." |
| Camera in Coach | First "Take a photo" | "Camera is off for Telic. A photo you already have works too." Choose a photo, Open Settings |
- Later, with the microphone button, Settings > Privacy gets a Microphone row.
- The box drawn on the canvas stands in for the iOS alert. Use the system alert; its purpose strings are the sentences drawn there.

### Other sports
- Coach, "Something hurts": fingers added. It also softens or takes out the person's other sports by the part they load (table `HITS` in `Coach.dc.html`, our own judgment: a physio should check it).
- Coach, "I'm travelling": the three choices follow the main sport (climbing: A wall nearby, Hangboard or bars, Nothing).
- Import lists Strava first and asks "Where are your past sessions?".

### Activity
- Day-to-day activity multiplies resting energy by **1.3 / 1.45 / 1.6** (mostly sitting, some walking, active job), in goal setup and in Settings. Changing it in Settings changes the target shown there.

## 2. Not done
- A second mobility routine ("Shoulders and forearms") has no pictures yet.
- `Lock-Screen` and `Dynamic-Island` are pictures taken from an old build, with blue buttons that are not in the design. Spec for the build: buttons in ink on card; for a session with no sets show name, running time and the sport's one number (sends, yards, round, score).
- The walk through every joined screen was still going when this was copied.
