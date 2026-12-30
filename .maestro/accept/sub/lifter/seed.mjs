#!/usr/bin/env node
/**
 * Somebody made up who lifts, for the walk. Prints the SQL that puts them into the closed app's log.
 *   node seed.mjs <state> records|kv      the shape the log has: one `records` table, or the tables before it
 *
 * The plan is Upper, Lower, rest, rest. Upper is bench press 4 sets of 6 to 8, seated cable row 3 of 8 to 12 and
 * tricep pushdown 3 of 10 to 15, in 52 minutes. No warm-ups. The states:
 *   none      no plan and no workout
 *   training  Upper is today. It was done 28, 21, 14 and 7 days ago, with 190, 195, 200 and 205 lb on the bench
 *   rest      the same, and today is a rest day. Upper is tomorrow
 *   done      the same, and today's Upper is finished: 10 sets in 52 minutes
 *   hurting   training, with a shoulder that hurts since yesterday
 *   month     training, and 15 workouts in the month before this one, instead of those four. The bench on day n is 100 + 5n lb
 *
 * Telic's day runs to 03:59 in some rules and to midnight in others. Between midnight and 4 AM both days fit the state.
 */
import { pathToFileURL } from 'node:url';

export const STATES = ['none', 'training', 'rest', 'done', 'hurting', 'month'];
/** The days with a workout in "month". Every month has them. */
export const MONTH_DAYS = [1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28];

const kg = (lb) => lb * 0.45359237;
const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysFrom = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);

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
const UPPER = {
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
const DAYS = [UPPER.id, LOWER.id, null, null];

/** One finished workout. `did` is, for each lift, its weight in lb and the reps of its sets. */
function workout(id, routine, day, did, [hour, minute] = [17, 0]) {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute);
  return {
    id,
    kind: 'lift',
    title: routine.name,
    day: key(day),
    startedAt: start.toISOString(),
    endedAt: new Date(start.getTime() + 52 * 60_000).toISOString(),
    exercises: routine.exercises.map((plan, i) => ({
      name: plan.name,
      exerciseId: plan.exerciseId,
      plan,
      sets: did[i][1].map((reps) => ({ weightKg: kg(did[i][0]), reps, done: true, kind: 'work', rir: null })),
    })),
    run: null,
    mobility: null,
    notes: '',
    program: { programId: 'walk-program', routineId: routine.id, dayIndex: DAYS.indexOf(routine.id), week: null, deload: false },
    rest: null,
    changesAnswered: true,
  };
}
const upper = (id, day, bench, at) =>
  workout(
    id,
    UPPER,
    day,
    [
      [bench, [8, 8, 7, 6]],
      [120, [12, 12, 12]],
      [50, [12, 12, 12]],
    ],
    at,
  );
const lower = (id, day, squat) =>
  workout(id, LOWER, day, [
    [squat, [8, 8, 8]],
    [270, [10, 10, 10]],
  ]);

