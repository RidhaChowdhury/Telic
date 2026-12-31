/**
 * What the screens are filled with. An invented person, made with the app's own rules, the same on every run.
 * Prints { state: { localStorage key: value } } for looks.mjs.
 */
import { libraryExercise } from '@/data/exercises/library';
import { addDays } from '@/domain/dates';
import { buildExercises, finishSession, starterProgram, upNext } from '@/domain/lifting';
import { finishSet, restFrom } from '@/domain/lifting/rest';
import type { LiftType } from '@/domain/lifting/types';
import { toKg } from '@/domain/log';
import type { FoodEntry, FoodItem, LiftExercise, LiftSet, Meal, Profile, WorkoutSession } from '@/domain/log';
import { DEFAULT_SETTINGS } from '@/domain/types';
import { ML_PER_OZ } from '@/domain/water';
import { EMPTY_LOG, logReducer, type LogState } from '@/state/logStore';

import { NOW } from './screens.mjs';

const TODAY = NOW.slice(0, 10);
const HISTORY_DAYS = 28;
const at = (day: string, time: string) => `${day}T${time}:00.000Z`;

const PERSON: Partial<Profile> = {
  sex: 'female',
  birthYear: 1994,
  heightCm: 170,
  weightKg: 68,
  targetWeightKg: 65,
  goal: 'lose',
  focus: 'hybrid',
  workoutTime: '17:30',
};

const food = (
  key: string,
  name: string,
  brand: string | null,
  servingLabel: string,
  kcal: number,
  p: number,
  c: number,
  f: number,
): FoodItem => ({
  key: `quick:${key}`,
  name,
  brand,
  servingLabel,
  perServing: { kcal, proteinG: p, carbsG: c, fatG: f },
  barcode: null,
});

/** One long name, so a row that cannot hold it is found here. */
const EATEN: readonly [Meal, string, number, FoodItem][] = [
  ['breakfast', '07:40', 1, food('oats', 'Oatmeal with blueberries', null, '1 bowl', 320, 11, 54, 7)],
  ['breakfast', '07:45', 2, food('eggs', 'Boiled eggs', null, '1 egg', 78, 6, 1, 5)],
  [
    'lunch',
    '12:30',
    1,
    food(
      'salad',
      'Roasted vegetable and chickpea salad with lemon tahini dressing',
      'Example Kitchen',
      '1 container (380 g)',
      540,
      22,
      61,
      24,
    ),
  ],
];

/** A glass and a small bottle, in ounces. */
const DRUNK: readonly [string, number][] = [
  ['08:10', 8 * ML_PER_OZ],
  ['11:00', 16 * ML_PER_OZ],
];

/** What the person started with, in pounds that can be loaded. */
const START_LB: Record<LiftType, number> = { compound: 95, 'two-muscle': 45, isolation: 20 };

/** Every set done, at the top of its range, so the next target moves up. */
const lifted = (e: LiftExercise): LiftExercise => ({
  ...e,
  sets: e.sets.map((s) => ({
    ...s,
    weightKg: s.weightKg ?? toKg(START_LB[e.plan!.liftType], 'lb'),
    reps: s.reps ?? e.plan!.repMin,
    done: true,
    rir: s.kind === 'warmup' ? null : 2,
  })),
});

