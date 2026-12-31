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

## Subscribing

Until the last check, use a sandbox Apple account (Settings, Developer, Sandbox Apple Account). It costs nothing, and a month passes in minutes.

- [PAY-007] In the released app, with your own card: Settings, Your plan, See Telic Pro, and buy one plan. Apple's sheet shows the same amount as the button, and the coach answers right after it. Delete Telic, install it again, sign in and tap Restore: Pro is on, and nothing is charged a second time.
- [PAY-001] The part with real prices. Open the sheet with a sandbox account: both plans show the amount of your App Store, the whole amount is the largest price on it, and Close, the terms line and Keep using Telic free are there without scrolling. Terms and Privacy open their pages.
- [PAY-002] Buy the monthly plan with the sandbox account, with a clock next to it: the coach and a food photo work within 10 seconds of Apple's check mark.
- [PAY-003] Use a second iPhone, or delete Telic and install it again, with the same sandbox account. Tap Restore: Pro is on. Then use a sandbox account that never bought anything: it says that no plan was found, and both plans can still be bought.
- [PAY-005] Tap the button, and close Apple's sheet: one plain line, and the coach is still locked. Do it again in airplane mode: it says that there is no connection, and Apple's sheet does not come up.
- [PAY-008] Use up the free messages, write "Can I run tomorrow?" and send it. Close the sheet: the text is still in the box. Send it again, buy, and tap Back to coach: it is sent once, and one answer comes.
- [PAY-015] With a sandbox plan, open Settings, Your plan: the plan, the day it renews and the amount are right. Tap Manage or cancel: Apple's page opens at once. Cancel there and come back: it says until when Pro runs, and nothing asked you to stay.
- [PAY-016] Buy with a sandbox account that needs approval, or a child in Family Sharing with Ask to Buy. It says Waiting for approval, and the coach stays locked. Approve it on the other phone: the coach opens without another tap.
