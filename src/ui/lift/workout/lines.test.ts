import { toKg, type LiftExercise, type LiftSet, type WorkoutSession } from '@/domain/log';

import { lastTime, loggedLine, numbering, repRangeText, setsLeft } from './lines';

const lb = (n: number) => toKg(n, 'lb');
const set = (w: number | null, reps: number | null, over: Partial<LiftSet> = {}): LiftSet => ({
  weightKg: w === null ? null : lb(w),
  reps,
  done: false,
  kind: 'work',
  rir: null,
  ...over,
});

describe('small helpers', () => {
  it('formats the rep range', () => {
    expect(repRangeText(6, 8)).toBe('6 to 8 reps');
    expect(repRangeText(8, 8)).toBe('8 reps');
  });
  it('finds last time by work set position', () => {
    const past = [set(225, 8, { done: true }), set(225, 7, { done: true }), set(225, 6)];
    expect(lastTime(past, 1, 'lb')).toBe('225 × 7');
    expect(lastTime(past, 2, 'lb')).toBeNull();
    expect(lastTime(past, 5, 'lb')).toBeNull();
  });
  it('numbers warm-ups and work sets apart', () => {
    const e: LiftExercise = {
      name: 'a',
      sets: [set(1, 1, { kind: 'warmup' }), set(1, 1, { kind: 'warmup' }), set(1, 1), set(1, 1)],
    };
    expect(numbering(e).map((x) => `${x.kind}${x.n}`)).toEqual(['warmup1', 'warmup2', 'work1', 'work2']);
  });
  it('says which set was logged, and which one Undo takes back', () => {
    const lifts = [
      {
        name: 'Barbell Bench Press',
        sets: [
          set(95, 8, { kind: 'warmup', done: true }),
          set(205, 7, { done: true, style: 'drop', drop: { weightKg: lb(160), reps: 9 } }),
        ],
      },
      { name: 'Cable Tricep Pushdown', sets: [set(70, 16, { done: true })] },
    ];
    const s = { exercises: lifts } as unknown as WorkoutSession;
    expect(loggedLine(s, { exercise: 0, set: 0 }, 'lb', false).text).toBe('Warm-up 1 logged, 95 × 8');
    expect(loggedLine(s, { exercise: 0, set: 1 }, 'lb', false).text).toBe('Set 1 logged, 205 × 7, then 160 × 9');
    expect(loggedLine(s, { exercise: 1, set: 0 }, 'lb', true)).toEqual({
      text: 'Pushdown: set 1 logged, 70 × 16',
      undo: 'Undo set 1 of Cable Tricep Pushdown, 70 × 16. It goes back to not done',
    });
  });
  it('words the sets left', () => {
    expect(setsLeft(1)).toBe('1 set left');
    expect(setsLeft(3)).toBe('3 sets left');
  });
});