function person(): LogState {
  let n = 0;
  const id = () => `demo-${n++}`;
  let s = logReducer(EMPTY_LOG, { type: 'profile', patch: PERSON });
  const { routines, program } = starterProgram(libraryExercise, id);
  s = logReducer(s, {
    type: 'bulk',
    add: { routines, programs: [program] },
    lifting: { seeded: true, activeProgramId: program.id },
  });

  for (let back = HISTORY_DAYS; back > 0; back--) {
    const day = addDays(TODAY, -back);
    const plan = upNext(s.programs[0]!, s.routines, day);
    if (!plan || plan.restToday) continue;
    const started = at(day, '17:30');
    const open: WorkoutSession = { ...session(s, plan.routine.id, plan.dayIndex, id(), started) };
    const done = finishSession(
      { ...open, exercises: open.exercises.map(lifted) },
      s.programs,
      s.routines,
      Date.parse(started) + 58 * 60_000,
    );
    s = logReducer(s, { type: 'bulk', add: { sessions: [done.session], programs: done.program ? [done.program] : [] } });
  }
  for (const [meal, time, quantity, item] of EATEN) {
    const entry: FoodEntry = { id: id(), day: TODAY, at: at(TODAY, time), meal, item, quantity, source: 'quick' };
    s = logReducer(s, { type: 'food/add', entry });
  }
  for (const [time, ml] of DRUNK) {
    s = logReducer(s, { type: 'water/add', entry: { id: id(), day: TODAY, at: at(TODAY, time), ml, vessel: null } });
  }
  return logReducer(s, { type: 'check/put', check: { day: TODAY, viewedAt: NOW, feel: 4, waterMl: 0 } });
}

function session(s: LogState, routineId: string, dayIndex: number | null, id: string, startedAt: string): WorkoutSession {
  const routine = s.routines.find((r) => r.id === routineId)!;
  const built = buildExercises({
    plans: routine.exercises,
    sessions: s.sessions,
    unit: s.profile.weightUnit,
    settings: s.lifting,
  });
  return {
    id,
    kind: 'lift',
    title: routine.name,
    day: startedAt.slice(0, 10),
    startedAt,
    endedAt: null,
    exercises: built.map((b) => b.exercise),
    run: null,
    mobility: null,
    notes: '',
    program: { programId: s.programs[0]!.id, routineId, dayIndex, week: null, deload: false },
    rest: null,
  };
}

/** In the middle of a workout: the first set is done and the rest is running. */
function training(s: LogState): LogState {
  const open = session(s, s.routines[0]!.id, 0, 'open', new Date(Date.parse(NOW) - 6 * 60_000).toISOString());
  const first = { exercise: 0, set: 0 };
  const after = finishSet(open, first, s.lifting, Date.parse(NOW) - 30_000);
  return logReducer(s, { type: 'session/put', session: { ...after, rest: restFrom(first, 180, Date.parse(NOW) - 30_000) } });
}

/** The first work set was done, at the top of its range with plenty left. */
function easySet(s: LogState, { resting }: { resting: boolean }): LogState {
  const open = session(s, s.routines[1]!.id, 1, 'open', new Date(Date.parse(NOW) - 14 * 60_000).toISOString());
  const [lift, ...others] = open.exercises;
  const first = lift!.sets.findIndex((x) => x.kind !== 'warmup');
  const sets = lift!.sets.map((x, i): LiftSet => {
    if (i > first) return x;
    return i < first ? { ...x, done: true } : { ...x, reps: lift!.plan!.repMax, rir: 4, done: true };
  });
  const rest = resting ? restFrom({ exercise: 0, set: first }, 180, Date.parse(NOW) - 30_000) : null;
  return logReducer(s, { type: 'session/put', session: { ...open, exercises: [{ ...lift!, sets }, ...others], rest } });
}

const store = (log: LogState | null, { onboarded = true, healthConnected = false } = {}) => ({
  'margin.settings.v1': JSON.stringify({
    ...DEFAULT_SETTINGS,
    healthConnected,
    onboardedAt: onboarded ? at(addDays(TODAY, -30), '09:00') : null,
  }),
  ...(log ? { 'telic.log.v1': JSON.stringify(log) } : {}),
});

const used = person();
const last = used.sessions.at(-1)!;
process.stdout.write(
  JSON.stringify({
    states: {
      new: store(null, { onboarded: false }),
      empty: store(null),
      used: store(used, { healthConnected: true }),
      training: store(training(used), { healthConnected: true }),
      doing: store(easySet(used, { resting: false }), { healthConnected: true }),
      effort: store(easySet(used, { resting: true }), { healthConnected: true }),
    },
    ids: {
      routine: used.routines[0]!.id,
      program: used.programs[0]!.id,
      session: last.id,
      exercise: last.exercises[0]!.exerciseId,
    },
  }),
);
