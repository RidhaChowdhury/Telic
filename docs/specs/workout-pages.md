# Workout pages: one screen per lift

The owner chose the design called Pages on Dec 24, 2026: each lift is its own screen, a bar of lifts at
the bottom, hold a lift to sort it, slide it onto the trash to remove it. It replaces the long scroll in
`src/app/lift/workout.tsx`.

Two parts are being redesigned and are deliberately plain here, each in one component:

- **The bottom panel** (`SetPanel`): the set, logging it, effort, rest and hand-over. Nothing outside it
  knows its height or where Done sits.
- **The page head** (`PageHead`): the lift's name and its buttons.

How a superset is drawn in the bar is decided in one place too, `LiftUnit`: it gets the lifts of the superset in
order, how far each is, which one shows and whose turn it is, for any number of lifts. That mark is being redrawn.

## How it works

- **What is next has one answer**: `currentSet(session)`. The Lock Screen, the rest alert and the screen all
  read it. `session.upNext` holds a lift the user chose to do next ("Do Pull-Up now", "Start set 1").
- **The page shown** is `shownLift(session, browsed)`. `browsed` is only on screen: looking at another lift
  changes nothing until a set is done or started there.
- Lifts are remembered by their plan key, so sorting never changes which lift you are on.
- No new native package and no database migration: new fields are optional and sit in the session's JSON.

## Acceptance checks

J = Jest, M = Maestro step (needs a Mac or GitHub), W = clicked through on the web preview.

### Pages
1. One lift is on screen at a time; its sets are rows, warm-ups first. (M wk2, W)
2. Swiping left or right on the page shows the next or previous lift; the panel ignores swipes. (M wk2, W)
3. Tapping a lift in the bottom bar shows it. Looking at another lift changes no data. (J, M wk2, W)
4. After a lift's last set its page stays while the rest runs, then the next lift shows by itself, also when
   the rest is skipped. (J, W)
5. If you are looking at another lift with sets left when the rest ends, you stay there. (J)
6. Finished warm-ups fold into one row that opens on tap. (W)

### Doing a set
7. A number still being typed is saved when Done is tapped. (M wk2, wk6)
8. Done without reps asks for the reps and logs nothing. (M wk2, W)
9. Done logs the set and starts that lift's rest; -15, +15 and Skip work, and tapping the time opens the full
   screen timer. (J, M wk6)
10. Effort is asked in the panel after a work set, never after a warm-up, and never when it is off in settings.
    It can be changed later from the row. (J, M wk2, wk8)
11. After the workout's last set there is no rest, effort is still asked, and the panel offers Finish. (J, W)
12. Tapping a finished set opens it again and stops its rest. (J, M wk2)
13. A drop set takes two Dones: the set, then the drop. The rest starts after the second. (J, W)
14. A set to failure shows "max" as its goal and logs the reps you got. (J)

### Supersets
15. Lifts in a superset alternate with no rest between them, then rest once and ask effort for each. (J, M wk2, W)
16. Groups of three alternate, move as one and ask effort for all three. (J)

### The bar, sorting and removing
17. Holding a lift for 0.3 s lifts it. Sliding makes the others move aside; letting go sets the place. A tap is felt
    when it lifts and at each swap. A superset moves as one. (J for the order, W; feel needs a phone)
18. A cancelled touch, or letting go where it started, changes nothing. (J, W)
19. The page you are on, a running rest and the last set follow their lift to its new place. (J)
20. Sorting also works without dragging: Move earlier and Move later in More, and as VoiceOver actions. (M wk2)
21. While a lift is held, All is a trash can in the same spot and size, and changes back after. (W)
22. Dropping a lift on the trash removes it, with no question, and shows Undo. Moving off it first removes
    nothing, and sorting a lift into the first place never removes it. (J, W)
23. Undo brings back its place, sets, note, effort and superset, and its rest if it is still running. (J, W)
24. Removing the lift you are on goes to the lift after it, or the one before it if it was the last. (J)
25. Removing one lift of a superset leaves the partner a normal lift; two of three stay a superset. (J)
26. Removing the lift being rested from ends the rest, which cancels its alert. A rest after a superset round goes on with
    the partner, and removing any other lift leaves the rest alone. (J, W)
27. Removing the only lift shows "No lifts in this workout" with Add a lift and Undo, and does not open the picker by
    itself. (W)
28. Remove also works without dragging: in More, and as a VoiceOver action. (M wk2)

### Sheets
29. All lifts: sets done, tap to jump, drag to sort, Add a lift, Discard workout. (M wk2, wk3, W)
30. Taken?: do the next lift now and come back right after; swap for one of two lifts like it, or search; skip. (J, W)
31. A skipped lift is not counted, not offered and not removed from the routine. It can be brought back. (J, W)
32. More: sets, warm-ups with their weights, rest, last set (normal, drop set, to failure), superset, move, remove. (J, M wk2)
33. Note: saved with the lift, and shown the next time you do it. Saving it empty clears it. (J, W)
34. History: the last three times, and the full history. How to: drawings and steps from the library. (M wk4, W)
35. Finish early lists what is left; a tap goes there. With nothing logged it offers to leave without saving. (M wk2, W)
36. Closing a sheet by its X, by tapping outside, or by VoiceOver's escape changes nothing. (W)

