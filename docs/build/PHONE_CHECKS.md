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

## Today

The flows `today-*` in `.maestro/accept/` prove the tapping. This is the part they cannot do.

- [TODAY-001] The look. On a morning with a low score, open Today in light, in dark and with the largest text. The score, usual, the word Recover and one sentence are there each time, nothing is cut off, and nothing is red. Scroll: the cards go under the clock at the top, and the clock stays easy to read, with no blur behind it.
- [TODAY-004] Tap the name of today's session. Pick another version: you feel one light tap, the sheet closes and the card changes. Open it again and drag it down, then flick it away: it closes and nothing has changed. With VoiceOver on, draw a Z with two fingers: it closes, and VoiceOver is back on the name of the session.
- [TODAY-009] At your gym, with location allowed, open the same screen first on 5 visits. The next time you arrive, Today shows it and asks once whether to keep it there. Tap Yes. At home nothing is asked, and the next time at the gym the card is there without a question.
- [TODAY-017] Turn on airplane mode, close Telic and open it. Today is there within 2 seconds, with the same call, session, food and water as before, and no message covers it.
- [TODAY-020] The reminder part, on a training day before the time of the reminder. Tap Skip today and lock the phone: no reminder comes. On another day skip, then put the session back: the reminder comes once, at its time.
