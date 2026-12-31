import { reopenSet, stepKeys, stopRest } from '@/domain/lifting';
import { setEffort } from '@/domain/lifting/edit';
import type { WorkoutSession } from '@/domain/log';

import { EDGES, ROWS } from './step-rules';
import { fourLifts, lb, lift, tapDoneOnce, work, workout } from './workout';

const freeze = <T>(x: T): T => {
  if (x && typeof x === 'object' && !Object.isFrozen(x)) {
    Object.freeze(x);
    Object.values(x).forEach(freeze);
  }
  return x;
};
/** The weights in the fields of the sets that are still to do. */
const waiting = (s: WorkoutSession) => s.exercises.flatMap((e) => e.sets.filter((x) => !x.done).map((x) => x.weightKg));

describe('a suggestion', () => {
  it.each([...ROWS, ...EDGES])('[LIFT-015] leaves the weight in the field alone: %s', (_, q) => {
    const before = structuredClone(q);
    stepKeys(freeze(q));
    expect(q).toEqual(before);
  });

  it.each([...ROWS, ...EDGES])('[LIFT-015] is only taken by a tap, counted from the weight in the field: %s', (_, q) => {
    const { down, up } = stepKeys(q);
    if (down) expect(down.to).toBe(q.weight - down.by);
    if (up) expect(up.to).toBe(q.weight + up.by);
    expect([down?.by, up?.by]).not.toContain(0);
  });
});

describe('an answer about effort', () => {
  // Bench at 100 lb, two sets, 6 reps to 10. Missed, in range and at the top, with every answer and with none.
  const reps = [3, 8, 12];
  const answers = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, null];
  const cases = reps.flatMap((r) => answers.map((rir) => [r, rir] as const));

  it.each(cases)('[LIFT-015] %d reps with %s left: the sets to come keep their weight', (r, rir) => {
    const s = tapDoneOnce(workout([lift('Bench', [work({ reps: r }), work(), work()]), lift('Row')]));
    const answered = stopRest(setEffort(s, { exercise: 0, set: 0 }, rir));
    expect(answered.exercises[0]!.sets[0]!.rir ?? null).toBe(rir);
    expect(waiting(answered)).toEqual(waiting(s));
    expect(waiting(answered)).toEqual([lb(100), lb(100), lb(100), lb(100)]);
  });

  it('[LIFT-015] and a finished set that is opened again comes back with its own weight', () => {
    const s = setEffort(tapDoneOnce(fourLifts()), { exercise: 0, set: 0 }, 4);
    expect(reopenSet(s, { exercise: 0, set: 0 }).exercises[0]!.sets[0]!.weightKg).toBe(lb(100));
  });
});
