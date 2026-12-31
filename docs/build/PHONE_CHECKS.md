# To check on your iPhone

What a simulator or a script cannot show. One line each: `[ID] what to do, what should happen`.

## The workout

Start a workout with four lifts, two of them a superset.

- [LIFT-117] Hold a lift in the bottom bar for a moment, then slide it past two others and let go. It comes up with a tap you can feel, the others move aside with a tap for each one passed, and it stays where you let go. Do it once with the superset: both lifts move together.
- [LIFT-118] Hold a lift, slide it past another one, and press the side button while your finger is still down. Unlock the phone: the lift is back in its old place, and nothing was moved or removed.
- [LIFT-121] Hold a lift and look at All. It is a trash can in the same place and at the same size. Slide the lift away and let go: it is All again.
- [LIFT-139] Do a set, lock the phone and put a clock with seconds next to it. The countdown on the Lock Screen reaches zero with the clock, and one alert sounds, not two. Do it again with a Focus on that allows Time Sensitive Notifications: the alert still comes.
- [LIFT-144] Set the largest text in Settings, Accessibility, Display & Text Size, Larger Text, with Larger Accessibility Sizes on. Do a set, a rest and a drop set, and open More and All. Nothing is cut off, and Done stays on screen, also while you type.
- [LIFT-145] Turn on Reduce Motion in Settings, Accessibility, Motion. Swipe to another lift, tap one in the bar, let a rest end on the last set of a lift, then hold and sort one. Pages change at once and the other lifts jump to their places. Only the lift you hold moves, with your finger.

The flows in `.maestro/accept/` prove the tapping of the next five. This is the part they cannot do.

- [LIFT-120] The VoiceOver part. Turn on VoiceOver, go to a lift in the bottom bar, swipe up or down until it says Move later, and double tap. It moves one place, with no drag. Move earlier puts it back.
- [LIFT-128] The VoiceOver part. With VoiceOver on, go to a lift in the bottom bar, swipe up or down until it says Remove from this workout, and double tap. The lift is gone, VoiceOver says so, and Undo is still there after 10 seconds.
- [LIFT-129] The dragging part. Open All and drag a lift by the handle at its right to another place. It stays there, and after you close the sheet the bottom bar has the same order.
- [LIFT-136] The VoiceOver part. With VoiceOver on, open More, Taken?, Note, History, How to, All and Finish, and draw a Z with two fingers in each. Each sheet closes and nothing in the workout has changed.
- [LIFT-143] The listening part. With VoiceOver on, swipe through a set, a rest and each sheet. Everything you can tap says what it does, and nothing on the screen behind an open sheet is read.

## Lift, history and weights

The flows in `.maestro/accept/` prove the rest of these. This is the part they cannot do.

- [LIFT-010] With Apple Health connected, finish a workout, then look in Health, Browse, Activity, Workouts: it is there once. In Telic open Lift, History, that workout, change the weight of one set and save. In Health there is still one workout, with the same start and end, and Today shows it once.
- [LIFT-011] Start an empty workout and flick the list of lifts hard, up and down. It runs smoothly and no row stays blank. Type "incline": each letter shows at once, and the list follows without a stutter. Tap Chest and Cable: the list starts at its top again.
- [LIFT-013] Search for a name nobody has, tap Create, and tap Cancel: you are back in the list with your search. Create it again, with the keyboard up at first, and pick equipment and a muscle: Save can be reached, and the lift is in the list with a 1.
- [LIFT-134] With VoiceOver on, open How to. It reads the name, then the pictures as one ("start and finish"), then each step with its number. In All it never stops on the handle for dragging.
- [LIFT-016] In a set, drag the weight slowly along its dial. You feel one light tap for each weight it passes, it stops on a weight you can load, and a fast flick does not run off to a number you did not mean. With VoiceOver on, go to the dial and swipe up and down: it says each new weight.
- [LIFT-107] With a Bluetooth keyboard connected, type a weight and tap Done at once, without leaving the field. The typed weight is in the row. Do it again with the last set and Finish. Then without that keyboard: tap the weight, type fast and tap Done while the keyboard is still sliding up. The typed weight is in the row each time.
- [LIFT-143] Save a note on a lift, turn VoiceOver on and swipe down its page. It reads the name, the note, and how many reps the lift asks for, each by itself.

## Backup

- [DATA-002] Settings, Account, Back up, then Agree and sign in with Apple. Finish Apple's sheet: Account no longer says "Not backed up", and a drink logged before the yes is in the backup. Do it again on a fresh install and cancel Apple's sheet: Account still says "Not backed up", and water can still be logged.
- [DATA-010] With backup on, turn on airplane mode in the morning and log a normal day: food, water, a workout, and remove one drink again. Close the app once. In the evening turn airplane mode off and open Telic. Account says "Backed up", and a second iPhone with the same Apple ID shows each entry once, without the removed drink.
- [QUAL-008] Before you install this build, write down the number of workouts, the last workout with its sets, and today's food and water. Install it over the old one, without deleting the app. Everything you wrote down is the same, and backup is on or off as you left it.
- [QUAL-008] The start. Close Telic fully and open it: the splash gives way to your screen, with no white flash and no page that stays empty. Do it again by tapping a running workout on the Lock Screen: it opens on that workout.

