# Run map: recording a run, walk, hike or ride on Telic's own map

**Settled on December 29. If this file differs from [PRD.md](../PRD.md) or [joined.md](joined.md), they win.**

- Release 1.2. Until then a run is a session with a clock, effort and a typed distance.
- Running costs were removed from this copy.
- The map styles, sprites, glyphs and their build scripts are in the design workspace and not in this repository yet.

Checked December 29, 2026. "Read" means read at the source that day. "Not built" means nobody has compiled it yet.

**Release:** live run maps are planned for after Release 1. Build this behind a flag. Nothing here blocks Release 1.

## 1. Purpose

Record an outdoor session on the phone and draw it on a map that looks like Telic. The route is the loud part. Everything else stays quiet.

**The style, "Blocks".** The ground is one tone and the streets are cut out of it in the paper colour. Water has fine ruled lines, parks and woods are stippled. The route is ink. After the session the line swells where you were quicker, like a printer's swelled rule, so pace needs no colours.

Rejected: **Contours** (needs elevation tiles, and flat towns look empty). **Thin line streets** (the streets compete with the route).

## 2. Screens and states

One file, `Run.dc.html`. Boards open it in one state. Props: `start`, `sport` (run, walk, hike, ride), `theme`, `size`, `units`, `gps`, `plan`.

| State | Board | What it shows |
|---|---|---|
| Ready | `Run`, `Run-Dark` | Title, GPS line, past sessions with a small drawing of each route, Start |
| Pick activity | tap the title on `Run` | Run, Walk, Hike, Ride, an Indoors switch (run and walk), Settings |
| Location off | `Run-No-Location` | "Location is off, so no map." and Turn on. Start still works, distance from steps |
| Apple's location prompt | tap Turn on | Stand-in for the system alert |
| Finding GPS | `gps="finding"` | Pulsing arrow; Start is never blocked |
| Live | `Run-Live`, `-Dark`, `-Large`, `Run-Walk` | Map, one big number, two small, split bar, Pause |
| Split lands | `Run-Split` | Numbered disc drops on the map, one haptic, spoken line |
| Paused, auto-paused | `Run-Paused`, `Run-Auto` | Numbers go quiet, map stays |
| Weak GPS | `Run-Weak` | Hollow dot, accuracy ring, dashed line, "Weak GPS. Using your steps." |
| No signal, no tiles | `Run-Offline` | Route on plain paper, "No signal. Still recording." No map credit, since no map |
| Indoors | `Run-Indoor` | No map |
| Done | `Run-Done`, `-Dark`, `Run-Done-First`, `Run-Ride` | Map on top, title, three numbers, splits |
| From the watch | `Run-Watch` | Same, with Back in place of Done |
| Whole map | `Run-Map`, `Run-Hike` | Full screen, thickness key, strip to drag along |
| Share | `Run-Share` | The picture, two colours, Hide start and end, Share |
| First route | Done on `Run-Done-First` | "Back up your routes?" once |

Loading: tiles fade in over 300 ms on top of the plain route. Empty: no past sessions hides the list. Tile error: same as no signal, without a message if the rest of the network works. Large text: map gets shorter, numbers stack. Reduce Motion: no slides.

## 3. Interactions

- Tap a small number: it becomes the big one. Saved per activity.
- Live map: drag, pinch, double tap. A round button appears to come back. The view then follows again.
- Live framing: fits the route so far, never closer than 620 m across.
- Done: tap a split row, that part stays ink and the rest goes pale. Tap again to clear. Tap the map to open it.
- Whole map: drag the strip. A dot moves on the route and the three numbers follow it. Run and walk draw pace; hike and ride draw elevation.
- Share opens the iOS share sheet with a real PNG. The in-app sheet on the board stands in for Apple's.
- VoiceOver: the map is hidden from it. Splits, the strip (a slider) and the numbers carry the same facts.

**Big number:** run and ride lead with pace and speed. Walk and hike lead with distance.
**Splits:** every mile or km. Rides every 5.

## 4. The stack

