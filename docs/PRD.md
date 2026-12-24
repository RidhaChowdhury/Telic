# Telic: product requirements (v1)

Status: draft, December 17, 2026. Owner: Ridha. Everything here was decided on the December 16 planning call unless it is marked **open**.

## 1. What Telic is

Telic is one iPhone app for your body: recovery, food and training in one place, built on your own health data. It is a coach, not just a tracker. Each morning it tells you what to do today (how hard to train, how much to eat) and why, then gets out of the way while you log.

**Name.** "Telic" means directed toward a goal (from the Greek *telos*, end or purpose). The app exists to move you toward a goal you pick, at the pace you pick. The App Store listing may need a second word (for example "Telic Coach") if the bare name is taken. **Open:** trademark check is still running.

## 2. Principles

1. **Prescriptive, at your intensity.** Telic sets targets and pushes you toward your goal at the intensity you choose. You can always set or override any target.
2. **Earned autonomy.** Early on the coach asks before it decides (for example, after a missed workout: push harder or adjust the plan?) and remembers the answer. As it learns your preferences it prescribes more and asks less. You can always override.
3. **Holistic.** Recovery, food and training are read together. A short night changes the training call; a hard session changes the food target.
4. **General and unopinionated loggers.** The loggers do not force a program, a diet style or a training split. They record what you did, fast.
5. **Native first, import everything.** Every domain can be tracked inside Telic or imported through Apple Health. Native tracking is the better experience; importing keeps people who already use other apps.
6. **Out of the way.** Logging food takes seconds. The morning check takes ten. The workout screen is usable with sweaty hands for an hour.
7. **Kind, honest, checkable.** Every call shows the numbers behind it. No shaming language, ever.

## 3. Who it is for

Telic has to scale from a complete beginner to an experienced athlete with the same app and the same coach.

| Persona | Who | What they need from Telic |
|---|---|---|
| Experienced lifter / hybrid athlete | Lifts heavy and runs; knows their numbers | A fast workout companion with last session's numbers, a recovery-aware training call, protein and calorie targets that match training load. Running goals (for example a time target for a 5K) alongside lifting. |
| Amateur lifter, still learning | Lifts similar weights but with less experience | The most coaching: what to do today, when to push and when to back off, progression prompts, clear explanations. |
| Wellness beginner | Focused on health and lifestyle more than performance | Steps, sleep, water and simple habits, plus calorie logging. The coach pushes gently, at the user's own pace, toward a body goal such as weight loss. |

## 4. v1 scope

iPhone only (iOS). Social is **not** in v1.

### 4.1 Home: the Daily Call

The home screen opens on **one card that says what to do today**:

- **Training call:** Push, Maintain or Recover, with the session that fits (for example "Heavy lift" or "Easy 30-minute run" or "20 minutes of mobility").
- **Food target:** calories and protein for the day, adjusted for the goal and the day's training.
- **Reasons:** the two or three inputs that drove the call (HRV vs baseline, resting HR, sleep vs target, training load), each with its number.

Under it sits a **contextual second card** that changes with the moment:

| Moment | Second card |
|---|---|
| Morning, or opened from the morning notification | **Recovery glance**: score, band, last night's sleep, how you feel (one tap) |
| Near your usual workout time, arriving at the gym, or opened from the workout notification | **Today's workout**: one tap starts the session the call prescribed |
| A workout is in progress | **Resume workout** |
| Any other time | **Food so far**: calories and protein left, with the log button |

Below the cards: today's timeline (meals, workouts, imported activity) and a single row of log buttons (Food, Workout).

"Usual workout time" is inferred from the median start time of recent workouts and can be set in Settings. Gym arrival uses a location geofence the user sets up (see 4.6).

### 4.2 Recovery logger (the ten-second morning glance)

- Recovery score 0-100 and band from overnight HRV, resting heart rate and sleep vs target, compared with the user's own 30-day baseline. Scoring is documented in [scoring.md](scoring.md) and stays as built.
- Partial scores when an input is missing (for example a Fitbit night with no HRV), clearly labelled.
- One tap for subjective feel (1-5), stored with the day and shown in trends.
- Steps, sleep and water are tracked here for the wellness persona. Water is a manual counter in v1.

### 4.3 Food logger

Logging must be quick and out of the way but still powerful.

- **Search** a food database (v1: Open Food Facts; free, no API key).
- **Barcode scan** with the camera.
- **Recent meals and foods** one tap away, ranked by recency and frequency.
- **Quick add**: calories and protein typed directly.
- Servings and quantity with a per-100 g base where the database gives it.
- Daily totals: calories, protein, carbs, fat, against the day's target.
- Imported nutrition (for example from MacroFactor through Apple Health) shows as a daily total.

**Roadmap, high priority:** AI photo logging and AI voice logging, added aggressively and soon after v1 (Pro).

### 4.4 Workout companion

The logger used the longest: about an hour, phone in hand. It covers the whole session for three kinds of training.

- **Lifting:** add exercises, log sets (weight x reps), prefilled from the last time you did that exercise, a rest timer that starts when a set is ticked, and session totals (volume, sets).
- **Running:** session timer, distance and time entry, pace. GPS tracking is out of v1; runs recorded on a watch or in Strava import through Apple Health.
- **Mobility:** stretching routines and yoga, as a guided list of holds with a timer per step.
- **Repeat last session** and start-from-prescription (the session the Daily Call suggested).
- Weight unit is a setting (lb or kg).

### 4.5 Imports through Apple Health

Apple Health is the hub. Telic reads (v1 is read-only):

- HRV (SDNN), resting heart rate, sleep stages, steps (recovery)
- Workouts with type, duration, energy and distance (training)
- Body mass (goal tracking)
- Dietary energy and protein (food totals from other apps)

