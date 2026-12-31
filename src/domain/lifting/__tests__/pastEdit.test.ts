import { changed } from '../../health/writes';
import { toKg, type LiftExercise, type WorkoutSession } from '../../log';
import { exerciseHistory, sessionPrs } from '..';
import { sessionTotals } from '../summary';

const bench = (lb: number): LiftExercise => ({
  name: 'Bench',
  exerciseId: 'bench',
  sets: [{ weightKg: toKg(lb, 'lb'), reps: 8, done: true }],
});
const past = (day: string, lb: number): WorkoutSession => ({
  id: day,
  kind: 'lift',
  title: 'Upper',
  day,
  startedAt: `${day}T17:00:00.000Z`,
  endedAt: `${day}T18:00:00.000Z`,
  exercises: [bench(lb)],
  run: null,
  mobility: null,
  notes: '',
  health: { status: 'saved', workoutId: 'w', kcal: 300 },
});

describe('[LIFT-010] a set of an earlier day is corrected', () => {
  const [a, b, c] = [past('2026-12-01', 200), past('2026-12-08', 205), past('2026-12-15', 210)];
  const fixed = { ...b, exercises: [bench(230)] };
  const after = [a, fixed, c];

  it('moves its totals, the history of the lift and the records, also of later days', () => {
    expect(sessionPrs([a, b, c], c)).toHaveLength(1);
    expect(sessionTotals(fixed).volumeKg).toBeCloseTo(toKg(230 * 8, 'lb'));
    expect(sessionPrs(after, fixed)).toHaveLength(1);
    expect(sessionPrs(after, c)).toEqual([]);
    expect(exerciseHistory(after, { exerciseId: 'bench', name: 'Bench' }).map((r) => r.heaviestKg)).toEqual(
      [210, 230, 200].map((w) => toKg(w, 'lb')),
    );
  });

  it('leaves the one workout in Apple Health alone: it holds no weights', () => {
    const log = (sessions: readonly WorkoutSession[]) => ({ food: [], water: [], weights: [], sessions });
    expect(changed(log([a, b, c]), log(after), () => true)).toEqual({});
  });
});
