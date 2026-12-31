#!/usr/bin/env node
/**
 * Somebody made up on the day of a weekly check-in, for the check-in-* flows. Prints the SQL that puts them into the closed
 * app's log, in the shapes of src/contracts.
 *   node seed.mjs <state>
 *
 * He rests at 1,830 kcal and burns 2,928, so with 1% a week he may not eat under 1,938. His goal is to lose half a percent of
 * 90 kg a week, his target 2,400 kcal. For 8 weeks he was weighed every morning and ate 2,480 kcal every day, also today.
 * Upper is planned for tomorrow and in 4 days, Lower in 2 days, and the same a week later. Upper has 4 sets of 6 to 8 on the
 * bench, which is the only lift for his chest. The states:
 *   three    he loses a little less than half of his goal: 100 kcal less. His last three Uppers were 4 sets of 8 on the bench: 2
 *            more sets for the chest. He slept 7 hours 30 of 8, up at 6:40: a bedtime of 10:30 PM
 *   same     right on his goal, 8 hours of sleep, and the bench not at the top: nothing needs changing
 *   second   three, and his first check-in was 7 days ago. It took his food from 2,500 to 2,400 kcal
 *   unsafe   second, and his target is 1,700 kcal by now, which is under the least he may eat
 *
 * What was slept and how the days went are in the log as `night` and `day` records, as docs/SCHEMA.md has them.
 */
import { pathToFileURL } from 'node:url';

export const STATES = ['three', 'same', 'second', 'unsafe'];
const DAYS = 56;

const pad = (n) => String(n).padStart(2, '0');
export const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Telic's day starts at 4 AM. */
export const today = (now = new Date()) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getHours() < 4 ? 1 : 0), 12);
export const daysFrom = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
const clock = (d, hour, minute) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute);

export const BENCH = 'walk-bench-press';
const lift = (exerciseId, name, equipment, liftType, sets, repMin, repMax, lowerBody = false) => ({
  key: `walk-${exerciseId}`,
  exerciseId,
  name,
  liftType,
  equipment,
  lowerBody,
  sets,
  repMin,
  repMax,
  stepKg: null,
  restSec: null,
  warmups: 0,
  superset: null,
});
export const UPPER = {
  id: 'walk-upper',
  name: 'Upper',
  order: 0,
  exercises: [
    lift('bench-press', 'Barbell Bench Press', 'barbell', 'compound', 4, 6, 8),
    lift('seated-cable-row', 'Seated Cable Row', 'cable', 'two-muscle', 3, 8, 12),
    lift('tricep-pushdown', 'Cable Tricep Pushdown', 'cable', 'isolation', 3, 10, 15),
  ],
};
const LOWER = {
  id: 'walk-lower',
  name: 'Lower',
  order: 1,
  exercises: [
    lift('squat', 'Barbell Back Squat', 'barbell', 'compound', 3, 6, 8, true),
    lift('leg-press', 'Leg Press', 'leg_press', 'two-muscle', 3, 8, 12, true),
  ],
};
const PROFILE = {
  sex: 'male',
  heightCm: 180,
  weightKg: 90,
  targetWeightKg: 80,
  goal: 'lose',
  intensity: 'steady',
  focus: 'general',
  activity: 'high',
  weightUnit: 'lb',
  workoutTime: null,
  notificationsPerDay: 2,
  waterTargetMl: 2500,
  noLossTargets: false,
};
const target = (kcal, from) => ({
  from,
  kcal,
  proteinG: 160,
  carbsG: Math.round((kcal - 1090) / 4),
  fatG: 50,
  adjustKcal: 0,
  basis: { sex: 'male', restingKcal: 1200 },
});

