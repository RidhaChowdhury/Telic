# Your figure: a 3D person shaped by your own numbers

**Settled on December 29. If this file differs from [PRD.md](../PRD.md) or [joined.md](joined.md), they win.**

- Release 1.2. In Release 1 You shows no figure, no gap and no row for it.
- The owner did not like this figure's look. It is being drawn again, so take the numbers, the rules and the data from this file, and the look from the canvas (X40).

Source of truth for the maths and the look: the script inside `Avatar-Figure.dc.html` (blocks `FIG`, `RIG`, `STAGE`). Port it; do not re-invent it. Everything below names what is there.

## 1. Purpose
A calm, matte 3D figure on You. Its shape comes from height, weight, body fat, build and tape. Its looks come from the person. It is theirs, private, and easy to turn off.

Picked: a smooth studio figure with a real face, built from our own shape code.
Rejected: (1) a photo or scan lookalike, because it needs photos of the body and small errors look wrong. (2) A cartoon avatar, because it clashes with the plates and bottle and cannot show shape honestly.

## 2. Screens and states

| File | What |
|---|---|
| `You`, `You-Dark`, `You-Large` | Figure, goal, sports, sign in, two shortcuts, gear to Settings |
| `Avatar-Edit`, `Avatar-Edit-Dark` | Editor: Body, Looks, Who sees it |
| `Avatar-Looks` | Editor opened on hair |
| `Avatar-Time` | You with then, now, goal turned on |
| `Avatar-Bodies` | Twelve test bodies, for review only. Not a screen |
| `Avatar-Figure` | The drawing itself, imported by the others |

Other states sit in the `start` and `text` props (Tweaks): You `mine, time, new, hidden, off, flat`; editor `body, looks, who, waist, hidden, new`; text `normal, large`.

| State | You | Editor |
|---|---|---|
| Loading | Space is held, last saved picture shows at once, live figure fades in over 250 ms | Rough mesh first, fine mesh 220 ms after the last change |
| No data yet | Typical adult: 178 cm male or 163 cm female averages, BMI 23 | Weight row says "Add". Every girth says "Estimated" |
| Height missing | Average height for the build | Height row links to About you |
| Weight hidden, or a protected account (section 7) | Standard shape for the height | Shape and tape rows are gone, one line says why |
| Off | No figure, no gap. One row "Your figure, Off" | Unchanged |
| 3D cannot start | Same figure drawn by the processor. Still turns | Same |
| Offline | Works fully. Nothing here needs a server | Works fully; changes sync later |
| Save fails | Local write is retried; the row keeps the new value | Toast "Couldn't save. Try again." and the sheet stays open |
| Large text | Figure 330 px tall, text wraps | Figure 260 px, tiles go to 3 columns |
| Dark | Brighter edge light, deeper floor shadow | Same |

## 3. Interactions
- Drag left or right: 0.0125 rad per px. Lets go with its own speed, slowed by e^-4.2t, capped at 9 rad/s. Vertical drags scroll the page. Starts after 5 px, so a tap is a tap.
- Tap on You: opens the editor. The Edit pill does the same.
- Double tap: turns to face front.
- VoiceOver: one adjustable element, "Your figure", value "Facing front". Swipe up or down turns 45°. Arrow keys on a keyboard.
- Rest: nothing redraws after it stops. No idle motion.
- Reduce Motion: no spin after release, no camera moves, no fades.
- Tape sheet: ruler drag 44 px per inch (or per cm), steps 0.25 in or 0.5 cm, minus and plus, arrow keys. The figure and a thin tape line at the right place change as it moves. Save keeps it with today's date. "Use the estimate" removes it. Close or tapping outside changes nothing. Haptics: selection tick per step, rigid bump at a limit, success on Save.
- Body fat sheet: same, steps 0.5%.
- Looks: a tap applies at once. No Save.
- Delete tape measurements asks once in the row, then removes them all.

## 4. How shape is worked out
Units inside: cm, kg. `s` is 0 for male, 1 for female, 0.5 for in between; every number below is mixed by `s`. Build is a look and does not change calories or the sex in About you. It starts from that sex, or in between if unset.

### 4a. Body fat, first that applies

