# Design system

The look is called Almanac: warm paper, ink, one typeface, flat blocks. [tokens.json](tokens.json) holds every value for code and lint. If this file and the JSON differ, the JSON wins.

The app uses **Tamagui**, not Tailwind.

## 1. Rules for code

1. Values come from tokens. No hex value, font size or raw spacing number in a screen.
2. Screens import from `@/ui/kit` only. The kit alone imports `tamagui` and `lucide-react-native`.
3. Token names are bare: `padding="m"`, `backgroundColor="tone"`. Not `$m`.
4. Line heights go in as `"22px"`. Tamagui reads a bare number as a multiple.
5. A new colour, size or icon is added to `tokens.ts` or `kit/icons.ts` first, with its name.
6. Every component works in light, dark and the largest text before it is used.

## 2. Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `page` | #F5F3EF | #111110 | Every screen |
| `tone` | #ECE9E3 | #1F1E1C | Default block, chips off, icon tiles |
| `card` | #FAF9F7 | #1B1A19 | Raised tiles and fields in setup, with a hairline |
| `lift` | #FFFFFF | #2A2826 | Controls on a tone block: keys, fields |
| `ink` | #161616 | #F2F0EC | Text, icons, primary fill, selected fill |
| `onInk` | #F5F3EF | #111110 | Text on ink |
| `muted` | #6B6760 | #9A968F | Second lines, off tabs. Not on track or recoverFill |
| `hairline` | #DDD8CF | #2C2A28 | Rules and borders, 1 pt |
| `track` | #D5D0C6 | #3A3733 | Unfilled bars, switch off. Never under text |
| `quietBar` | #A8A39A | #6B6760 | Past bars in a chart. Never text |
| `sheet` | #F5F3EF | #1B1A19 | Every sheet |
| `well` | #ECE9E3 | #2F2D2A | Blocks on a sheet |
| `dim` | rgba(22,22,22,0.42) | rgba(0,0,0,0.62) | Behind a sheet |
| `press` | #3A3733 | #D5D0C6 | The + while it is pressed |
| `recover` | #B5382C | #E8766A | What is up next, an unread dot, the working muscle |
| `recoverFill` | #F1D9D3 | #311C19 | Not used on the canvas today |
| `onBand` | #FFFFFF | #111110 | Text on recover |

- Muted text fails on `track` (3.7 to 1) and on `recoverFill` in light (4.2 to 1). Use ink there.
- Every other text pair is 4.5 to 1 or better in both themes.
- `recover` always has words beside it. Never an error, never food, never a recovery band: the canvas draws all three bands in ink.
- The water drawing and the plates have colours of their own, inside the picture only.

## 3. Type

Figtree, 400 to 700, figures of equal width everywhere.

| Role | Size/line | Weight | Tracking |
|---|---|---|---|
| `score` | 56/56 | 700 | -2 |
| `hero` | 64/64 | 700 | -2 |
| `readout` | 60/64 | 700 | -1.4 |
| `largeTitle` | 34/40 | 700 | -0.6 |
| `liftName` | 26/30 | 700 | -0.4 |
| `title` | 22/28 | 700 | -0.3 |
| `call` | 22/26 | 600 | -0.3 |
| `tileValue` | 32/36 | 700 | -0.6 |
| `value` | 22/28 | 600 | 0 |
| `rowTitle` | 17/22 | 600 | 0 |
| `bodyStrong` | 16/22 | 600 | 0 |
| `body` | 16/22 | 400 | 0 |
| `label` | 13/18 | 600 | 0 |
| `meta` | 13/18 | 500 | 0 |
| `caption` | 12/16 | 500 | 0 |
| `tabLabel` | 10/13 | 600 | 0 |

- Sentence case. No capitals with wide tracking. No italics.
- `score` is Today's number, `hero` the number a screen is about, `readout` the weight in a set.
- `tabLabel` is for the tab bar only. Nothing else goes under 12.

## 4. Space, shape, size

| Space | Value |
|---|---|
| `xs` `s` `gap` `parts` | 4, 8, 10, 12 |
| `m` screen edge, block padding | 16 |
| `l` `xl` between groups | 24, 40 |