/** Every record as { kind, id, day, at, parent, body }. */
export function rows(state, now = new Date()) {
  if (!STATES.includes(state)) throw new Error(`No such state: ${state}. Say one of ${STATES.join(', ')}.`);
  const first = today(now);
  const ago = (n) => daysFrom(first, -n);
  const changing = state !== 'same';
  const out = [
    { kind: 'profile', id: 'profile', body: { ...PROFILE, birthYear: first.getFullYear() - 40 } },
    { kind: 'sports', id: 'sports', body: { sports: [{ id: 'lift', name: 'Lifting', aim: null, fixedDays: [] }] } },
    { kind: 'routine', id: UPPER.id, body: UPPER },
    { kind: 'routine', id: LOWER.id, body: LOWER },
  ];
  const put = (kind, body, over = {}) => out.push({ kind, id: body.id, day: body.day, at: body.at, body, ...over });

  put(
    'goal',
    {
      id: 'walk-goal',
      direction: 'lose',
      startedOn: key(ago(70)),
      endedOn: null,
      startWeightKg: 94.5,
      landKg: { low: 78, high: 80 },
      pace: { low: 0.5, high: 0.5 },
      watch: ['weight'],
      holds: false,
      better: [],
    },
    { day: key(ago(70)) },
  );
  const from = key(ago(state === 'three' || state === 'same' ? 28 : 7));
  put('target', target(state === 'unsafe' ? 1700 : 2400, from), { id: 'target', day: from });

  for (let n = 0; n <= DAYS; n += 1) {
    const day = key(ago(n));
    // Today's food is a minute old, so it is never later than now.
    const lunch = n === 0 ? new Date(now.getTime() - 60_000) : clock(ago(n), 12, 30);
    put('food', {
      id: `walk-food-${n}`,
      day,
      at: lunch.toISOString(),
      meal: 'lunch',
      item: {
        key: 'own:walk-willow-bowl',
        name: 'Willow bowl',
        brand: null,
        servingLabel: '1 bowl',
        perServing: { kcal: 2480, proteinG: 160, carbsG: 300, fatG: 71 },
        barcode: null,
      },
      quantity: 1,
      source: 'own',
    });
    const woke = clock(ago(n), 6, 40);
    const asleepMin = changing && n < 8 ? 450 : 480;
    put(
      'night',
      {
        day,
        start: new Date(woke.getTime() - asleepMin * 60_000).toISOString(),
        end: woke.toISOString(),
        asleepMin,
        inBedMin: asleepMin,
        source: 'watch',
        stages: [],
      },
      { id: day, at: woke.toISOString() },
    );
    put(
      'day',
      {
        day,
        score: 62,
        band: 'maintain',
        confidence: 'full',
        hrvMs: null,
        hrvKind: null,
        restingHr: null,
        steps: null,
        activeKcal: null,
        trainedMin: 0,
        load: null,
        kcal: 2480,
        proteinG: 160,
        waterMl: null,
      },
      { id: day },
    );
    if (n > 0)
      put('measure', {
        id: `walk-weight-${n}`,
        kind: 'weight',
        day,
        at: clock(ago(n), 7, 10).toISOString(),
        value: 90 + ((changing ? 0.2 : 0.45) / 7) * (n - 1),
        source: 'typed',
      });
  }

  const reps = { [BENCH]: changing ? 8 : 7, 'walk-seated-cable-row': 10, 'walk-tricep-pushdown': 12 };
  for (const n of [3, 7, 10]) {
    const started = clock(ago(n), 17, 0);
    const id = `walk-upper-${n}`;
    const session = {
      id,
      kind: 'lift',
      title: UPPER.name,
      day: key(ago(n)),
      startedAt: started.toISOString(),
      endedAt: new Date(started.getTime() + 52 * 60_000).toISOString(),
      exercises: UPPER.exercises.map((plan) => ({ key: plan.key, name: plan.name, exerciseId: plan.exerciseId, plan })),
      run: null,
      mobility: null,
      notes: '',
      program: { programId: null, routineId: UPPER.id, dayIndex: null, week: null, deload: false },
      rest: null,
      changesAnswered: true,
    };
    put('session', session, { at: session.startedAt });
    for (const plan of UPPER.exercises)
      for (let order = 0; order < plan.sets; order += 1) {
        const set = { weightKg: 60, reps: reps[plan.key], done: true, kind: 'work', rir: 2 };
        put('set', { ...set, id: `${id}.${plan.key}.${order}`, sessionId: id, exerciseKey: plan.key, order }, { parent: id });
      }
  }
  for (const [n, routine] of [1, 2, 4, 8, 9, 11].map((d) => [d, d % 7 === 2 ? LOWER : UPPER]))
    put('planned', {
      id: `walk-planned-${n}`,
      day: key(daysFrom(first, n)),
      order: 0,
      sportId: 'lift',
      routineId: routine.id,
      title: routine.name,
      style: null,
      minutes: 52,
      effort: null,
      fixed: false,
      status: 'planned',
      offer: null,
    });

  if (state === 'second' || state === 'unsafe') {
    const at = clock(ago(7), 9, 0).toISOString();
    put('change', {
      id: 'walk-first-check-in-food',
      at,
      by: 'check-in',
      area: 'foodTarget',
      tool: null,
      input: null,
      summary: 'Food from 2,500 to 2,400 kcal',
      why: null,
      permission: 'ask',
      status: 'applied',
      decidedAt: at,
      putBackAt: null,
      after: [{ kind: 'target', id: 'target', body: target(2400, key(ago(7))) }],
      before: [{ kind: 'target', id: 'target', body: target(2500, key(ago(28))) }],
    });
  }
  return out;
}

/** Everything a check-in reads or writes goes first, so that no flow sees what the one before it left. */
const KINDS =
  "'session', 'set', 'routine', 'program', 'week', 'planned', 'day_choice', 'situation', 'sports', 'health_workout', 'measure', 'goal', 'target', 'food', 'own_food', 'day', 'night', 'change'";
const SETTINGS = "'units.weight', 'food.numbers', 'weight.hide', 'sleep.target', 'sleep.bed.on', 'sleep.bed.at', 'a11y.tapHold'";
const text = (x) => (x === undefined ? 'NULL' : `'${(typeof x === 'string' ? x : JSON.stringify(x)).replace(/'/g, "''")}'`);
export const sql = (state, now = new Date()) =>
  [
    'BEGIN IMMEDIATE;',
    `DELETE FROM records WHERE kind IN (${KINDS}) OR (kind = 'setting' AND id IN (${SETTINGS}));`,
    ...rows(state, now).map(
      (r) =>
        `INSERT OR REPLACE INTO records (kind, id, day, at, parent, body, edited_at) VALUES (${[r.kind, r.id, r.day, r.at, r.parent, r.body].map(text).join(', ')}, ${text(now.toISOString())});`,
    ),
    'COMMIT;',
    '',
  ].join('\n');

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.stdout.write(sql(process.argv[2]));