## Deleting the account

- [DATA-006] Once the Sign in with Apple key is on the server: sign in, back up, then open Settings on the iPhone, your name, Sign in with Apple. Telic is in the list. Delete everything in Telic and sign in at Apple's sheet: Telic is no longer in that list. Sign in to Telic again: Apple asks about your name and email as if it were the first time, and there is no backup to restore.

## Food

- [FOOD-037] The colour part. Log food until the day is about 300 kcal over the target and open Food day, in light and in dark. The number says how much over, and neither the numbers nor the bars are red.
- [FOOD-023] The part with real foods. The tests use made-up numbers and barcodes. Once USDA's list is loaded on the test server, search the 36 typed names in `tests/acceptance/food/everyday-foods.ts`, and scan 14 packages from a US supermarket. At least 40 of the 50 are found, and calories and protein match the package.

## Screens read from the store

- [QUAL-002] In a workout with a long history, tick sets quickly, then type a weight and tap Finish while the keyboard is up: each tap shows at once, and Finish opens the summary, not Lift. In a mobility routine, let two holds run out by themselves: each next hold waits for Start.

## The bar and the +

The flows in `.maestro/accept/` tap the + and measure it. This is the part they cannot do.
- [LOG-011] Press the + and keep your thumb on it: you feel one light tap at once, the disc gets a little smaller and changes shade, and nothing opens yet. Let go: the sheet comes up, with no second tap felt. Do it again and slide off before you let go: nothing opens, and the disc is back as it was. Then turn on Reduce Motion in Settings, Accessibility, Motion: the disc changes shade and keeps its size.
- [LOG-013] The listening part. Turn on VoiceOver and go to the +: it says Log, button. Start a workout, go back to Today and go to the + again: it says Log, Workout running, button. Finish the workout: it says Log again.
- [LOG-011] The + sheet and the water sheet are drawn by the app now, not by iOS. Open the +: the sheet comes up from the bottom, as wide as the screen, with no gap at its sides and nothing empty under its last row but the home bar. Drag its grabber down: it closes. Drag it a little and let go: it comes back. Open Water from it and go back: the + sheet is there again, and the screen behind was dimmed once, not twice. With VoiceOver, the two-finger scrub closes it.
- [LOG-012] On an iPhone with a home bar, the bar's paper goes down to the edge of the screen, and cards scroll away under the + without showing through its paper ring. Turn on Increase Contrast, then the first accessibility text size, while the app is open: the bar changes at once, without a restart.
- [LOG-011] With a keyboard connected, Tab to the +: a ring shows round it, and Return opens the sheet.
- [LOG-011] Flick your thumb off the + as fast as you can, so nothing opens. Then tap the + once: the sheet opens at the first tap. This was a fault, and it was only shown and repaired with React Native's own press code on a desk, never on a phone.

## Apple Health

Wear your Watch for a night first.

- [ONB-004] On a fresh install, turn on only Sleep and Resting Heart Rate in Apple's sheet and tap Allow. Recovery shows both with your own numbers. HRV says it is missing, and steps, weight and workouts are nowhere shown as 0. Then turn on Heart Rate Variability for Telic in the Health app and open Telic again: HRV is there too.
- [REC-011] The morning after, open Recovery. In the Health app open Heart Rate Variability, Show All Data, and look at the readings from 8 PM to 10 AM. With one reading, Telic shows the same number of ms. With more, multiply them and take the root of how many there are: that is Telic's number, to the nearest whole ms. Resting heart rate in Telic is the same whole number as in the Health app for that day, or for the day before while today's is not there yet.
- [S4-02] Start a lift, tick one set and finish it. Start another within a minute, do a few sets and finish that one too. Both summaries say "Saved to Apple Health", and the Health app holds both workouts.
- [S4-02] In Apple's sheet, allow Telic to save everything except Water. Log a food and a drink: the Health app shows the food's energy, protein, carbs and fat with its name, and no water. Take the food out in Telic: it is gone from the Health app. Close Telic, open it again: nothing came back or is there twice.
- [S4-02] Finish a mobility routine in Telic: the Health app holds one workout with its time. Remove it in Telic: it is gone there too, and workouts of other apps are untouched.
- [S4-02] On a new iPhone with the same Apple ID, restore your log. In the Health app a food, a drink and a workout from before are each there once.
- [S4-02] Log a drink. In the Health app turn off everything for Telic, reading and saving, and take the drink out in Telic. Turn all of it on again and open Telic: the drink is gone from the Health app too.

The tests prove the next two on a made-up Apple Health. No screen shows energy, heart rate and distance yet: that part waits for S4-04 (Today so far).

- [SPORT-010] Do a walk and one other workout with the Watch, then open Telic. Under Today so far each is there once, with its type, start and minutes as in the Fitness app. After S4-04, also with its active energy, average heart rate and distance; a workout without a distance shows none, not 0.
- [SPORT-014] Start a session in Telic, start the same sport on the Watch within 2 minutes, and finish both. Under Today so far there is one line, with the name and minutes from Telic. After S4-04, also with the heart rate and energy from the Watch.
