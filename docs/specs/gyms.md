# Gyms: build spec

**Settled on December 29. If this file differs from [PRD.md](../PRD.md) or [joined.md](joined.md), they win.**

- Release 1: places and equipment added by hand. Map search, the shared list and reports come later (X21). Sharing reports starts off.
- The page and its rows are called "Places you train". The picker, the swaps and the plates follow the place.
- Where a place is never leaves the phone.
- The rounding tests are in the design workspace and not in this repository yet. The worked examples below are the same cases.

## Purpose
One page for every place a person trains. Weights, plate loading, exercise swaps and the picker follow the place they are at.

**Picked:** a plain list with "where you are" on top (borrows iOS Wi-Fi settings, saved cities in Weather, MacroFactor gym profiles).
**Rejected:** a map-first page (most people have one to three places; useless with location off).
**Rejected:** swipeable place cards (shows one, hides the rest).

## Release scope

| Release 1 | Later |
|---|---|
| Add by hand (name, kind, pin where I am), home setup | Downloaded gym list, map search, list matching of unknown places |
| Equipment editing, plate counts, rounding, swaps, picker | Reports from other people, sharing settings |
| Here / usual / switcher, matching against saved pins | Travel offer from a listed hotel gym |

In release 1 there is no Overture import and no server endpoint for gyms; Find places near me, Search by name and the sharing row are hidden. This supersedes the "finding places ships in v1" line in `Gym-Rules`. The canvas shows the full design.

## Screens
All UI is `Gym-App.dc.html`. Wrappers: `Gym-Page` / `Gym-Page-Dark` (list), `Gym-One`, `Gym-Add`, `Gym-Arrive`, `Gym-Travel`, `Gym-Which`, `Gym-None`, `Gym-Large`. Older `Gym-App`, `Gym-Taken` still work. Other states are the `start` prop.

| State | `start` | What shows |
|---|---|---|
| Many places | `gyms` | "You're at" card, list (Usual tag), Add a place, Sharing and privacy |
| One place | `one` | Same, one row |
| None | `none`, `empty` | "No places yet": Find places near me, Search by name, Add by hand |
| Location denied | `denied` | "Location is off"; workouts use the usual place |
| Saved place not recognised | `unknown` | "Somewhere new": Add this place / Just today, any gear / Not a gym |
| Travelling | `travel` | Listed place nearby: Use it for this trip / No equipment this trip / Search |
| Two close together | `twoclose` | "Which one are you at?" |
| Add | `newgym` | Search, map with pins, results, Add by hand |
| Add, loading | `loading` | "Getting the list for this area" |
| Add, offline / fetch failed | `offline` | "No connection", Try again, Add by hand |
| Add, denied | `off` | Note with Turn on location; town search |
| By hand | `byhand` | Name, kind (9), Pin it where I am |
| Home setup | `house` | Pick what you own, weights |
| Place page | `gym`, `homegym`, `pool` | I'm here, Make usual, facts, weights, equipment, name and kind, remove |
| Plates, dumbbells, stack, piece | `plates`, `dumbbells`, `edit`, `piece`, `broken`, `new` | Sheets |
| Workout switcher | `which` | "Where are you?" with every place, Any gear, Somewhere else |

- Dark: `theme="dark"` on any state.
- Large text: `size="large"`. The canvas fakes it with a 1.2 zoom; in the app use Dynamic Type: equipment grid 3 to 2 columns, kind grid 4 to 2.
- Errors: a failed list fetch shows the offline state with cached cells still usable; a failed report send is queued and retried, with no error shown; a duplicate name opens the existing place.

## Interactions
- Tap the "You're at" card or a row: open that place. Back returns to the list.
- "I'm here" and "Make usual" are toggles (tap again to undo). One usual place at most. The first saved place becomes usual; a visiting place never does.
- Workout header: the place name opens the switcher; "What's here" opens the place page. Switching redraws every weight as the nearest loadable one. Logged sets never change.
- A lift whose equipment is absent or gone at the current place shows "No X here" with Swap. Swaps offer only pieces marked here or likely.
- Remove asks first. Logged sets stay; the place, its gear and pin are deleted from the phone.
- Adding: a listed result creates the place with a likely list for its kind; "Done" confirms the guess. A result already saved opens it.
- Home: never shared, never listed.
- Plate counts: each size is None, 1 to 8 pairs, or Plenty. Tapping the disc toggles None and Plenty.
- "Marked in lb / kg" is per place and converts its stacks. History is not rewritten.

