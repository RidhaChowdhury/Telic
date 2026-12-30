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

## The first run

Delete Telic, install it again and open it. Use a phone without your own logs, or back up first.

- [ONB-002] Look at Welcome in light, in dark, and in the largest text (Settings, Accessibility, Display & Text Size, Larger Text, with Larger Accessibility Sizes on). It looks like the drawing, the line about your data under Continue can be read to its last word, and it does not say that anything is uploaded before you say yes.
- [ONB-014] On a phone of somebody under 18, in a place where the law asks apps to check the age, such as Texas with an Apple Account made after June 4, 2026: tap Continue on Welcome and share the age range. The screen for people under 18 comes up, and the birth date was never asked. Do it again and tap Don't Share: Telic asks for the birth date.
- [ONB-015] The part a script cannot hear. Turn on App Privacy Report (Settings, Privacy & Security) before the first open, stop at When were you born?, and wait a minute. Telic has no network activity in the report, and no question from iOS came up.
- [SPORT-004] Pick three activities. Drag the third by its handle to the top: it says Your main thing. Then turn on VoiceOver, go to the third, swipe up or down until it offers to move it up, and double tap until it is the first. Close Telic, open it and go back to this step: the order is the same.

The flow `first-run-under` proves the next one for a swipe and a link. This is the part it cannot do.

- [ONB-017] The part with a notification. On a phone where Telic had sent one that is still in Notification Center: delete everything in Telic, start setup again, type a birth date under 18, and tap the old notification. The screen for people under 18 stays.