| Order | Source | Formula | Typical error |
|---|---|---|---|
| 1 | Entered, scan or smart scale (Apple Health `bodyFatPercentage`) | as given | unknown |
| 2 | Neck and waist, plus hips when s is 0.5 or more | Density = 1.0324 - 0.19077 log10(waist - neck) + 0.15456 log10(height) for men; 1.29579 - 0.35004 log10(waist + hips - neck) + 0.221 log10(height) for women; fat % = 495/density - 450 | 3.5 to 3.7 points |
| 3 | Waist only | 64 - 20 x height/waist, plus 12 for women | about 4 to 5 points precision |
| 4 | Weight and height | 1.20 x BMI + 0.23 x age - 10.8 (men) - 5.4 | not given on the page we read; explains about 79% of the spread |
| 5 | Nothing | 22 (men), 31 (women); standard shape uses 19 and 27 | a guess |

Clamped to 5 to 55 (men), 12 to 60 (women). The row always says where the number came from. "Waist" is taken at the navel; the women's formula used the narrowest point, so it can read a little high. We accept that.

Sources: men https://apps.dtic.mil/sti/pdfs/ADA143890.pdf · women https://apps.dtic.mil/sti/pdfs/ADA146456.pdf · waist only https://pmc.ncbi.nlm.nih.gov/articles/PMC6054651 · BMI https://pmc.ncbi.nlm.nih.gov/articles/PMC8980724/