### Deciding where you are
Run when the app comes to the foreground and when a workout starts. Foreground "While Using" location only, one fix, no geofences, no background.
1. Permission denied, restricted or reduced accuracy: state `denied`; use the usual place.
2. Fix accuracy worse than 100 m: keep the last answer.
3. Saved pins within 150 m: one gives `at`; two or more give `two` unless the person picked between that pair before (then use the pick).
4. None within 150 m, a listed gym-like place within 150 m: `away` if every saved pin is over 50 km off, else `unknown`.
5. Nothing listed either: say nothing; use the usual place.
`unknown` appears only on the Gyms page or at workout start. "Not a gym" stores that spot (150 m) and never asks again. A manual pick lasts until the next workout start that is over 4 hours later.
The 150 m, 50 km and 4 hour values are starting points to tune on real phones.

### What a workout reads
`hereId`, else `usualPlaceId`, else no place. `any` means no place: 45 lb bar, plates 45 35 25 10 5 2.5 (plenty), dumbbells every 5 lb, stacks 10 lb, every exercise offered.

## Data
On the phone (SQLite). Times are ISO 8601; weights are numbers with a unit.

| Table | Fields |
|---|---|
| `place` | id uuid; name text 1..40; kind `gym,home,work,hotel,park,pool,wall,track,court`; list_id text null (Overture id); lat, lon real null; town text null; unit `lb,kg`; usual bool; visiting bool; expires_on date null (visiting: 14 days); facts json (`len`: `25yd,25m,50m`; `lap`: `200m,400m`; `grade`: `v,font`); created_at |
| `bar` | place_id; type `barbell,trap,ez`; weight 0..100 (0 = none); source; confirmed bool |
| `plate` | place_id; unit; size; pairs int 1..8 or null (plenty). A missing row means none |
| `dumbbell_set` | place_id; top (lb 5..200, kg 2..100); step (lb 2.5,5,10; kg 1,2,2.5); missing json numbers; confirmed |
| `piece` | place_id; kind (fixed catalogue); state `guess,known,broken,off`; count int; stack_max; stack_each; addons json; empty_weight 0..200; brand text null; source; trust; updated_at |
| `spot_plates` | place_id; spot (`bench,rack,press,belt,m-<lift>`); unit; sizes json |
| `last_weight` | place_id; exercise_id; machine_id null; weight; unit; reps; at |
| `report_out` | place list_id; piece kind; action; day; reporter_key; sent_at null |
| `ignored_spot` | lat, lon; created_at |
| `pair_choice` | place_a, place_b, chosen |

Limits: 50 places; 80 pieces per place.

