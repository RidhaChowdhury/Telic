# Exercise pictures

Draws every Telic exercise picture from one posed 3D figure. Nothing is traced, copied or taken from another set, and no picture model is used: the body is about 170 muscle and bone shaped volumes in `lib/figure.mjs`, posed by a small text file and drawn by a distance-field renderer in `lib/render.mjs`. Node 22, no packages needed. If `sharp` is installed the output is WebP, otherwise PNG.

    node build.mjs                                  # everything, 512 px, into dist/
    node build.mjs --size 768 --out ../assets/exercises
    node build.mjs --only barbell-row,push-up       # some
    node build.mjs --family squat                   # one pose file
    node build.mjs --what thumb --thumb 168         # only the small ones
    node build.mjs --what full --aspect 2 --fit 1.14 # wide, framed for a 1.14 card
    node build.mjs --only push-up --frames 12       # frames of the movement, start to end
    node build.mjs --missing                        # skip what is already there
    node build.mjs --approved                       # only the ones a lifter has signed off, plus the equipment pictures
    python3 sheet.py dist review.png 200            # contact sheet to look at (needs Pillow)

Every run prints `check` lines: a hand or foot that cannot reach, or a body part under the floor. Fix those, then look at the picture. The checks do not judge whether the lift is right; a person who lifts has to.

Time on one core: about 5 s for a 512 px picture, 1 to 2 s for a small one.

## Files it writes

| File | What |
|---|---|
| `<id>-start.webp` | where the rep begins (a deadlift on the floor, a squat standing) |
| `<id>-end.webp` | the far end of the rep. Absent for holds (`still`) |
| `<id>-thumb.webp` | the more telling of the two, framed on its own for 56 pt tiles |
| `manifest.json` | id, name, poses, main and secondary muscles |

Start and end share one camera and one frame, so they can be swapped or cross-faded without a jump. The background is clear. One picture serves light and dark.

## Pose files: `poses/<family>.json`

An object of `id: exercise`. Metres and degrees. `y` is up, the floor is 0, the figure faces `+z`, its left hand side is `+x`. It stands 1.78 m tall.

    "dumbbell-curl": {
      "name": "Dumbbell Curl",
      "extends": "barbell-curl",              // start from another exercise, change only what differs
      "muscles": { "main": ["biceps"], "also": ["forearms"] },
      "camera": { "yaw": 38, "pitch": 6 },    // yaw 0 = from the front, 90 = from its left, 180 = from behind
      "thumb": "end",                         // which pose the small picture shows
      "thumbCrop": [0, 0.4, 0, 0],            // trim left, bottom, right, top
      "held": { "type": "dumbbell" },         // sits in the hands
      "kit": [ ... ],                         // things that stay put
      "start": { pose }, "end": { only what changes }
    }

(Comments are for this page; the files are plain JSON.) `still: true` = one pose. `only: "L"` = tint the left side only.

### A pose

| Key | Meaning |
|---|---|
| `pelvis.p`, `pelvis.r` | hip centre; `[pitch, yaw, roll]`. Pitch 0 upright, 90 face down, -90 on the back |
| `spine.low`, `spine.up`, `head` | extra bend at the waist, ribs and neck, same three angles |
| `hands.at` | middle of the left grip; the right is its mirror. `handL` / `handR` set one side |
| `hands.axis` | direction the bar or handle runs through the fist |
| `hands.elbow` | the way the elbow points |
| `hands.flat`, `hands.point` | open hand: which way its back faces, and its fingers |
| `hands.on` | `"chest"` or `"pelvis"`: `at` is measured from there (a bar on the back) |
| `feet.at` | floor under the ankle; or `feet.ankle` for a foot off the floor |
| `feet.toe`, `feet.up`, `feet.knee` | toe direction, sole-to-ankle direction, the way the knee points |
| `kit` | equipment that moves with this pose |

Arms and legs are solved from hands and feet, so a pose is about 10 numbers. Standing hips are at 0.93, standing shoulders at 1.43, an arm is 0.63 long, a leg 0.85.

### Kit

`barbell`, `dumbbell`, `bench` (`back` = angle), `column` (cable stack, `y` = pulley height), `cable`, `rack`, `latbar`, `mat`, and plain `tube`, `cyl`, `box`. Points may be `"hands"`, `"L"`, `"R"`, `"ankles"`, `"aL"`, `"aR"`, with an offset: `"L+0,.1,0"`. `on: "pelvis"` fixes a piece to the body. `fit: true` keeps it inside the frame.

### Muscles

`chest front-delts side-delts rear-delts traps upper-back lats lower-back biceps triceps forearms abs obliques hip-flexors glutes abductors adductors quads hamstrings calves shins neck`

Main is the red from the app (`#C23A2C` before light), secondary a lighter tint of it. The colours are in `INK` in `lib/scene.mjs`.

## Adding one

1. Find the nearest exercise and `extends` it.
2. `node build.mjs --only <id> --size 256 --out /tmp/look` and look at it. Fix the `check` lines.
3. Look again at 56 px. If the muscle is not visible, turn the camera, not the body.
4. Have someone who does the lift say it is right, then set `"approved": true`.