### 4b. Girths
Start from the average soldier in ANSUR II (4,082 men, 1,986 women, approved for public release, https://apps.dtic.mil/sti/tr/pdf/ADA611869.pdf). Means used, men / women, cm: height 175.62 / 162.85, weight 85.52 / 67.76 kg, neck 39.76 / 32.98, shoulders 117.86 / 102.82, chest 105.87 / 94.69, waist 94.06 / 86.09, hips 101.95 / 102.12, thigh 62.51 / 61.61, calf 39.23 / 37.33, ankle 22.93 / 21.57, arm flexed 35.81 / 30.56, forearm 31.01 / 26.41, wrist 17.59 / 15.48, head 57.44 / 56.11, shoulder breadth 41.57 / 36.53. Lengths come from the same survey as shares of height.

Muscle and fat move each site differently:

`girth = mean x (height / mean height) x sqrt( (1 - a) x L^m + a x F^f )`

`L` = the person's lean mass over height squared, divided by the average's. `F` = the same for fat. `a` = fat share of that cross-section, `m` and `f` = how strongly each moves it. **`a`, `m`, `f`, the knee girth (38.6 / 37.6) and the average fat of 22 and 31% are our own estimates**, set in `SITE` and `REF` and tuned until volume agreed.

| Site | a men / women | m | f |
|---|---|---|---|
| neck | .18 / .20 | .90 | .70 |
| shoulders | .16 / .24 | 1.05 | .75 |
| chest | .24 / .34 | 1.00 | .90 |
| waist | .44 / .46 | .45 | 1.05 |
| hips | .34 / .46 | .80 | .90 |
| thigh | .28 / .42 | 1.15 | .85 |
| calf | .18 / .28 | .90 | .70 |
| arm | .22 / .38 | 1.55 | .85 |
| forearm | .14 / .22 | 1.05 | .70 |
| wrist, ankle, knee | .06 to .20 | .3 to .5 | .6 to .8 |

A tape value replaces that girth, limited to 0.72 to 1.38 of the estimate. The ruler allows 0.76 to 1.34.

### 4c. Honest to the tape and the scale (`solve`)
1. Build the distance function (`shape`): 14 rounded trunk sections, tapered limbs, muscle and soft tissue, head, hands, feet.
2. Lay a virtual tape at 8 sites (`tapeOf`: 48 rays, outer hull) and scale each site until it reads the target. 4 passes.
3. Volume must equal weight / density, density = 495 / (fat % + 450). Scale only the untaped sites, by 0.86 to 1.16 at most, and repeat step 2. Up to 3 rounds.
4. If volume is still off by more than 4%, tape wins and one quiet line says the tape and weight don't quite match.

### 4d. Mesh (`build`, `make`)
Surface nets on a sparse grid, each point pulled onto the true surface twice. Body 0.95 cm, head 0.46, hands 0.42, feet 0.55, hair 0.5. While dragging: 1.7 and 0.9. Each point carries position, normal, shade from its surroundings, signed distance to the top, bottom and shoe edges, and its place on the head. About 110,000 triangles.

### 4e. Then, now and goal
- Off by default. Then = first month with a weight at least 60 days ago, using the 7-day average. No tape is used for then or goal, only weight and fat.
- Goal shows only if there is a weight goal. Losing: 75% of the change is fat. Gaining: 50%. (Our assumption.)
- Goal is never drawn below BMI 18.5, below 8% fat (men) or 16% (women), or below the plan's own floors. If the goal is lower, the figure stops at the floor and Goal is hidden from the control.
- Same pose, light and size for all three. No numbers, arrows, colours, badges or words like better.

## 5. Looks
Skin: the 10 Monk Skin Tone values, CC BY 4.0, https://en.wikipedia.org/wiki/Monk_Skin_Tone_Scale. **Credit in About: "Monk Skin Tone Scale by Ellis Monk, CC BY 4.0".** Hair 15, beard 6, headwear 7 (hijab, turban, kippah, cap, beanie, headband), glasses 4, eyes 6 colours, tops 7, bottoms 5, shoes 3, wheelchair, left and right leg, left and right arm. Ids and colours: `CATS` in `Avatar-Edit.dc.html`. Robe and skirt become trousers when seated. The figure is always dressed.

## 6. Data

| Field | Type | Limits | Default |
|---|---|---|---|
| `figure.show` | bool | | true |
| `figure.shape` | `mine` or `plain` | | mine |
| `figure.build` | `male`, `female`, `neutral` | | from sex |
| `figure.time` | bool | | false |
| `figure.crew` | bool | | false |
| `figure.look` | JSON of ids and hex | ids in `CATS` | first run: neutral tee, shorts, no hair chosen: Short |
| `body_measurement` rows | id, site, value_cm (number 5,1), taken_on (date), source | site is one of 8; 15 to 220 | none |
| `body_fat` rows | id, percent (4,1), taken_on, source | 5 to 60 | none |

Reads height, weight, birth year, sex, goal weight, hide-weight flag. Waist can also be read and written as Apple Health `waistCircumference`; the other sites have no Apple type. Ask before writing.
Skin tone and headwear can suggest ethnicity or religion: treat `figure.look` as sensitive. Never log it, never send it to the coach, analytics or ads.

**Server:** none needed. If the person signs in, these rows sync with the rest. Sharing with Crew sends `figure.look` only, plus `plain`. Never height, weight, fat, build-derived girths or tape. Crew is not in the first release, so leave that row out until it ships.

## 7. Body image rules
- Standard shape is forced, with no way to override, when weight is hidden, the person is pregnant, or under 18 (launch is adults only; keep the rule).
- Never shown in a notification, widget, share card, coach reply or beside a warning.
- Never animates from one body to another by itself. Never on Today.
- No scores, no ideal, no comparison with other people, no BMI on these screens.
- Turning it off never asks why.
- Why so careful: one study found people saw their bodies as larger and felt less satisfied after a session with their own avatar, women more so (https://cyberpsychology.eu/article/view/9524). Have an eating disorder specialist read these screens before "Change over time" ships.

## 8. How to build it: Expo local module, Swift and Metal
One module, `modules/telic-figure`, with one native view (`MTKView`). Made with `npx create-expo-module@latest --local` (https://docs.expo.dev/modules/get-started.md). SDK 58 is React Native 0.88 (https://expo.dev/changelog/sdk-58).

- `FigureModel.swift`: port of `FIG`. Pure functions, no UI. Runs on a background queue, slices in parallel.
- `FigureMesh.swift`: port of `RIG`. Keep the last 3 meshes.
- `Figure.metal`: port of `VS` and `FS`, about 60 lines.
- `FigureView.swift`: MTKView, `isPaused = true`, `enableSetNeedsDisplay = true`, 4x MSAA, pan gesture that lets vertical scrolling win.
- Props: `body`, `look`, `view`, `tape`, `theme`. Event: `onSolved { girths, fatPercent, fatSource, fit }`.
- Save a PNG of the last frame per theme, so You opens with a picture and no wait. If `MTLCreateSystemDefaultDevice()` is nil, keep showing pictures: 8 angles, drawn by the CPU path (`PAPER`).

Why not the others:

| Option | Checked Dec 29, 2026 | Why not |
|---|---|---|
| react-native-webgpu 1.0.0, MIT | 1.0 came out today. Needs RN 0.81+, iOS 15.1+ | Good renderer, but the heavy part is building the mesh, and Hermes would run that far slower than Swift. If native code is needed anyway, 60 lines of Metal are simpler |
| expo-gl 58.0.4 with three 0.188, MIT | Current | Same mesh problem, on graphics code Apple has retired |
| react-native-filament 1.11, MIT | Current | Made for finished models; ours changes shape as you drag |
| RealityKit | RealityView needs iOS 18 | Adds rules we do not need for one lit figure |
| SMPL body model | Non-commercial only (https://smpl.is.tue.mpg.de/modellicense.html) | Needs a paid licence from Meshcapade |
| Anny body model, Apache 2.0 | https://europe.naverlabs.com/blog/anny-a-free-to-use-3d-human-parametric-model-for-all-ages/ | Allowed, and more lifelike. No separate fat control, needs its own data files and calibration. The fallback if the owner wants more realism |

Asset licence: no third-party model, texture or font. All shapes are our code.

**Limits, to be measured on an iPhone 13 in a release build. None is measured yet.**

| What | Limit |
|---|---|
| Open You to a picture | 100 ms |
| Solve plus fine mesh, off the main thread | 250 ms |
| Rough mesh while dragging the ruler | 33 ms |
| Frame while turning | 8 ms, 60 frames a second is fine |
| Memory while visible | 40 MB. Free the meshes 2.5 s after leaving |
| Battery at rest | no frames drawn |
| App size | under 1 MB |

For scale only: on a busy shared cloud computer in JavaScript, solve took 170 ms, rough 380 ms, fine 1.1 s, 4.7 MB of mesh. A quieter run took about 45 for solve and 200 for fine.

## 9. Acceptance checks
Port these as unit tests first. Swift must match the script within 0.3 cm and 0.5% volume.

1. **Given** any mix of 3 builds, heights 150, 165, 180, 195, BMI 18.5 to 42 and four fat levels (240 bodies), **when** solved, **then** every virtual tape reads within 1.5 cm and volume within 1% of weight / density. (Script: worst 1.25 cm, at the shoulders of one extreme body, and 0.8%.)
2. **Given** 178 cm and 95 kg, **when** fat is 12% then 31%, **then** at 31% the waist goes from 87 to 104 cm and the hips from 101 to 108, while the arm goes from 39 to 36, shoulders from 126 to 119. Chest stays near 109.
3. **Given** a waist of 33 in typed, **when** the figure redraws, **then** its waist reads 33.0 in (±0.2) and the untaped sites move to keep the volume.
4. **Given** no weight, **when** You opens, **then** a typical body shows and every girth says "Estimated".
5. **Given** weight is hidden, **when** You or the editor opens, **then** the shape is the standard one, no weight, fat or tape is on screen or read to VoiceOver, and then, now, goal is off.
6. **Given** a goal weight below BMI 18.5, **when** Change over time is on, **then** Goal is not offered.
7. **Given** a finger drags sideways, **then** the figure turns and the page does not scroll; **given** it drags up, **then** the page scrolls.
8. **Given** Reduce Motion, **when** the finger lifts, **then** it stops at once.
9. **Given** the figure has been still for 1 s, **then** no frames are drawn.
10. **Given** Show on You is off, **then** You has no figure and no empty space, and one row leads back.
11. **Given** Metal cannot start, **then** You shows a picture and the editor still saves.
12. **Given** each hair, headwear, top, bottom and aid, **then** no skin shows through cloth from 8 angles (snapshot tests).
13. **Given** the largest text, **then** nothing is cut off and every target is at least 44 pt.
14. **Given** Crew sharing on, **when** the payload is captured, **then** it holds only `look` and `plain`.

`Avatar-Bodies` is the picture to compare against.

## 10. Settings it adds
`figure.*` above, all scope account, all edited in the editor. Settings needs one row under About you: "Your figure", sub "Body, looks and who sees it".

## 11. What needs the owner
- Say yes or no to this level of realism. More lifelike means the Anny model and about a week more.
- An eating disorder specialist to read section 7 before Change over time ships.
- Nothing to buy, no accounts, no keys.

## 12. Assumptions
- The sample person is invented: 5 ft 10 in, 171.6 lb, matching the other boards.
- You leads with the main sport's goal, then the sports in the person's order, so weight is not the headline. A weight goal shows there only if it is their main goal.
- Survey averages are US soldiers, so ages, some body shapes and ancestries are under-represented. Tape corrects it.
- Checked in a desktop browser with software 3D only. Not on a phone, not with VoiceOver.
- Known rough spots: the shirt edge over the lap when seated, and the hijab's edge at the shoulders close up.
