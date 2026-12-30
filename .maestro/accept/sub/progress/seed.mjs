#!/usr/bin/env node
/**
 * Somebody made up who climbs first, then bikes and does mobility, for the progress-* flows. Prints the SQL that puts them into
 * the closed app's log, in the shapes of src/contracts.
 *   node seed.mjs eight-weeks   weighed every morning for 8 weeks, from 180 to 172 lb, with the goal to land at about 164 lb
 *   node seed.mjs no-weight     the same 8 weeks, but never weighed, and without a goal
 *
 * In both, food is 2,400 kcal a day for the first 24 days and 2,800 kcal after that. Each week has two climbs, a ride and
 * mobility, and all of them are more or longer after day 24.
 */
import { pathToFileURL } from 'node:url';

export const STATES = ['eight-weeks', 'no-weight'];
const SWITCH = 24;
const LAST = 56;

const kg = (lb) => Math.round(lb * 0.45359237 * 1000) / 1000;
const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const both = (n, before, after) => (n < SWITCH ? before : after);

/** Every record as { kind, id, day, at, body }. */
export function rows(state, now = new Date()) {
  if (!STATES.includes(state)) throw new Error(`No such state: ${state}. Say one of ${STATES.join(', ')}.`);
  /** Day n of the 8 weeks at a local time, but never later than now. */
  const at = (n, hour, minute = 0) => {
    const when = new Date(now.getFullYear(), now.getMonth(), now.getDate() - LAST + n, hour, minute);
    return new Date(Math.min(when.getTime(), now.getTime()));
  };
  const weighs = state === 'eight-weeks';
  const start = key(at(0, 12));
  const sports = [
    ['climb', 'Climbing'],
    ['bike', 'Biking'],
    ['mobility', 'Mobility'],
  ].map(([id, name]) => ({ id, name, aim: null, fixedDays: [] }));
  const profile = {
    sex: 'male',
    birthYear: now.getFullYear() - 30,
    heightCm: 177.8,
    weightKg: weighs ? kg(172) : null,
    targetWeightKg: weighs ? kg(164) : null,
    goal: weighs ? 'lose' : 'maintain',
    intensity: 'steady',
    focus: 'general',
    activity: 'moderate',
    weightUnit: 'lb',
    workoutTime: null,
    notificationsPerDay: 2,
    waterTargetMl: 2500,
    noLossTargets: false,
  };
  const out = [
    { kind: 'profile', id: 'profile', body: profile },
    { kind: 'sports', id: 'sports', body: { sports } },
  ];

  const session = (n, sportId, title, minutes, over) => {
    const from = at(n, 17);
    const body = {
      id: `walk-${sportId}-${n}`,
      kind: 'sport',
      title,
      day: key(at(n, 12)),
      startedAt: from.toISOString(),
      endedAt: new Date(from.getTime() + minutes * 60_000).toISOString(),
      exercises: [],
      run: null,
      mobility: null,
      notes: '',
      sportId,
      sport: { minutes, style: null },
      effort: { value: 6, guessed: false },
      ...over,
    };
    out.push({ kind: 'session', id: body.id, day: body.day, at: body.startedAt, body });
  };
  for (let n = 0; n <= LAST; n += 1) {
    const day = key(at(n, 12));
    const noon = at(n, 12).toISOString();
    const food = {
      id: `walk-food-${n}`,
      day,
      at: noon,
      meal: 'lunch',
      item: {
        key: 'own:walk-willow-bowl',
        name: 'Willow bowl',
        brand: null,
        servingLabel: '1 bowl',
        perServing: { kcal: both(n, 2400, 2800), proteinG: 140, carbsG: 250, fatG: 80 },
        barcode: null,
      },
      quantity: 1,
      source: 'own',
    };
    out.push({ kind: 'food', id: food.id, day, at: food.at, body: food });
    if (weighs) {
      const wobble = [0.2, -0.4, 0.3, 0, -0.3, 0.4, -0.2][n % 7];
      const body = {
        id: `walk-weight-${n}`,
        kind: 'weight',
        day,
        at: at(n, 7).toISOString(),
        value: kg(180 - n / 7 + wobble),
        source: 'typed',
      };
      out.push({ kind: 'measure', id: body.id, day, at: body.at, body });
    }
    // The last day has no session, so that none ends after now.
    if (n === LAST) break;
    if (n % 7 === 2 || n % 7 === 4) {
      const climbs = Array.from({ length: both(n, 2, 3) }, (_, i) => ({
        grade: both(n, 'V3', 'V4'),
        scale: 'v',
        sent: true,
        at: at(n, 17, 10 + i * 5).toISOString(),
      }));
      session(n, 'climb', 'Boulder', 60, { sport: { minutes: 60, style: 'boulder', climbs } });
    }
    if (n % 7 === 3)
      session(n, 'mobility', 'Mobility', both(n, 20, 40), {
        kind: 'mobility',
        mobility: { routineId: 'hips-and-back', done: [] },
        sport: null,
      });
    if (n % 7 === 6) {
      const miles = both(n, 20, 30);
      session(n, 'bike', 'Ride', miles * 4, { sport: { minutes: miles * 4, style: null, distanceKm: miles * 1.609344 } });
    }
  }
  if (weighs) {
    const body = {
      id: 'walk-goal',
      direction: 'lose',
      startedOn: start,
      endedOn: null,
      startWeightKg: kg(180),
      landKg: { low: kg(163), high: kg(165) },
      pace: { low: 0.4, high: 0.7 },
      watch: ['weight'],
      holds: false,
      better: [],
    };
    out.push({ kind: 'goal', id: body.id, day: start, body });
  }
  return out;
}

const text = (x) => (x === undefined ? 'NULL' : `'${(typeof x === 'string' ? x : JSON.stringify(x)).replace(/'/g, "''")}'`);
export const sql = (state, now = new Date()) =>
  [
    'BEGIN IMMEDIATE;',
    `DELETE FROM records WHERE kind IN ('session', 'set', 'program', 'week', 'planned', 'day_choice', 'situation', 'sports', 'health_workout', 'measure', 'goal', 'target', 'food', 'own_food');`,
    ...rows(state, now).map(
      (r) =>
        `INSERT OR REPLACE INTO records (kind, id, day, at, body, edited_at) VALUES (${[r.kind, r.id, r.day, r.at, r.body].map(text).join(', ')}, ${text(now.toISOString())});`,
    ),
    'COMMIT;',
    '',
  ].join('\n');

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.stdout.write(sql(process.argv[2]));
