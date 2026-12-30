import { toKg, type LiftExercise, type WorkoutSession } from '../../log';
import { activityFor } from '../activity';
import { DEFAULT_LIFTING as S, finishSet, planFor, stopRest } from '..';

const T = Date.parse('2026-12-21T17:00:00.000Z');
const exercise = (id: string, name: string, sets: LiftExercise['sets'], superset: string | null = null): LiftExercise => ({
  name,
  exerciseId: id,
  plan: {
    ...planFor(
      { id, name, liftType: 'compound', equipment: 'barbell', lowerBody: false, primaryMuscles: [], secondaryMuscles: [] },
      id,
    ),
    superset,
  },
  sets,
});
const work = (lb: number, reps: number) => ({ weightKg: toKg(lb, 'lb'), reps, done: false, kind: 'work' as const });
const warm = { weightKg: toKg(95, 'lb'), reps: 5, done: false, kind: 'warmup' as const };

const session = (exercises: LiftExercise[]): WorkoutSession => ({
  id: 's',
  kind: 'lift',
  title: 'Upper',
  day: '2026-12-21',
  startedAt: new Date(T).toISOString(),
  endedAt: null,
  exercises,
  run: null,
  mobility: null,
  notes: '',
  rest: null,
});

describe('activityFor', () => {
  const bench = exercise('bench', 'Bench press', [work(225, 8), work(225, 8), work(225, 7)]);

  it('shows the first set mid-workout, with no timer', () => {
    expect(activityFor(session([bench]), 'lb')).toEqual({
      title: 'Upper',
      exercise: 'Bench press',
      setLabel: 'Set 1 of 3',
      target: '225 × 8',
      restStartedAt: null,
      restEndsAt: null,
    });
  });

  it('shows the next set and the rest dates while resting', () => {
    const resting = finishSet(session([bench]), { exercise: 0, set: 0 }, S, T);
    const a = activityFor(resting, 'lb');
    expect(a.setLabel).toBe('Set 2 of 3');
    expect(a.target).toBe('225 × 8');
    expect(a.restStartedAt).toBe(T);
    expect(a.restEndsAt).toBe(T + 180_000);
  });

  it('uses the weight unit', () => {
    expect(activityFor(session([exercise('b', 'Bench press', [work(220.462, 5)])]), 'kg').target).toBe('100 × 5');
  });

  it('alternates exercises in a superset', () => {
    const a = exercise('a', 'Curl', [work(30, 10), work(30, 10)], 'g');
    const b = exercise('b', 'Pushdown', [work(40, 12), work(40, 12)], 'g');
    const afterA = finishSet(session([a, b]), { exercise: 0, set: 0 }, S, T);
    expect(activityFor(afterA, 'lb')).toMatchObject({ exercise: 'Pushdown', setLabel: 'Set 1 of 2', target: '40 × 12' });
  });

  it('labels warm-ups', () => {
    const squat = exercise('sq', 'Squat', [warm, work(225, 5)]);
    expect(activityFor(session([squat]), 'lb')).toMatchObject({ setLabel: 'Warm-up 1 of 1', target: '95 × 5' });
  });

  it('says all sets are done, keeping the last exercise', () => {
    const one = exercise('bench', 'Bench press', [{ ...work(225, 8), done: true }]);
    const done = stopRest({ ...session([one]), lastSet: { exercise: 0, set: 0 } });
    expect(activityFor(done, 'lb')).toEqual({
      title: 'Upper',
      exercise: 'Bench press',
      setLabel: 'All sets done',
      target: '',
      restStartedAt: null,
      restEndsAt: null,
    });
  });

  it('copes with an empty workout', () => {
    expect(activityFor(session([]), 'lb')).toMatchObject({ exercise: '', setLabel: 'All sets done' });
  });
});
