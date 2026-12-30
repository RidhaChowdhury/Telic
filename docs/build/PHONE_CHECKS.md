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

## The barcode camera

The flows `food-scan-*` in `.maestro/accept/` prove the screens. A simulator has no camera, so this is the part they cannot do.

- [FOOD-014] Take 20 packaged foods from a US supermarket into a room with its normal light. Start a screen recording, open Scan and hold each barcode in front of the camera once, flat and at reading distance. In the recording, at least 18 of the 20 are read within 2 seconds of the whole code being in the picture. A package that Telic does not know counts as read: this is about the camera.
- [FOOD-016] The camera part. Scan the barcode on the back of a book: it reads like one on a package, and no food source knows it. Tap Type the label, type a name and calories, and add it. Scan the same code again: your food opens, with the calories you typed.
- [FOOD-013] The switch itself. Turn the camera off for Telic in the iPhone's settings and open Scan. Tap Open Settings, turn the camera on, and go back to Telic. Open Scan: it shows the camera and reads a barcode, with no question.