export function person(state, now = new Date()) {
  if (!STATES.includes(state)) throw new Error(`No such state: ${state}. Say one of ${STATES.join(', ')}.`);
  const late = now.getHours() < 4;
  /** The days that count as today. */
  const today = late ? [daysFrom(now, -1), daysFrom(now, 0)] : [daysFrom(now, 0)];
  const ago = (n) => daysFrom(now, -n);
  const some = state !== 'none';

  const sessions = [];
  if (state === 'month') {
    for (const n of MONTH_DAYS) {
      const day = new Date(now.getFullYear(), now.getMonth() - 1, n, 12);
      const bench = 100 + 5 * n;
      sessions.push(n % 4 === 0 ? lower(`walk-day-${n}`, day, bench) : upper(`walk-day-${n}`, day, bench));
    }
  } else if (some) {
    [28, 21, 14, 7].forEach((n, i) => sessions.push(upper(`walk-${n}`, ago(n), 190 + 5 * i)));
  }
  if (state === 'rest') sessions.push(lower('walk-2', ago(2), 225));
  if (state === 'done')
    today.forEach((d, i) => sessions.push(upper(`walk-today-${i}`, d, 205, now.getHours() < 7 ? [0, 1] : [6, 0])));

  const last = { rest: ago(2), done: today.at(-1) }[state];
  const program = {
    id: 'walk-program',
    name: 'My split',
    kind: 'rotation',
    days: DAYS,
    position: { rest: 2, done: 1 }[state] ?? 0,
    lastDay: last ? key(last) : null,
    block: null,
  };
  const planned = (state === 'rest' ? [ago(-1)] : today).map((d) => ({
    id: `walk-planned-${key(d)}`,
    day: key(d),
    order: 0,
    sportId: 'lift',
    routineId: UPPER.id,
    title: UPPER.name,
    style: null,
    minutes: 52,
    effort: null,
    fixed: false,
    status: state === 'done' ? 'done' : 'planned',
    offer: null,
  }));
  return {
    sessions,
    routines: some ? [UPPER, LOWER] : [],
    programs: some ? [program] : [],
    planned: some ? planned : [],
    situations:
      state === 'hurting'
        ? [{ id: 'walk-hurting', kind: 'hurting', from: key(ago(1)), until: key(ago(-5)), detail: ['shoulder'], minutes: null }]
        : [],
    sports: { sports: [{ id: 'lift', name: 'Lifting', aim: null, fixedDays: [] }] },
    lifting: {
      activeProgramId: some ? program.id : null,
      seeded: true,
      askEffort: true,
      restSec: { compound: 180, 'two-muscle': 120, isolation: 90 },
      warmupRestSec: 60,
      sound: true,
      lockScreen: true,
      focusAlerts: true,
      bar: { lb: 45, kg: 20 },
      plates: { lb: [45, 35, 25, 10, 5, 2.5], kg: [25, 20, 15, 10, 5, 2.5, 1.25] },
    },
  };
}

/** Rows of the `records` table: a session without its sets, and every set on its own. */
export function rows(p) {
  const out = [
    { kind: 'lifting', id: 'lifting', body: p.lifting },
    { kind: 'sports', id: 'sports', body: p.sports },
  ];
  for (const r of p.routines) out.push({ kind: 'routine', id: r.id, body: r });
  for (const r of p.programs) out.push({ kind: 'program', id: r.id, body: r });
  for (const r of p.planned) out.push({ kind: 'planned', id: r.id, day: r.day, body: r });
  for (const r of p.situations) out.push({ kind: 'situation', id: r.id, day: r.from, body: r });
  for (const s of p.sessions) {
    const exercises = s.exercises.map(({ sets: _, ...head }) => ({ key: head.plan.key, ...head }));
    out.push({ kind: 'session', id: s.id, day: s.day, at: s.startedAt, body: { ...s, exercises } });
    for (const e of s.exercises)
      e.sets.forEach((set, order) => {
        const id = `${s.id}.${e.plan.key}.${order}`;
        out.push({ kind: 'set', id, parent: s.id, body: { ...set, id, sessionId: s.id, exerciseKey: e.plan.key, order } });
      });
  }
  return out;
}

const text = (x) => (x === undefined ? 'NULL' : `'${(typeof x === 'string' ? x : JSON.stringify(x)).replace(/'/g, "''")}'`);
export function sql(p, shape, now = new Date()) {
  const at = text(now.toISOString());
  const lines =
    shape === 'records'
      ? [
          `DELETE FROM records WHERE kind IN ('session', 'set', 'routine', 'program', 'exercise', 'week', 'planned', 'day_choice', 'situation', 'lifting', 'sports') OR (kind = 'setting' AND id LIKE 'lift.%');`,
          ...rows(p).map(
            (r) =>
              `INSERT INTO records (kind, id, day, at, parent, body, edited_at) VALUES (${[r.kind, r.id, r.day, r.at, r.parent, r.body].map(text).join(', ')}, ${at});`,
          ),
        ]
      : [
          'DELETE FROM workout_sessions;',
          ...p.sessions.map(
            (s) =>
              `INSERT INTO workout_sessions (id, day, started_at, ended_at, body) VALUES (${[s.id, s.day, s.startedAt, s.endedAt, s].map(text).join(', ')});`,
          ),
          ...Object.entries({ routines: p.routines, programs: p.programs, customExercises: [], lifting: p.lifting }).map(
            ([k, v]) => `INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES ('${k}', ${text({ v })}, ${now.getTime()});`,
          ),
        ];
  return ['BEGIN IMMEDIATE;', ...lines, 'COMMIT;', ''].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [state, shape] = process.argv.slice(2);
  if (!['records', 'kv'].includes(shape)) throw new Error('Say records or kv.');
  process.stdout.write(sql(person(state), shape));
}