| Corner | Value |
|---|---|
| Progress segment | 3 |
| Pill | 6 |
| Chip, key, small control | 10 |
| Compact button | 12 |
| Block, main button | 14 |
| Sheet, top corners | 20 |

| Size | Value |
|---|---|
| Smallest target | 44 x 44 |
| Main button | 56. In a workout or a hold, 60 |
| Row | 56, or 64 with a second line |
| Icon | 22, small 18, tab 20, line 2 |
| Tab bar | 49 |
| The + (Dock) | Disc 48, touch area 64 x 61 |

Borders are 1 pt `hairline`. No shadows, no gradients, no glow, no blur.

## 5. Icons

Lucide, named by meaning in `src/ui/kit/icons.ts`. One idea, one icon.

| Idea | Icon | Note |
|---|---|---|
| Lifting | Dumbbell | Never for training in general |
| Training in general | Pulse line | Never a dumbbell |
| Running, walking, hiking | Footprints | |
| Swimming | Waves | |
| Biking | Bike | |
| Climbing | Mountain | |
| Mobility, yoga | Standing figure | |
| Racket sports, team sports | Racket, ball | |
| Fighting | Shield | |
| Dance | Music note | |
| Snow | Snowflake | |
| Classes | Pulse line | |
| Anything else | Target | |
| Food | Apple in lists, knife and fork on Today | Pick one: knife and fork |
| Plan | Calendar | Code has Sparkles. Change it |
| Coach | Speech mark | |
| Close, back, more | X, chevron, three dots | |

Not used: Sparkles, Wand, Bot, Pencil. An icon button always has a spoken label.

## 6. Components

Reuse before you build. "Check" is the canvas screen to compare with.

| Component | Use it for | Check |
|---|---|---|
| `Card` | A block on the page | `Today-Learned` |
| `BandBlock`, `BandPill` | The day's call only, neutral for every band | `Today-Learned` |
| `RecoveryScale` | Score against usual | `Recovery` |
| `ListRow` | A row that opens or shows something | `You` |
| `Label` | Group heading over a hairline | `Food-Search` |
| `Button` primary | One per screen | `Lift` |
| `Button` secondary, quiet | The other choice | `Run-Paused` |
| `Segmented` | One of 2 to 5 | `Settings-Coach` |
| `Toggle`, `ToggleRow` | On or off, at once | `Settings-Lifting` |
| `Stepper` | A number with minus and plus | `Settings-Food` |
| `Field` | Typed text, search | `Picker` |
| `Sheet`, `SheetRow` | A short choice or edit over a screen | `One-Options` |
| `StatTile`, `Reading` | One number with its name | `Run-Done` |
| `ProgressSegments` | Steps done of a known total | `One-Workout` |
| `TrashCan`, `DragList` | Sort and remove by drag | `One-Trash` |

New, needed for Release 1:

| Component | Use it for | Check |
|---|---|---|
| `TabBar` | Icon and word, + in the middle: Today, Progress, +, Coach, You. A 7 pt `recover` dot on Coach means an unread message | `Today-Learned` |
| `AddButton` | The +. See below | `Add-Button` |
| `CheckButton` | + that becomes a check. Tap again to take it back | `Sheet-1-Logged` |
| `Chip` | Pick many, scrolls sideways | `Picker` |
| `Ruler` | A value along a line, with keys beside it | `Goal-1-Direction` |
| `HoldButton` | Set something big, or a coach card that changes the plan (0.8 s). A tap says "Press and hold". One activation is enough with VoiceOver | `Coach` |
| `ChangeRow` | Before, arrow, after, reason, check | `Coach-Week` |
| `BarRow` | Name, bar, amount of target | `Food-Day` |
| `Spark` | A small line, no axis | `Progress` |
| `Keypad` | Numbers in a sheet | `Water-Sheet` |
| `UndoNote` | 5 seconds, 8 in a workout | `Food-Day-Removed` |
| `StateLine` | Offline, error, denied: one line, one button | `Food-Offline` |
| `ConsentSheet` | What is sent, to whom, Allow and Not now | `Coach-First`, `Food-Photo-Ask` |
| `SessionPad` | Clock and effort for any sport in R1. More pads in R1.1 | `Session` |
| `RangeRow` | A guessed amount with a low and a high. Setting it removes the range | `Food-Photo-Plate` |
| `PlanRow` | One subscription: name, length, full amount | `Plan` |
| `ChangedDot` | A setting that differs from its default | `Settings` |
| `CoachMessage` | Bubble for you, plain text for the coach, a line for a tool it used | `Coach` |
| `ProposalCard` | Before, after, one button. Set: a check, tap it to put everything back. Failed: "Nothing changed" and Try again | `Coach` |
| `SafetyCard` | Fixed text and a call button. Drawn by the phone | `Coach-Red` |

