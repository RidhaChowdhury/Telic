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
- [LIFT-016] In a set, drag the weight slowly along its dial. You feel one light tap for each weight it passes, it stops on a weight you can load, and a fast flick does not run off to a number you did not mean. With VoiceOver on, go to the dial and swipe up and down: it says each new weight.
- [LIFT-107] With a Bluetooth keyboard connected, type a weight and tap Done at once, without leaving the field. The typed weight is in the row. Do it again with the last set and Finish. Then without that keyboard: tap the weight, type fast and tap Done while the keyboard is still sliding up. The typed weight is in the row each time.
- [LIFT-143] Save a note on a lift, turn VoiceOver on and swipe down its page. It reads the name, the note, and how many reps the lift asks for, each by itself.

## Backup

- [DATA-002] Settings, Account, Back up, then Agree and sign in with Apple. Finish Apple's sheet: Account no longer says "Not backed up", and a drink logged before the yes is in the backup. Do it again on a fresh install and cancel Apple's sheet: Account still says "Not backed up", and water can still be logged.
