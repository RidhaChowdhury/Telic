# Margin recovery score

Code: `src/domain/score.ts`, `baseline.ts`, `metrics.ts`, `sleep.ts`. Tests: `src/domain/__tests__/`.

## Inputs

| Input | Daily value | Compared against | Weight |
|---|---|---|---|
| HRV (SDNN from Apple Health, RMSSD from Google Health) | Geometric mean of readings 20:00-10:00 before the morning | Your median, previous 30 days, log scale | 45% |
| Resting HR | Apple's daily resting HR (yesterday's if today's isn't written yet; a carried value is not counted again in the baseline) | Your median, previous 30 days, lower is better | 25% |
| Sleep | Minutes asleep for the night ending that morning | Your fixed target (default 8h) + 7-night debt | 30% |

## Method

1. **Baseline:** median and MAD (median absolute deviation) of the previous 30 days, not including today. The MAD is multiplied by 1.4826, which puts it on the scale of a standard deviation. Robust statistics so one sick day or one night of drinking doesn't move the baseline for a month. HRV and resting HR each need 7 earlier days with a reading before they count. Last night is not one of them.
2. **Spread floor:** spread is never smaller than 10% for HRV or 2 bpm for resting HR. Otherwise a very stable fortnight makes ordinary sensor noise look dramatic.
3. **z:** `(today - baseline) / spread`, sign flipped for resting HR.
4. **Points:** `100 / (1 + e^-(1.1 z + 0.4))`. At baseline = 60, one spread better = 82, one spread worse = 33.
5. **Sleep points:** `0.75 x duration + 0.25 x debt`. Duration: full points at target, minus 2.5 points per 1% short (90% of target = 75, 60% = 0). Debt: minus 10 points per hour of shortfall across the last 7 nights. Sleep is scored against an absolute target on purpose: habitual short sleep should never look normal.
6. **Combine:** weighted mean of the available parts. Missing parts are dropped and the weights re-normalised; the result is labelled *partial*. A part without 7 days behind it is left out the same way.
7. **First nights:** until HRV or resting HR has its 7 days there is no score and no band, whatever sleep says. The line above the score reads `Recovery · 3 of 7 nights`.

**Usual score** (shown on Today, not an input): the median of your scores over the 30 calendar days before today, skipping calibrating and unscored days; shown once there are at least 7.

## Bands

| Score | Band | Call |
|---|---|---|
| 75-100 | Push | Hardest session of the week |
| 45-74 | Maintain | Zone 2 or technique, 60 min max |
| 0-44 | Recover | No hard training, walk at most |

An at-baseline day with sleep on target scores about 72, so it lands in **Maintain**. Push has to be earned by beating your own normal. That is the deliberate "strict" choice; loosen it by lowering `BANDS.push` or the `0.4` offset.

## Coaching rules (`src/domain/coach.ts`)

Each line cites the number that triggered it. At most 4 lines, critical first.

| Trigger | Priority |
|---|---|
| HRV 15%+ under baseline | critical |
| Resting HR 4+ bpm over baseline | critical |
| 3 Recover days in a row | critical |
| Slept 45+ min short (90+ = critical), with target bedtime from your median wake time | warn |
| 7-night sleep debt 5h+ | warn |
| 7-day workout minutes 1.5x+ the 28-day weekly average | warn |
| Push day after 3 days with no workouts | info |
| Under 5,000 steps yesterday | info |
| No HRV (e.g. Fitbit only) / resting HR carried from yesterday | info |

## Known limits

- HRV from Apple Watch is SDNN from short spot readings, not a full-night RMSSD. Fine for trends against yourself, not comparable to chest-strap or Oura numbers.
- HRV from a Fitbit (Google Health) is a nightly RMSSD. The two measures are never mixed: whichever source has more of the last 14 nights supplies all of the HRV.
- Training load uses workout minutes, not heart-rate intensity. A strain-style load score is the obvious next feature.
- The constants are reasoned defaults, not fitted to outcomes. Watch a few weeks of your own data and adjust.