**The +, Dock.** A solid `ink` disc on the bar's top line, centred on the screen and level with the tab icons.

- Disc 48 pt, centre 16 pt under the bar's top edge. A 3 pt ring of `page` round it, and the line stops there.
- Plus 16 pt long, 2.25 pt line, colour `page`. No label to see. VoiceOver says "Log".
- Pressed, on touch down: fill `press`, scale 0.94, haptic `light`. It goes back in 220 ms. Reduce Motion changes only the fill. The sheet opens on release. Sliding off cancels.
- A session is running: a 1.5 pt `ink` ring outside. There is no long press.
- At accessibility sizes: disc 52, plus 18. More contrast: ring 4 pt.
- Never disabled, never coloured.

**Exercise pictures** are ours: a clay figure, real equipment, the working muscle in `recover` red. Clear background, so one file does both themes. 56 pt in rows, start and finish side by side on a lift's page. No picture yet: show the equipment.

Sheets: a grabber, a title and an X. Main button at the bottom, above the safe area. Never a sheet on a sheet, except a keypad.

## 7. Motion

| What | Time |
|---|---|
| Press | Opacity 0.6, at once |
| Colour or fill | 180 ms, ease out |
| Sheet up | 380 ms, `cubic-bezier(.32,.72,0,1)` |
| Swap of a line or number | 260 ms, `cubic-bezier(.2,.8,.2,1)` |
| Drag | Lifts after 300 ms, grows to 1.03, one spring, no bounce |
| Logged | The check stays, the sheet leaves after 1.4 s |
| Goal hold | 5.6 s. Letting go runs back 2.6 times as fast |

- Motion shows where something went. Nothing moves to decorate.
- Nothing on screen moves under a resting finger.
- Reduce Motion: end state at once, or a 200 ms fade. Listen for the change while the app is open.
- Drawing stops when it is still.

## 8. Haptics

| Name | Means | Call |
|---|---|---|
| tick | One step | `selectionAsync` |
| light | A bigger mark | `impactAsync(Light)` |
| bump | Landed, switched, picked up | `impactAsync(Medium)` |
| stop | End of the range. Never the error pattern | `impactAsync(Rigid)` |
| settle | A ruler comes to rest | `impactAsync(Soft)` |
| thud | A hold is complete, something is gone | `impactAsync(Heavy)` |
| success | It is logged or set. Once | `notificationAsync(Success)` |

One switch in Settings turns all of it off. Nothing is told by touch alone. At most 25 ticks a second.

## 9. Large text and VoiceOver

- Text follows the iPhone's size up to the largest. The canvas draws "large" at 135%, so check the biggest sizes on a phone.
- Rows wrap, then stack: the amount goes under the name. Icons in a grid become a list. Nothing is cut off with dots, except a food's brand.
- The main button stays on screen. The rest scrolls.
- Every target is 44 x 44 or more.
- A row reads as one: name, amount, state, what a tap does.
- A slider is `adjustable`, speaks its value, and changes one step per swipe. It speaks when it rests, not on every mark.
- Every drag has a tap: Move earlier, Move later, Remove, plus and minus.
- Opening a sheet moves focus to its title. Escape closes it.
- Charts have one spoken sentence with the numbers that matter.
- Undo is tapping the check again. The note after a removal is one button that says Tap to put back. It stays longer while VoiceOver is on.

## 10. Words

- Short, plain, sentence case. No em dashes, no exclamation marks, no emoji.
- Numbers first: "1,460 kcal left".
- Buttons say what happens: "Start Upper", "Add 16 oz". Never "Submit" or "OK".
- Direct, and it may push: "Upper is waiting. 52 minutes." Never about the person: no lazy, failed, cheat, bad, guilt.
- Over a target is a number, not a warning.
- "Session" for any sport. "Workout" for lifting. "Training day", not "lift day".
- Say where a number came from when it is a guess: "estimate".
- Times follow the iPhone's 12 or 24 hour clock. The canvas shows 24.
- No "coming soon", no version talk, no apology.

