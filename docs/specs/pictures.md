# Exercise pictures

**Settled on December 29. If this file differs from [PRD.md](../PRD.md) or [joined.md](joined.md), they win.**

- The new pictures are now on every lifting screen.
- Prices of other picture sets were removed from this copy.
- Release 1 ships the pictures a lifter has checked, and equipment pictures for the rest (X40).
- The generator is in `scripts/pictures`. Where this file says `generator/`, read that.

## Purpose
One consistent set of exercise pictures that Telic owns: a clay figure, real equipment, start and finish of the rep, the working muscle in Telic red. It replaces the RepDB pictures, which look generic, show no muscle, vary in style and background, and may not be put in a public repository.

## Verdict
**Draw our own, from one posed 3D figure. Built and working.** Against the current set it is better on look, muscle, consistency, dark mode and rights. It is behind on coverage, and it has not been checked lift by lift by someone who trains.

| Option | Look | Covers | Moves | Paid app |
|---|---|---|---|---|
| **Our generator** (pick) | Clay figure, red muscle, clear background | 88 lifts and 5 stretches posed; any lift can be added | Start and end; can draw the frames between | Ours. No credit, may be committed |
| [MoveKit](https://www.getapp.com/all-software/a/movekit/) (runner-up) | Faceless grey 3D figure, muscles highlighted, light background | [697](https://alternativeto.net/software/movekit/about/) | MP4 loops | Yes, one flat licence, no credit |
| [RepDB Stills / Standard](https://repdb.co/pricing) | Same maker as today, "classic" style with an orange muscle | 857 | Standard only | Yes, [credit optional](https://repdb.co/license/), no public archive, no AI restyling |
| [RepDB free](https://github.com/RepDB/exercise-dataset) (today) | Flat blue cartoon, no muscle | 708, of which the app uses 601 lifts | No | Yes with credit, no republishing |
| [ExerciseDB](https://exercisedb.gumroad.com/l/exercisedb) | GIF animations | 1,500+ | GIF, 180p to 1080p by plan | Commercial rights stated, offline use not stated |
| [MuscleWiki API](https://api.musclewiki.com/pricing.md) | Filmed people | not stated | Video | [No storing media: thumbnails 24 h, video not at all](https://api.musclewiki.com/api-terms). Fails offline |
| [WorkoutLabs](https://workoutlabs.com/exercise-illustrations-licensing/) | Line and colour drawings, SVG | 680 | about 85% | Yearly or one-time, per agreement |
| [Gym Visual](https://gymvisual.com) | 3D GIFs seen in many apps | not stated | GIF | Own terms; [copies on GitHub grant no rights](https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/NOTICE.md) |
| [free-exercise-db](https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/README.md) | Mixed gym photos | 800+ | Two photos | The project itself warns the photos may not be free to use |
| [wger](https://github.com/wger-project/wger/issues/2196) | Mixed uploads | partial | No | CC BY-SA expected per picture |
| [Lyfta API](https://my.lyfta.app/community/api) | Their app's pictures | their catalogue | not stated | An API for a user's own log; no picture licence stated |
| Commissioned | To order | To order | To order | By contract |

Not seen: the pictures behind MoveKit, WorkoutLabs, Lyfta and the paid RepDB set were judged from their own descriptions, not from files.

Rejected directions: **buy a set** (one evening to integrate, but another company's look, a fixed light background, and no public repo) and **flat vector drawings** (read well at 56 px, too thin at full width, and every angle is drawn by hand).

**If all 601 must have a picture on launch day**, a bought set is the way, used for everything. Do not mix two styles in one list.

## Screens
| File | Change |
|---|---|
| `Picker.dc.html` (and its 8 wrappers) | 56 pt picture, row 72 pt tall. Every one of the 59 lifts has its own picture |
| `Mobility.dc.html` (and 6 wrappers) | Full-width stretch picture, mirrored for the right side; 56 pt pictures on Done |
| `Exercise-History.dc.html` (and Dark) | Start and finish side by side under the name, 181 pt each. The small header picture is gone |
| `Create-Exercise.dc.html` (and 2 wrappers) | Equipment picture beside the name once equipment is picked |

States
- **Loading**: pictures ship in the app, so there is none. The card colour shows for the first frame. No spinner, no blur.
- **Missing** (a lift the user made, or one with no approved picture): the equipment picture: `kit-barbell`, `kit-dumbbell`, `kit-cable`, `kit-machine`, `kit-bodyweight`. Never another lift's picture, never an empty tile.
- **Offline**: same as online.
- **File will not decode**: show the equipment picture and report the id once.
- **Dark**: same files on the dark card. **Large text**: pictures keep their size, text wraps beside them.
- **Holds** (plank, stretches): one picture, no pair.
- **Reduce Motion**: start and finish are shown side by side, nothing alternates.

Canvas only: the pictures are packed into three sheets (`assets/`) because the canvas limits files. The app uses one file per picture.

Still on the old line figures, outside this lane: `One-Workout` (cards and How to), and any screen with its own `FIG` table. In the app they all read `exerciseImages()`, so they change together.

## Interactions
None added. Tapping a picture does what tapping its row does.

## Picture pipeline
1. `scripts/pictures/` = the `generator/` folder here. Source of truth: `poses/*.json`.
2. `npm run pictures` runs `node scripts/pictures/build.mjs --approved --missing --size 640 --thumb 168 --out assets/exercises`. Add `sharp` as a dev dependency for WebP.
3. Commit the WebP files and `manifest.json`. They are ours, so the public repository is fine. The app build does not render anything. **The first 98 are already drawn at these sizes in `generator/dist/`** (3 MB).
4. A script writes `src/generated/exerciseImages.ts` from the manifest: `{ [id]: { start, end?, thumb } }` as `require()` calls.
5. `scripts/fetch-exercises.mjs` stops copying RepDB pictures. It still brings names, muscles and steps.
6. CI re-renders two exercises at 128 px and compares them to the committed ones within 2% of pixels, so a change to the figure cannot slip through unseen.

| | Size | Format | Measured |
|---|---|---|---|
| Start, end | 640 x 640 px, clear background | WebP, quality 82, alpha 90 | 14 KB |
| Thumb | 168 x 168 px (56 pt at 3x) | same | 3.3 KB |
| Whole library, 601 lifts | | | about 19 MB expected. RepDB today: 22 MB |

**Naming**: `<library id>-start.webp`, `-end.webp`, `-thumb.webp`. The pose key is the app's exercise id (`bench-press`, `squat`, `ohp`), so nothing needs a lookup table. One exception: `machine-row` has no entry in the pinned library yet. Equipment pictures are `kit-*`.

**Colour**: main muscle from `#B5382C`, secondary a light tint of it, skin `#D2C7B6`, shorts, shoes and iron in warm greys. All in `INK`, `lib/scene.mjs`. The card behind is `card` from the theme.

**Alternative text**: rows hide the picture (the name says it). The pair reads "Barbell Bench Press, start and finish". A stretch reads its name, side and what the body does.

## Data it reads and writes
| Field | Type | Notes |
|---|---|---|
| `exercise.id` | string | key for pictures |
| `exercise.equipment` | enum | picks the fallback: barbell, ez_bar, trap_bar, plates → barbell; dumbbell, kettlebell → dumbbell; cable, bands → cable; every machine and Smith → machine; bodyweight, rings, bars → bodyweight |
| `manifest[id].poses` | `["start"]` or `["start","end"]` | |
| `manifest[id].thumb` | `"start"` or `"end"` | already drawn into the thumb file; for reference |
| `manifest[id].approved` | boolean | a person who trains has looked at it |
| `manifest[id].main`, `also` | muscle ids | must match the exercise's own muscles; a test compares them |

Writes nothing. No server, no third party.

## Licence duties
- Our pictures: none. Keep the generator in the repository as proof of origin.
- RepDB data is still used for names, muscles and steps, so the credit stays: "Exercise data by RepDB (repdb.co)" on the About screen and at the foot of Exercise history. The RepDB pictures, and anything made from them, must be gone from the app before the credit can be reworded.
- RepDB forbids using its pictures as input to image models. Never do that to fill gaps.

## What works today, honestly
- **93 posed**: 59 lifts on the picker, 5 stretches, 29 more common library lifts. See "Checks done" for which were looked at.
- The figure is believable at both sizes. It is not a medical drawing: hands are simplified, the thumb is small, deep folds (pigeon, child pose) are smoothed, and the face is only hinted.
- Machines are generic. A user's own leg press will look different.
- Main muscles that face the floor or a bench are hard to see from any useful angle: glutes in the hip thrust, triceps in the close-grip press. Those show the start pose in the small picture for that reason.
- **Nobody who trains has approved any of them yet.** Every pose file starts without `approved`, so `--approved` gives only the equipment pictures until he signs some off.
- **About 513 of 601 to go.** By equipment, the big groups are kettlebell (68), dumbbell, barbell, EZ bar (21), Smith (19), bands (23), suspension and rings (22), ball and balance trainer (16). Kettlebell, EZ bar, bench, cable column, rack and box exist. Smith machine, rings and straps, bands, balls and the dip station need one builder each in `lib/kit.mjs`. Most of the rest are one `extends` and a few numbers.
- Drawing time: 98 exercises at 640 px took 15 minutes on two shared cores, so about an hour and a half for all 601.

## Acceptance checks
- **Given** any lift with an approved picture, **when** it shows in the picker, **then** a 56 pt picture shows the body, the equipment and a red area on the main muscle listed under its name.
- **Given** a lift made by the user with equipment Cable, **when** it shows anywhere, **then** `kit-cable` is shown.
- **Given** Exercise history for a lift with two poses, **when** it opens, **then** start is on the left and finish on the right, at the same scale and camera.
- **Given** Plank, **when** Exercise history opens, **then** one picture shows.
- **Given** the right side of a two-sided stretch, **when** it is picked, **then** the picture is the mirror of the left.
- **Given** dark mode, **when** any picture shows, **then** head, both hands, both feet and the equipment can be told from the card.
- **Given** airplane mode on first launch, **when** the picker opens, **then** every picture shows.
- **Given** the build, **when** an id in the manifest is not in the library, or a listed file is missing, **then** the build fails and names it.
- **Given** a pose file, **when** a hand or foot cannot reach by more than 10 mm, or a body part is more than 20 mm under the floor, **then** the generator prints a `check` line; CI fails on any `check` for an approved exercise.

## Settings it adds
None.

## What needs the owner
1. **Look at the pictures and say which are wrong.** This is the step only a lifter can do. About 20 seconds each.
2. **A launch decision**: ship with our pictures for the approved lifts and equipment pictures for the rest (recommended), or a bought set for everything. Settled: ours.

## Assumptions
- The figure is one neutral adult. No second body type is planned; the owner did not ask for one.
- "About 900 exercises" is the brief's number. The pinned RepDB set has 708, and the app keeps 601 of them as lifts.
- Pictures are wanted in the app bundle, not streamed.

## Checks done
- Looked at every one of the 93 as start, finish and small picture, on light or dark. Every hand and foot check passes except the ones the build prints (pendlay-row start: hands 9 mm short; side-plank: 29 mm under the mat).
- Walked in a desktop browser at 402 x 874: Picker (add, filter, search, none, large, dark, browse), a lift opened from Browse and back, a new lift created and shown with the barbell picture, Exercise history light, dark, large and plank, Mobility in all states, mirrored side, start and pause. No page errors.
- All 59 rows show a different picture.
- Not done: a phone, the React Native code, VoiceOver, the CI picture comparison, `sharp` output (WebP was made with Pillow here).
