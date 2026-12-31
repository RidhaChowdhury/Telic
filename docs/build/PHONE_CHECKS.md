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

## The coach

- [COACH-015] Turn on airplane mode, open the Coach tab and tap the help control, then type "tight squeeze in my chest" and send it. Both times help is there at once. Tap the 911 button: the iPhone asks before it calls. Cancel. Do not place the call. The same for 988.
- [COACH-020] With the coach on, turn on airplane mode, send two messages and lock the phone. Turn airplane mode off and open Telic: both go by themselves, in their order, and each has one answer. Then ask something long and turn airplane mode on while the answer is being written: the words that came stay and say Stopped.
- [COACH-022] Look at the Coach tab in light, dark and the largest text: before the yes, after Not now, with an answer, with a card and with the help. Each time it says that it is AI and not a clinician, and nothing covers that line.
- [COACH-025] The feeling and VoiceOver part. Hold the button of a card: it fills in 0.8 seconds and sets with a tap you can feel. Let go early: nothing is set and it says Press and hold. With VoiceOver on, one double tap on the same button sets it, and VoiceOver says so.
- [COACH-034] The camera part. On Coach, tap the camera and take a picture of a plate: it asks "Send photos to the coach?" before anything is sent. After Allow photos the foods are listed as estimates, each with a tick, and Food has none of them until you tap the button. Then turn the camera off for Telic in Settings, Privacy: the button says that it has no camera, and how to turn it on.