| Part | Pick | Version read | Licence |
|---|---|---|---|
| App | Expo 58, React Native, React | 58.1.5, 0.88.2, 19.3.0 | MIT |
| Map view | `@maplibre/maplibre-react-native` | 11.5.2 (Dec 1, 2026) | MIT |
| Map engine on iOS | MapLibre Native, set by the package | 6.31.0 | BSD |
| Tiles | Protomaps basemap v4, one PMTiles file | daily build 4.15.2 | data ODbL, code BSD-3 |
| Tile host | Cloudflare R2 behind a Worker | - | paid |
| Style | `style-light.json`, `style-dark.json` | in this folder | ours |
| Letters | Figtree as map glyphs, `map/fonts` | in this folder | SIL OFL |
| Apple Health reads | `@kingstinct/react-native-healthkit` | 16.2.0, already in the app | MIT |
| Recorder | our own Expo module, Swift | to write | ours |
| Picture | MapLibre static image, then `react-native-view-shot` | 6.1.1 for SDK 58 | MIT |
| Share sheet | `expo-sharing` | ~58.0.25 | MIT |

**Do they fit?** MapLibre RN asks for React Native 0.80 or later, Expo 54 or later, React 19.1 or later, and the new architecture. All true here. It cannot run in Expo Go. **Not built:** nobody has compiled it with SDK 58 and Xcode 27 yet. SDK 58 moved iOS to the scene life cycle, so make that build the first task.

