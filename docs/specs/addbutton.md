# Add button (the + in the tab bar)

**Settled on December 29. If this file differs from [PRD.md](../PRD.md) or [joined.md](joined.md), they win.**

- The owner picked **Dock** on December 29 (X29). It goes in every tab bar.
- There is no long press.

## Purpose
The centre control of the tab bar opens the Log sheet. It is pressed many times a day, so it has to be easy to hit, answer at once, and sit quietly in the Almanac look. Only the trigger changes. The sheet (Sheet-Usuals, Sheet-1-*) is untouched.

Tab bar at launch: Today, Progress, +, Coach, You (see X18 in [DECISIONS.md](../DECISIONS.md)).

## Why the old one looked bad (measured in the bench, 3x)
- A 54 x 44 slab in a 49 pt bar: 2 pt under the hairline, 2 pt above the screen edge. It fills the bar and touches both edges.
- 2,376 sq pt of solid ink next to 20 pt outline icons. Heaviest thing on the screen, heavier than "Log it". In dark it is the brightest thing on the screen.
- Wide rectangle, radius 10: reads as a keyboard key or a web button, not as a tab bar control.
- The plus (12.8 pt across, 1.8 pt line) is lost in the slab: 24% of its width.
- The plus centre sits at 25 pt from the bar top. The icons sit at 16 and the labels at 35.5, so it lines up with neither row.
- No pressed state (it is a plain link), no way to tell a workout is running.

## Screens
- `Add-Button.dc.html` (board, 1286 x 2168): three directions, live, light and dark, each over the real Today screen with the real sheet; four state tiles under each (Pressed, Workout on, Large text, More contrast); the current bar small, bottom left.

## The pick: Dock
A solid ink disc docked into the bar's hairline. Its centre sits on the centre line of the tab icons.

Rejected: Index (the hairline lifts into a small tab with a bare plus: quietest, but reads as decoration before it reads as a button). Line (an outlined ring plus with a "Log" label, a tab like the others: tidy, but the most used control ends up the same weight as Coach).

### Exact values (points)
| | Value |
|---|---|
| Bar | 49 high, 1 pt top hairline `line`, background `paper`. Safe area below it stays `paper`. |
| Disc | 48 diameter, fill `ink`, no stroke, no shadow, no gradient |
| Position | centred on the bar's centre x; disc centre 16 pt below the top edge of the hairline (same as the tab icons' centre). So the disc rises 8 pt above the hairline and ends 9 pt above the bar's bottom edge |
| Collar | 3 pt ring of `paper` round the disc. The hairline stops at the collar |
| Plus | arms 16 long, line 2.25, round caps, colour `paper`, centred in the disc |
| Touch target | 64 wide x 61 high: from 13 pt above the bar's content to the bar's bottom edge. Add the safe area below on device (`hitSlop` bottom) |
| Label | none visible. VoiceOver: label "Log", trait button, hint "Opens the log sheet" |

| Token | Light | Dark |
|---|---|---|
| `ink` (disc) | #161616 | #F2F0EC |
| `paper` (plus, collar, bar) | #F5F3EF | #111110 |
| `line` (hairline) | #DDD8CF | #2C2A28 |
| `press` (disc while pressed) | #3A3733 | #D5D0C6 |

`press` is new. On the canvas the press shows as scale only.

### States
- Rest: as above.
- Pressed: on touch down, at once (0 ms): disc fill `press`, scale 0.94. On release: back to `ink` in 120 ms linear and to scale 1 in 220 ms `cubic-bezier(.32,.72,0,1)` (the sheet's own curve). The sheet starts to rise on release inside the target. Sliding off cancels.
- Open: the sheet covers the whole bar, so the button is out of sight. It does not turn into a close button: the sheet keeps its own X and swipe down, and a second close control under the thumb would sit under the sheet's rows. After close the button is at rest.
- Workout running: a 1.5 pt `ink` ring just outside the collar (outer diameter 57). No pulse, no colour. VoiceOver label "Log. Workout running".
- Large text: the bar does not scale, like a system tab bar. From the first accessibility size up, the disc is 52 and the plus has 18 pt arms, line 2.5.
- Increased contrast: collar 4 pt, hairline uses `sub` (#6B6760 / #9A968F), tab labels use `ink`. The disc is unchanged.
- Reduce motion: no scale at all. The press shows as the fill change only. The sheet's own rule covers the sheet.
- Disabled: never. It also works offline (the sheet logs locally).

### Interactions
- Tap: opens the Log sheet. Same on every tab.
- Haptics (expo-haptics, part of the Expo SDK): touch down `ImpactFeedbackStyle.Light`. None on release. Honour the system haptics setting; none when the app's own haptics switch (if any) is off.
- Keyboard and Switch Control: focusable, Return or Space opens the sheet. Focus ring 2 pt `ink`, 2 pt outside the collar.

## Data
Reads: `session.active` (boolean, a live workout or run exists); system settings for text size, contrast, motion. Writes nothing.

## Server or third parties
None.

## Acceptance checks
- Given any tab, when I look at the bar, then the disc is 48 pt, its centre is level with the icons' centres within 0.5 pt, and it is centred on the screen within 0.5 pt.
- Given my thumb lands anywhere in the 64 x 61 area, when I lift, then the sheet opens; the light impact fires on touch down, within one frame.
- Given I press and slide out of the area, when I lift, then nothing opens and the disc is back at rest.
- Given the sheet is open, when I close it by X, swipe or scrim, then the bar shows the disc at rest.
- Given a workout is running and I am on a tab, then the ring shows; when I tap, then the sheet opens with Resume first.
- Given Reduce Motion, when I press, then the disc changes fill and does not scale.
- Given VoiceOver, when I focus it, then it reads "Log, button" (or "Log. Workout running, button").
- Given dark mode, then the disc is #F2F0EC with a #111110 plus and collar.

## Settings it adds
None.

## Every live file that draws the tab bar
Checked against every screen file on the canvas on Dec 29 (every other screen is pushed, a sheet, or a wrapper that imports one of these):

| File | Bars | Trigger is |
|---|---|---|
| Today-Learned.dc.html | 1 | link to the sheet file |
| Progress.dc.html | 1 | link |
| You.dc.html | 1 | link |
| Crew.dc.html | 1 | link |
| Glp-App.dc.html | 3 | button |
| Sheet-Usuals.dc.html | 1 (under the sheet) | button that opens the sheet |
| Menu-App.dc.html | 1 | button |
| Learn-Lab.dc.html | 1 (fixed colours) | link |

Food-Day, Recovery, Coach, One-Workout and Main have no tab bar. Today's other states, the dark screens and Sheet-1-* are wrappers of the files above and change with them.

## Assumptions
- The Expo app draws its own tab bar (as the canvas does), so the button is a custom view, not a system tab item.
- Tested in a desktop browser only. Haptics and VoiceOver are specified, not felt or heard.
- The sheet rises on release, as now.
