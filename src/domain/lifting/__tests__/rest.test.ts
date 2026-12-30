import { toKg, type LiftExercise, type WorkoutSession } from '../../log';
import {
  currentSet,
  DEFAULT_LIFTING as S,
  finishSession,
  finishSet,
  formatPlates,
  formatSets,
  planFor,
  reopenSet,
  restLeft,
  restTotal,
  setLabel,
  shiftRest,
  type Program,
} from '..';

const T = Date.parse('2026-12-21T17:00:00.000Z');
const plan = planFor(
  {
    id: 'bench',
    name: 'Bench press',
    liftType: 'compound',
    equipment: 'barbell',
    lowerBody: false,
    primaryMuscles: [],
    secondaryMuscles: [],
  },
  'bench',
);
const bench: LiftExercise = {
  name: 'Bench press',
  exerciseId: 'bench',
  plan,
  sets: [
    { weightKg: toKg(45, 'lb'), reps: 10, done: false, kind: 'warmup' },
    { weightKg: toKg(225, 'lb'), reps: 8, done: false, kind: 'work' },
    { weightKg: toKg(225, 'lb'), reps: 7, done: false, kind: 'work' },
  ],
};
const open: WorkoutSession = {
  id: 's',
  kind: 'lift',
  title: 'Upper',
  day: '2026-12-21',
  startedAt: new Date(T).toISOString(),
  endedAt: null,
  exercises: [bench, { ...bench, name: 'Row', exerciseId: 'row' }],
  run: null,
  mobility: null,
  notes: '',
  program: { programId: 'p', routineId: 'upper', dayIndex: 0, week: null, deload: false },
};

describe('rest timer', () => {
  const resting = finishSet(open, { exercise: 0, set: 1 }, S, T);
  it('starts on Done with the lift type’s rest, and follows the clock', () => {
    expect(restLeft(resting.rest, T)).toBe(180);
    expect(restLeft(resting.rest, T + 48_000)).toBe(132);
    expect(restLeft(resting.rest, T + 999_000)).toBe(0);
  });
  it('takes 15 seconds off or adds them, and ends when none are left', () => {
    expect(restLeft(shiftRest(resting, 15, T).rest, T)).toBe(195);
    expect(restTotal(shiftRest(resting, -15, T).rest!)).toBe(165);
    expect(shiftRest(resting, -15, T + 170_000).rest).toBeNull();
  });
  it('stops when the set is reopened', () => expect(reopenSet(resting, { exercise: 0, set: 1 }).rest).toBeNull());
  it('stays on the exercise being worked on', () => {
    const second = finishSet(open, { exercise: 1, set: 0 }, S, T);
    expect(currentSet(second)).toEqual({ exercise: 1, set: 1 });
    expect(currentSet({ ...second, rest: null })).toEqual({ exercise: 1, set: 1 });
  });
});

describe('finishing', () => {
  const program: Program = {
    id: 'p',
    name: 'Split',
    kind: 'rotation',
    days: ['upper', 'lower'],
    position: 0,
    lastDay: null,
    block: null,
  };
  const routines = ['upper', 'lower'].map((id, order) => ({ id, name: id, order, exercises: [] }));
  it('ends the session, clears the rest and moves the program on', () => {
    const out = finishSession(finishSet(open, { exercise: 0, set: 1 }, S, T), [program], routines, T + 3_600_000);
    expect(out.session).toMatchObject({ rest: null, endedAt: '2026-12-21T18:00:00.000Z' });
    expect(out.program).toMatchObject({ position: 1, lastDay: '2026-12-21' });
  });
  it('leaves the program alone when only warm-ups were done, or it was deleted', () => {
    expect(finishSession(finishSet(open, { exercise: 0, set: 0 }, S, T), [program], routines, T).program).toBeNull();
    expect(finishSession(finishSet(open, { exercise: 0, set: 1 }, S, T), [], routines, T).program).toBeNull();
  });
});

describe('labels', () => {
  it('reads like the mockups', () => {
    expect(formatSets(bench.sets.slice(1), 'lb')).toBe('225 × 8, 7');
    expect(setLabel(bench, 0)).toBe('Warm-up 1 of 1');
    expect(setLabel(bench, 2)).toBe('Set 2 of 2');
    expect(formatPlates(bench, toKg(225, 'lb'), S, 'lb')).toBe('45 + 45 on each side');
    expect(formatPlates(bench, toKg(45, 'lb'), S, 'lb')).toBe('just the bar');
  });
});