Sources: [package](https://www.npmjs.com/package/@maplibre/maplibre-react-native), [setup](https://maplibre.org/maplibre-react-native/docs/setup/getting-started), [Expo setup](https://maplibre.org/maplibre-react-native/docs/setup/expo), [SDK 58 notes](https://expo.dev/changelog/sdk-58).

### Why not the others
- **OpenFreeMap:** free, commercial use allowed, no view limits, but no promise it stays up and it can stop without notice ([terms](https://openfreemap.org/tos/)). Its tiles use another layer layout, so our style would need rewriting. Not a drop-in backup.
- **OpenStreetMap's own tiles:** best effort, no offline downloads, paid apps can lose access at any time ([policy](https://operations.osmfoundation.org/policies/vector/)).
- **Apple Maps:** cannot be restyled like this.

## 5. Tiles on Cloudflare

1. Copy a daily build from `maps.protomaps.com/builds` to R2 with rclone. Protomaps asks people not to link to its own copy ([downloads](https://docs.protomaps.com/basemaps/downloads)). The Dec 29 file is 140.6 GB; their page still says 120.
2. Put the PMTiles Worker in front, on our own domain. Caching does not work on `workers.dev` ([guide](https://docs.protomaps.com/deploy/cloudflare)).
3. Serve `/planet.json` (TileJSON), `/planet/{z}/{x}/{y}.mvt`, `/fonts/...`, `/sprites/...`. Turn on [Workers caching](https://developers.cloudflare.com/workers/cache/).
4. New file every three months under a new name, then switch the TileJSON. Never change it in place.

Use the TileJSON address in the app, not `pmtiles://`. MapLibre Native reads PMTiles since iOS 6.10, but offline packs with it are not confirmed.

`maps.telic.app` in the style files is a **placeholder**. Replace it with `maps.telicapp.com` in three places per file: sprite, glyphs, tile source. The build script has one constant, `HOST`.

### Credit
Every map and every shared picture shows "© OpenStreetMap", as text, in a corner. On the full map it opens openstreetmap.org/copyright. Settings, About lists OpenStreetMap (ODbL), Protomaps and MapLibre. OSM allows the credit to fold after five seconds; we keep it. [OSM rules](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines), [Protomaps rules](https://github.com/protomaps/basemaps#licensing-and-attribution-guidelines).
Do not snap saved routes to OSM roads. That would tie user data to OSM's licence for no gain.

## 6. The style files

`style-light.json` and `style-dark.json`: complete, MapLibre style v8, 32 layers. Both pass the official validator, and both were drawn in a browser on real OpenStreetMap tiles of one city (`shots/style-on-real-osm-tiles.png`). **Not tested** in MapLibre Native on an iPhone.

- Rebuild with `map/build_style.py`. Sprites in `map/sprites` (1x, 2x, 3x), glyphs in `map/fonts` (made by `map/build_glyphs.js`, Latin only; add ranges for other scripts).
- Colours come from the app's paper and ink. Put them in `src/ui/tokens.ts` and generate the styles from there.
- Layers marked `telic:route` draw the route. For live and done, remove them from the style and mount them as `<Layer>` under a `<GeoJSONSource>`, so the style is not reloaded each second. For the picture, leave them in and put the route in the `route` source.

Route features, all in one collection, told apart by `part`:

| `part` | Shape | Other fields |
|---|---|---|
| `line` | piece of route | `w`, width in px, 2.8 to 7.7 |
| `quiet` | piece outside the chosen split | `w` = 5 |
| `guess` | piece from steps | - |
| `guard` | the whole route | invisible, keeps names off it |
| `start`, `end` | point | - |
| `split` | point | `n`, the number |

Swelling: smooth speed over 30 s, clamp to the 4th and 96th percentile, split into 8 steps, one feature each time the step changes. Live uses one width, 5.

## 7. Recording

### Why our own module
- The classic `expo-location` background call never opens a `CLBackgroundActivitySession` and also starts significant-change tracking. A developer traced 2 to 5 minute gaps to the missing session and to heavy screen updates in the background ([thread](https://developer.apple.com/forums/thread/844579); no reply from Apple there).
- `expo-location/next` does open one, but it is labelled beta and asks for Always access on iOS 18 and later in its background path (read in the 58.0.24 source).
- The Health library can save a workout and a route after the fact, but has no live session, no pause events and no route speed accuracy.

Write `modules/telic-recorder` (Swift, Expo Modules). It owns location, steps, height and the Health session, and writes points to its own file before telling JavaScript.

### iOS rules
- Ask for **When In Use** only, at the first Start or on Turn on. A when-in-use app may keep receiving updates while a [background activity session](https://developer.apple.com/documentation/corelocation/clbackgroundactivitysession-3mzv3) is open. Never ask for Always.
- Start in the foreground. Open the session first, then location. Close it at Finish or Discard.
- `UIBackgroundModes`: `location`. App Review 2.5.4 allows it for this purpose only.
- Purpose text: "Telic draws your route and measures distance while a session is running."
- Precise off: ask once for full accuracy for this session. If refused, treat as location off.
- If iOS ends the app, start the services again at launch and recover the Health session. Points already on disk are kept.
- Declare location in the App Store privacy labels once routes can be backed up.

### Location settings
`CLLocationUpdate.liveUpdates`, `.fitness` for run, walk and hike, `.otherNavigation` for rides. One fix a second. Never let iOS pause updates itself.

### Cleaning the points
1. Drop a fix that is older than 10 s, out of order, or worse than 50 m. Apple says the same limit for Health routes.
2. Drop a jump faster than 12 m/s running, 4 walking or hiking, 30 riding.
3. Smooth with a constant-speed Kalman filter on a flat local grid, weighted by the fix's own accuracy.
4. Keep raw and smoothed. Distance and drawing use smoothed.

### Distance
- Add the straight line between smoothed points when accuracy is 30 m or better and the step is over 2 m.
- **Weak GPS:** no fix of 30 m or better for 10 s. Run, walk and hike switch to `CMPedometer` distance; that piece is saved as a guess and drawn dashed. Rides join the ends with a straight line, also dashed.
- Come back after 3 good fixes in a row.
- Show distance cut to two decimals, never rounded up.

### Pace, speed, climb
- Run and walk: time so far in this split divided by distance in it. "--:--" under 1% of a split.
- Ride: median speed of the last 10 s.
- Climb: `CMAltimeter`, counting a rise only after 3 m (10 ft).

### Auto-pause
| | Pause when | Resume when | Default |
|---|---|---|---|
| Run | motion stops and no steps for 3 s | 3 steps | on |
| Walk | under 0.5 m/s and no steps for 8 s | 3 steps | on |
| Hike | same, 20 s | 3 steps | off |
| Ride | under 1 m/s for 10 s | 2 fixes over 1.5 m/s | on |

These numbers are ours, to tune outside. Strava also uses motion for runs and 10 s without movement for rides ([article](https://medium.com/strava-engineering/improving-auto-pause-for-everyone-13f253c66f9e)). A pause by hand never ends by itself.

### Splits
Find the exact crossing between two points. Show whole seconds that always add up to the total. A last piece under 0.005 of a split is dropped. "Faster than" compares with the latest session of the same activity within 10% of the distance.

### Battery
- Target, not measured: under 8% an hour on an iPhone two years old, screen off. Test before release.
- Screen off: stop drawing the map, send JavaScript one update every 5 s, keep saving each second.
- Map at 30 frames a second while live. No map at all under Low Power Mode if the screen is off.

### Offline
Before Start, with a good fix, fetch tiles for 3 km around at zoom 12 to 15: about 75 tiles, 2 MB, with MapLibre's `OfflineManager`. Keep five places, drop the oldest. Points never need signal.

### Lock Screen and island
A Live Activity cannot hold a map view. Show time, distance and the big number, and optionally the route as a plain vector path.

## 8. Apple Health

- iOS 26 and later: `HKWorkoutSession` with `HKLiveWorkoutBuilder`, and the route through the builder's `HKWorkoutRouteBuilder`. Earlier: `HKWorkoutBuilder`.
- Types: `running`, `walking`, `hiking`, `cycling`. `locationType` outdoor or indoor. Write distance (`distanceWalkingRunning` or `distanceCycling`), pause and resume events, a lap event per split, and climb in the metadata.
- Permission needed to write: workouts, workout routes, the two distances.
- Put our session id in `HKMetadataKeySyncIdentifier` so a retry never makes a second one.
- Never write a guessed point into the route. The guessed distance does count in the total.
- Heart rate: the iPhone has no sensor. Show it only from a watch or strap. Otherwise the cell is left out.
- If Health says no: save in Telic and show "Saved in Telic".
- A watch session at the same time wins; ours is hidden, not deleted (existing merge rules).

Sources: [routes](https://developer.apple.com/documentation/healthkit/creating-a-workout-route), [live builder](https://developer.apple.com/documentation/healthkit/hkliveworkoutbuilder), [workouts on iPhone](https://developer.apple.com/videos/play/wwdc2025/322).

## 9. Privacy

- **On anything another person can see**, cut every point within 200 m of the start or the end, wherever in the session it is. Shift each circle's centre by up to 60 m, the same shift every time for the same place, and widen it to match, so the centre is never the front door.
- Round the numbers too: distance to 0.1, time to the minute, pace to 5 s. Exact distance lets someone work out the hidden piece. A 2022 study found homes behind such zones in up to 85% of cases and found rounding the most effective fix ([paper](https://lepoch.at/files/epz-inference-attacks-ccs22.pdf)).
- Under 60 m left after the cut: no map on the picture, numbers only.
- The picture has no location data in its file. Its frame fits the visible route, not the whole one.
- Turning the switch off is for this picture only.
- Crew is off by default for maps. If on, the **server** makes the cut line. Raw points never reach another phone.
- Location never goes to the coach. It gets distance, time, climb and splits.
- Routes ask for backup separately, once, after the first one. A No keeps everything working.

## 10. Data

Follow the shared record rules: id made on the phone, UTC, metric, last edit wins with a version. The session is the common session record; this is its part for moving outdoors.

| Field | Type | Unit, limits |
|---|---|---|
| `sport` | run, walk, hike, ride | |
| `indoor` | boolean | |
| `startedAt`, `endedAt` | time | UTC |
| `movingSec`, `elapsedSec` | integer | s, up to 172,800 |
| `distanceM` | number | m, up to 500,000 |
| `distanceSource` | gps, steps, mixed, typed, watch | |
| `climbM` | number or null | m |
| `avgHr`, `avgCadence` | integer or null | bpm 30 to 240; steps a minute 0 to 300 |
| `splits` | list of `{ lenM, sec }` | up to 500 |
| `pauses` | list of `{ from, to, auto }` | |
| `guesses` | list of `{ fromM, toM }` | |
| `line` | string or null | encoded polyline, 5 decimals, simplified at 3 m, up to 20 KB |
| `trackKey` | string or null | name of the points file |
| `healthId` | string or null | Apple Health uuid |

**Points file** on the phone, one a session: time, latitude, longitude, height, accuracy, speed, flags. About 30 bytes a point, so roughly 100 KB an hour, zipped far smaller. Append only, flushed every 5 s. If backed up it goes to R2 as one file, not to D1.

## 11. Server

| Endpoint | Does |
|---|---|
| `GET maps.<domain>/planet.json`, `/planet/{z}/{x}/{y}.mvt` | Tiles. Public, cached 30 days, 300 requests a minute per address |
| `GET maps.<domain>/fonts/...`, `/sprites/...` | Static, cached a year |
| `PUT /v1/tracks/{id}` | Points file, zipped, 5 MB at most. Only with routes consent. 409 if older |
| `GET /v1/tracks/{id}` | The owner's own file |
| `DELETE /v1/tracks/{id}` | Also runs when the session or the account is deleted |
| `GET /v1/crew/sessions/{id}/line` | Cut and simplified line. 404 when maps are not shared |

Tile logs must not keep the address with the tile: together they say where someone is. Turn off request logging on the tile Worker.

## 12. Acceptance checks

1. **Given** location was never asked, **when** I tap Start, **then** Apple's prompt appears and recording begins whatever I answer.
2. **Given** a run is recording, **when** the phone is locked for 30 minutes, **then** no gap between points is over 5 s with open sky.
3. **Given** a recorded test track of 5,000 m, **when** it is replayed through the filter, **then** distance is within 1%.
4. **Given** no good fix for 10 s, **when** I keep running, **then** distance grows from steps, the line is dashed and the message shows; **when** 3 good fixes come, **then** both stop.
5. **Given** no signal and no saved tiles, **when** I record, **then** the route draws on plain paper and nothing is lost.
6. **Given** I stop at a light with auto-pause on, **when** 3 s pass, **then** the clock stops; **when** I run, **then** it starts, and the stop is not in moving time.
7. **Given** any session, **when** splits show, **then** they add up to the total time to the second.
8. **Given** Done, **when** I tap mile 2, **then** only mile 2 is ink; **when** I tap again, **then** all of it is.
9. **Given** Hide start and end is on, **when** the picture is made, **then** no drawn point is within 200 m of either end, no start or end mark shows, and the numbers are rounded.
10. **Given** Crew maps are on, **when** a friend's phone asks for my line, **then** the reply holds no point within 200 m of either end.
11. **Given** any map or picture with map data, **then** "© OpenStreetMap" is readable on it.
12. **Given** the app is killed mid-run, **when** it opens, **then** the session is still there with points up to 5 s before.
13. **Given** saving to Health is retried, **then** Health has one workout with one route and its pauses.
14. **Given** a ride, **then** speed replaces pace and splits are every 5 miles or km.
15. **Given** I said no to backing up routes, **then** no point and no `line` leaves the phone.
16. **Given** largest text, dark, or Reduce Motion, **then** nothing is cut off and nothing slides.

## 13. Settings it adds

In `Settings-Training#running`, for all four activities:
- **Auto-pause**, on (hike off).
- **Hide start and end when shared**, on. Distance: 200 m, 400 m, 800 m.
- **Crew sees maps**, off.
- In Privacy: **Back up routes**, asked once, changeable. Off deletes the server copies.

## 14. What needs the owner

1. `maps.telicapp.com` in Cloudflare, once the domain is bought.
2. Yes to the map file's storage, a small monthly cost.
3. A walk, a run and a ride outside with a test build. GPS, battery and auto-pause cannot be judged in a simulator.
4. His call: rounding the numbers on shared pictures. My pick is yes.

## 15. Assumptions

- iPhone only, no watch app. Watch sessions come in through Health.
- Miles or km follow the app's units setting.
- Town, streets, routes and numbers on the boards are invented.
- Auto-pause numbers, filter limits, the 8% battery target and the tile count a person are ours and unmeasured.
- Boards were tested in a desktop browser only.

## 16. Build order

1. Dev build with MapLibre on SDK 58, one style, one hard-coded line. Stop here if it will not build.
2. Tile Worker, R2 file, glyphs, sprites.
3. Recorder module with a replay test from saved tracks.
4. Live, paused, done.
5. Health writing.
6. Whole map, picture, privacy cut (pure function, tested first).
7. Backup and Crew line.