| Not this | This |
|---|---|
| hybrid, athlete, lifter, runner | you, or the sports by name |
| Heavy day | Hard session |
| Lift, for all training | Training, or Session |
| Usual lift time | Usual training time |
| Rest day because you lifted | Rest day |
| cardio | the sport's name |
| Your gym | Places you train |

Inside lifting, running and mobility screens their own words stay. The full list is in [specs/sports.md](specs/sports.md).

## 11. Do not

- Gradients, glow, blur, shadows, or blue and purple accents.
- Cards inside cards. A hairline does the job.
- A label that explains a control. Fix the control.
- Emoji, mascots, confetti, streak flames, badges.
- Red for errors or for food. Red is only what is up next, an unread dot and the working muscle in a picture.
- A focus ring on opening a screen.
- Full-screen spinners, and placeholders that shimmer.
- Two main buttons on one screen.
- Weights prescribed by the plan.

## 12. Code against canvas

Values to change in `src/ui/tokens.ts`.

| Token | Code today | Target |
|---|---|---|
| `tone` | #ECE9E3 / #1B1A19 | #ECE9E3 / #1F1E1C |
| `card` | #FFFFFF / #1B1A19 | #FAF9F7 / #1B1A19 |
| `quietBar` | none | #A8A39A / #6B6760 |
| `press` | none | #3A3733 / #D5D0C6 |
| size `button` | 54 | 56 |
| size `buttonBig` | none | 60 |
| size `row` | 48 | 56 |
| size `rowTall` | none | 64 |
| size `iconTab` | none | 20 |
| size `tabBar` | 56 | 49 |
| size `addDisc` | none | 48 |
| size `addDiscLarge` | none | 52 |
| size `addCollar` | none | 3 |
| size `addPlus` | none | 16 |
| size `addPlusStroke` | none | 2.25 |
| size `addTargetWidth` | none | 64 |
| size `addTargetHeight` | none | 61 |
| size `grabberWidth` | none | 36 |
| size `grabberHeight` | none | 5 |
| space `parts` | none | 12 |
| type `score` | none | 56/56 |
| type `hero` | 84/88 | 64/64 |
| type `readout` | none | 60/64 |
| type `call` | 24/28 | 22/26 |
| type `rowTitle` | none | 17/22 |
| type `tabLabel` | 12/14 | 10/13 |

Also:

| Where | Today | Target |
|---|---|---|
| Tab bar | Words only | Icon and word, with Dock |
| White tile behind exercise drawings | `picture` | Remove. Ours have a clear background |
| `push`, `maintain` and every band fill | Green, amber and red | Not used. Remove after the last screen moves over |
| Main button corner | 12 | 14 |
| `ListRow` | Row 48, body text | Row 56, `rowTitle` |
| Tamagui font sizes | No `liftName`, `tabLabel`, `meta` keys | One key per role |
| `EditIcon`, `PlanIcon` | Pencil, Sparkles | Remove, Calendar |

Screens that disagree with each other:

| What | Screens | Answer |
|---|---|---|
| Sheet colour #FAF9F7 or #F5F3EF | + sheet, Today, Crew, against the rest | #F5F3EF |
| Dark block #1B1A19 or #1F1E1C | Today, against 33 others | #1F1E1C |
| Dark block on a sheet #2A2826 or #2F2D2A | Food, against Coach and workout | #2F2D2A |
| Track #E0DBD1 or #D5D0C6 | Goal and plan setup, against the rest | #D5D0C6 |
| Dim 0.34 or 0.42 | + sheet, Crew, against the rest | 0.42 |
| Back: a chevron, or a pill with "Back" | Setup and settings use the pill | Chevron, except in first run |
| Bump: Light or Medium | Two rule boards | Medium |
| Section row called "Your gym", "Gyms" or "Places you train" | You, Gyms page, Settings | Places you train |

Colours, type and corners were counted from the screens' code on December 29. Haptics and motion have not been felt on a phone.