**Source** (who says so): `guess` (likely list for the kind), `you`, `logged` (a set was logged on it), `crowd` (other people's reports), `list` (Overture, names and coordinates only).
**Trust**, strongest first: your own logged set, your own mark, crowd at threshold, one crowd report (shown as "1 says broken", does not change the plan), guess (dashed tile, used for planning until denied).
Report thresholds and expiry are in `Gym-Rules.dc.html`: broken 2 people, new 2, gone 3, user-added gym 3; broken expires after 14 days with nobody agreeing; a logged set clears it.

**Likely lists:** gym: the 15 in the prototype; home: nothing until picked; work: dumbbells, adjustable bench, cable tower, treadmill, bike; hotel: dumbbells (to 50 lb), bench, treadmill, bike; park: pull-up bar, dip bars; pool: lanes, kickboards; wall: bouldering, ropes, fingerboard; track: track; court: none.

## Where the data comes from
Read `Gym-Data.dc.html` and `Gym-Research.dc.html`. Counts there were taken Dec 24, 2026 and not re-counted here.

| Source | Use | Licence and limits | Cost |
|---|---|---|---|
| [Overture Maps places](https://docs.overturemaps.org/guides/places) | The US list | CDLA Permissive 2.0, Apache 2.0 (Foursquare part), CC0 (AllThePlaces); no OpenStreetMap data in places. Monthly releases | Free |
| [Overture attribution](https://docs.overturemaps.org/attribution/) | You > About | Name providers as "Data from ..."; include Foursquare's copyright line and NOTICE | Free |
| Apple MapKit (via `react-native-maps` or `expo-maps`; pick at build) | Draw the map only | [Developer agreement, Attachment 6](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/): 2.2 no derived database, 2.5 no storing map data beyond temporary caching | No fee inside an iOS app |
| [expo-location](https://docs.expo.dev/versions/latest/sdk/location/) | One foreground fix | MIT; reduced accuracy is reported by iOS | Free |
| Equipment data | People using Telic | No source found with US gym equipment (Gym-Data) | Free |

Rules that follow:
- Never save an Apple search result, geocode or coordinate. Search Telic's own list. Pins are Overture coordinates or the phone's own fix.
- Do not use MKLocalSearch to fill the list. Google Places is not used (price and storage terms in Gym-Data).
- Gym count, from Gym-Data: 90,900 likely US gyms after confidence >= 0.8 and merging. **Parks, pools, climbing walls, tracks and courts were not counted**; check their coverage when building the import.
- Import: filter by `taxonomy` / `basic_category` (the old `categories` field was removed in the September 2026 release), drop closed status and confidence < 0.8, merge same-name points within 100 m. Test on 45 random rows per kind and record the junk rate.

## Location privacy
- Coordinates of the person, their saved pins, home, work and hotel places stay on the phone and out of analytics, logs and crash reports.
- The list is downloaded per geohash-4 cell (about 39 x 20 km) plus neighbours as needed. The server learns a wide area, not a position. Matching is on the phone.
- With location off, a typed town is looked up in a bundled town-to-cell table, then that cell is fetched. No search text is sent.
- Reports carry the list place id, piece, action, day and a random key per place. No account id, time of day, weights or IP address stored with them.
- The coach may see place labels only, and only if `coach.see.places` is on (off by default). Location permission is asked when first needed, on its own.
- Sync (last edit wins per record, versioned) includes places without lat/lon. Listed places recover coordinates from `list_id`; hand-pinned ones ask to be pinned again.
- Purpose string: "Telic checks where you are while you use it, to find your gym on a list this phone already has."

## Server endpoints
| Method and path | In | Out | Limits |
|---|---|---|---|
| `GET /v1/places/{geohash4}` | none | `[{id,name,kind,lat,lon,town}]`, static from R2, ETag, max-age 7 days | 60/min per IP |
| `GET /v1/places/{geohash4}/reports` | none | `[{placeId,piece,action,count,lastDay,status}]` | 60/min per IP |
| `POST /v1/reports` | `{placeId,piece,action:broken,works,new,gone,here,day,reporterKey}` | 204 | 20/day per key; one say per key, place, piece |
| `DELETE /v1/reports` | `{reporterKeys:[]}` | 204 | 5/day |
| `POST /v1/reports/flag` | `{placeId,piece}` | 204 | 10/day per IP |
| `POST /v1/places/suggest` | `{name,lat,lon,reporterKey}`, kind gym only, sharing on | 202; listed after 3 keys within 100 m | 3/day per key; word filter |

Auth: app attestation (Apple App Attest) on writes. Server D1 tables: `report`, `report_state`, `flag`, `suggested_place`. All of these are after release 1 (see Release scope).

## Weight rounding
Every suggested, shown or prefilled weight is one the place can make. Nearest wins; a tie goes lighter. Logged numbers are never re-rounded.
- Barbell, trap, EZ: `bar + 2 x (nearest side total from the plates, respecting pairs)`.
- Plate-loaded machine or sled: `empty_weight + 2 x side`.
- Belt: nearest total from the plates.
- Dumbbells: nearest existing pair (range, step, missing).
- Stack: `n x each` (n >= 1), optionally plus one add-on smaller than a plate, not above the top.
- No plates: the bar alone. Unit differs from history: convert with 1 lb = 0.45359237 kg, then round.
- A spot override (this bench, this rack) beats the place's plates.
This is nearest, as `One-Workout`'s `nearestLoadable` does; the older `weights.ts` floors, so change it.

Worked examples (all pass in the prototype):

| Asked | Equipment | Result |
|---|---|---|
| 207.5 | 45 bar, plates to 2.5 | 205 (tie, lighter) |
| 209 | same | 210 |
| 30 | same | 45 |
| 405 | home: 45x2, 25x1, 10x2, 5x2, 2.5x1 pairs | 340 (the most) |
| 205 lb | kg place: 20 bar, plates to 1.25 | 92.5 kg |
| 65 | dumbbells with no 65 | 60 |
| 164 | 10 lb stack to 250 | 160 |
| 163 | same with a 2.5 add-on | 162.5 |
| 400 | same, no add-on | 250 |
| 36 | belt | 35 |

Also test: sizes with 1.25; 200 plate-count combinations finish under 16 ms; property test that every result is in the reachable set and no reachable value is closer.

## Picker and workout contract
- `loadable(weight, exercise, placeGear)` is the only rounding path.
- `available(exercise, place)` is true if every required piece is `known` or `guess`, or there is no place.
- Picker: hide unavailable by default with a "Show all" filter; rank `known` above `guess`; say "Not at {place}" on hidden ones when searched by name.
- The workout's gear sheets name the place and link to `Gym-One`.

## Entry points
You > "Gyms" (or via Settings hub), Settings > Training > "Gyms", Settings > Lifting row, the workout's place name and "What's here", the gear sheet link (patch). See [gyms.md](gyms.md), Picker and workout contract.

## Settings
| Key | Where | Default |
|---|---|---|
| `gyms.sharing` | Places > Sharing, after Release 1 | off |
| `gyms.notifyChanges` | Places > Sharing, after Release 1 | on |
| `gyms.usualPlaceId` | place page | first place |
| `units.weight` | general (settings lane) | account default for new places |

## Acceptance checks
1. Given no places, when the Gyms page opens, then Find, Search and Add by hand show and workouts assume any gear.
2. Given location is denied, when a workout starts, then the usual place is used and can be changed from the header.
3. Given two saved pins within 150 m and no earlier choice, when a workout starts there, then "Which one" is asked once and remembered.
4. Given no saved pin within 50 km and a listed hotel gym within 150 m, then "Use it for this trip" creates a visiting place that is not usual and expires in 14 days.
5. Given an unsaved spot, when "Not a gym" is chosen, then it is not asked there again.
6. Given home has no seated cable row, when the person switches to Home mid-workout, then "No seated cable row here" and Swap show, and only swaps available at home are offered.
7. Given home plate counts allow 340 at most, when 405 is asked, then 340 is shown.
8. Given a place marked in kg, when its workout opens, then plates and weights are in kg and earlier lb history is unchanged.
9. Given the current place is removed, then logged sets remain and the next workout uses the usual place.
10. Given a home, work or hotel place, then no request ever contains its name or coordinates.
11. Given one "broken" report from someone else, then the plan is unchanged; given two, the lift offers a swap.
12. Given airplane mode, then saved places, gear and rounding work fully.

## What needs the owner
Nothing for Release 1. Before the shared list: the Overture credits in About.

## Assumptions and limits of the prototype
- Tested in desktop Chrome only. No phone, real map, real location or VoiceOver.
- The map is a drawn stand-in. Places, distances and reports are invented.
- Changes do not persist between boards.
- The full workout (`One-Workout`) still uses its own gear until wired to the contract above; `Gym-App`'s small workout screen shows the behaviour.
- `Machine-*` files are unchanged: machine history stays keyed by place and machine.
- The canvas title "Gyms" becomes "Places you train": it also holds pools, walls, tracks and courts.