What other apps provide, as checked on December 17, 2026:

| Source | What reaches Apple Health | Consequence |
|---|---|---|
| Strength apps (including MacroFactor Workouts) | Workout summary only: type, time, energy, heart rate. HealthKit has no data type for sets, reps or weight (found none in Apple's docs, including the iOS 27 workout update; inferred from absence, not an Apple statement). MacroFactor documents only "training-related data". | Imported lifts appear as summaries. **The native logger is the only source of full set data.** |
| Strava | With "Send to Health" on: runs with type, distance, time, calories and route. Routes from Garmin or Zwift recordings do not pass through. | Runs import well. |
| MacroFactor nutrition | Exports nutrition to Apple Health. | Imported as daily calorie and protein totals. |
| Fitbit via Google Health app | Resting HR, sleep, steps, workouts. **Not HRV.** | HRV comes from the direct Google Health connection; without it, Fitbit-only nights score as partial. See [google-health.md](google-health.md). |

Duplicate handling: a workout logged natively and also read back from Apple Health counts once (same type, start within 2 minutes; see `src/data/merge.ts`).

### 4.6 The coach

Holistic and prescriptive across all three areas, at the user's chosen intensity.

- **Intensity setting:** Gentle, Steady or Push. Changes the pace of body-goal targets and how often the plan steps up.
- **Goals:** lose, maintain or gain weight, with an optional target weight; training focus (lifting, running, both, general health).
- **Food targets:** estimated energy need (Mifflin-St Jeor from the profile, times an activity factor), adjusted for the goal and pace. Protein from body weight.
- **Training prescription:** from the recovery band, recent training (what was done the last few days) and the user's focus.
- **Learning preferences:** when something happens that the coach has no rule for yet (a skipped workout, a missed target), it asks one question with two answers, stores the answer, and uses it from then on. Settings lists every learned preference and lets the user change it.

**Guardrails for weight-loss coaching** (non-negotiable, all intensities):

- A minimum daily calorie floor: never prescribe below 1,500 kcal for men or 1,200 kcal for women, and never below estimated resting energy.
- A gentle maximum weekly loss rate: default 0.5% of body weight per week; never more than 1% at any intensity.
- No shaming language. No "no excuses", "lazy", "cheat", "bad food", "failed". Missed targets are described as information, not failure.
- No targets for users who say they are under 18 or pregnant. **Open:** whether to ask these in onboarding.

Not medical advice. Telic is a training and lifestyle tool, not a diagnostic device.

### 4.7 Notifications

- **Hard cap: 3 per day.** Default 1-2: the morning card, and a workout or gym-arrival nudge. User-adjustable within the cap.
- The morning notification opens the Recovery glance. The workout notification opens straight into today's workout.
- Gym arrival uses a geofence on a location the user saves. Location is optional and asked for only when the user turns on the gym nudge.

## 5. Tiers and pricing

| | Free | Pro |
|---|---|---|
| Recovery, food and workout loggers | Yes | Yes |
| Apple Health import | Yes | Yes |
| Daily recovery card (Push / Maintain / Recover) | Yes | Yes |
| Prescriptive daily plan (today's session, food targets that follow training) | | Yes |
| Coach chat (ask why a target changed, ask for a swap) | | Yes, capped at 75 messages a week |
| AI photo and voice food logging | | Yes (when shipped) |
| Full trends | | Yes |

Price: **$9.99 a month or $59.99 a year.** Founding offer: **$39.99 for the first year** for sign-ups by January 31, 2027 (App Store pay-up-front introductory offer). No free trial at launch. Estimated AI cost per Pro user: about $0.90 a month typical, $4.50 at the chat cap (business plan, December 17 estimate).

## 6. Data, privacy and backend

- **Backend from day one.** Accounts, sync of logged entries, and the coach.
- **The coach runs server-side, so health data leaves the phone.** The App Store privacy label, the privacy policy and all marketing copy must say so. The earlier "everything stays on your device" line is retired.
- HealthKit rules: no advertising use, no sale, no sharing with third parties except the model provider that runs the coach, under a no-training agreement. Users can export and delete their data.
- v1 backend: Cloudflare Workers + D1 (SQLite), in `server/`. Anonymous device account in v1; Sign in with Apple before public launch so data follows the user to a new phone.
- Raw HealthKit samples are not uploaded in v1. Only entries the user logs in Telic and the daily summaries the coach needs.

## 7. Out of v1

- **Social.** Deferred until the core app is built. When it comes it is competition-led (challenges, streaks, levels) with opt-in sharing per metric, not a feed.
- **Buddy sessions (backlog, owner's idea, Dec 24, 2026).** Two people sync up and get joint features, in the style of a Spotify Jam: one starts, the other joins, and both phones share one live session. Not designed yet. Open questions: which features are joint (a shared workout and rest timer is the obvious first one), whether it works apart as well as side by side, and what each person can see of the other. It needs accounts and a live connection the server does not have.
- AI photo and voice food logging (next, high priority).
- Coach chat beyond a stub (Pro, next).
- GPS run tracking, Apple Watch app, writing workouts back to Apple Health.
- Android.
- Direct Google Health connection for Fitbit HRV.

## 8. Launch plan and success

From the business plan: submit the paid build Monday January 4, 2027; launch Tuesday January 12; count paying users Friday January 15. Target 15 paying users (floor 10, stretch 30) from about 300 installs.

## 9. Open questions

1. Trademark and App Store name ("Telic" or "Telic Coach").
2. ~~Bundle ID~~ Decided Dec 17, 2026: `com.telic.ios` (permanent once the App Store Connect record exists).
3. Whether onboarding asks age and pregnancy for the guardrails.
4. Which food database for launch if Open Food Facts coverage is thin for US restaurant food (USDA FoodData Central needs a free key).