### Around the workout
37. Leaving and coming back, and a cold start, open on the lift you were doing with its numbers. (J, M wk1-start, wk2)
38. An empty workout opens the picker once. (M wk1-start)
39. The rest alert, Lock Screen timer, screen staying on, Apple Health save and summary work as before. (J, M wk2-lockscreen, wk5)
40. On a Recover day the start screen offers "Start lighter ...": one set less on each lift. It never earns or
    costs a weight jump. (J, W)
41. The summary also lists each lift against last time and what next time asks for. (J, W)
42. The summary offers to keep a changed last set or rest in the routine, as it does for sets. (J)

### For everyone
43. Every target is at least 44 points and has a spoken label. (W, by reading the page tree)
44. At large text sizes nothing is cut off and Done stays on screen. (by eye; needs a phone to confirm)
45. Light, dark and Reduce Motion: no slides or lifts are animated with Reduce Motion on. (W)

## Where everything went

| Today | New place |
| --- | --- |
| Long scroll of lifts | One page per lift; swipe or tap the bar |
| Scrolls to the current set after Done | The page changes by itself |
| Header: leave, time, title, sets done, Finish | Same |
| Header progress segments with the band's name | Segments on each lift in the bar; the band's name is in the panel |
| Header "...": Discard workout | All lifts, bottom row. Test id `workout-all` replaces `workout-more` |
| Lift name opens its history | Same, and a History button |
| "Today: 225 for 8, 8" line | Dropped: the rows say it |
| Rep range under the name | Same line, now with the rest |
| Set rows, "Last 225 × 7", effort on a row | Same |
| Large steppers, typing, plates line, last time, Done | The panel |
| Rest bar, -15, +15, Skip | The panel. Skip is now "Start set 3" or "Go to ..." |
| Full screen rest timer | Same, from the time in the panel |
| Effort under the finished row | The panel, and still on the row |
| Exercise menu: add or remove a set | More: Sets. Finished sets can no longer be removed there; reopen them first |
| Exercise menu: warm-ups, superset, unlink | More |
| Exercise menu: swap | Taken?: two suggestions, or search every lift |
| Exercise menu: move up, move down | More: Move earlier, Move later. Also hold and slide, or All lifts |
| Exercise menu: remove, with a question | More, with Undo instead of a question. Also the trash |
| Add exercise button | All lifts: Add a lift |
| Finish workout button at the end | The panel, once every set is done |
| "Finish anyway?" and "Nothing is logged yet" cards | The Finish early sheet |
| Notice that rest alerts are off | Same, under the header |

New, not in today's app: drop sets, sets to failure, notes on a lift, skip, "come back to it", lighter day.

## Rules chosen here

- A drop's second part counts toward volume. It never counts toward records or next time's weight.
- What was lifted is never lost. Finishing, swapping or skipping half way through a drop set saves its first part as a
  done set, and the second part is dropped. A finished set that was opened again and left open is saved as done with the
  values it has now. The count of sets left still includes both, because the panel is waiting for them. To take a
  logged set out, see the next rule.
- Undo at the top of the rest panel, and on the full-screen rest, takes the last Done back: the set is not done, with the
  same weight and reps, and the rest stops. A drop set steps back one part, and a superset goes back to the lift logged
  last. A finished set opened from its row has "Not done" in the same place. It is plain
  text that names the set, so it is not mistaken for the dark Undo bar of a removed lift.
- Opening a set of a skipped lift brings the lift back.
- Removing half of a superset starts a rest only if the other half was still waiting for it.
- Remove takes only the lift you hold, even in a superset. Sorting takes the whole superset.
- Undo shows for 8 seconds, as in the design, and longer while VoiceOver is on. Several removals undo one by one, newest
  first. It does not survive closing the app. A removed lift is a small record of its own (`RemovedLift`), so a workout
  could keep a list of them later.
- Taps on Done and Start within 0.4 seconds of the panel changing are ignored: they were meant for what was there before.
- A rest that ends by itself waits for a finger that is down, so nothing moves under it.
- The held lift has an outline and no shadow, because the app has no shadows.
- Supersets are still made two at a time. A third lift joins from More on the last lift of a superset; the routine
  editor only knows pairs.

## Left out, on purpose

- **Count my reps.** Counting by itself needs the motion sensor: `expo-sensors` is a new native package with a
  motion permission text, so it needs a new phone build, and nobody has measured how well it counts. The design's
  own screen counts taps, which needs none of that. It belongs to the panel being redesigned.
- **The Plates sheet.** Being redesigned with the panel; the plates stay as a line of text.
