import { DEFAULT_LIFTING, stepKeys } from '@/domain/lifting';

/**
 * The canvas table One-Load-Rules, row by row, for LIFT-014 and LIFT-015.
 *
 *   stepKeys(q) -> { down, up, forward, words }
 *
 * The two keys beside the weight, for the set that comes up next. Everything is in the person's own unit.
 *   down, up   { by, to }: how much the key changes the weight, and the weight it gives. Null: there is nothing to go to
 *   forward    'down' or 'up', the key with the heavier ring, or null
 *   words      the words above the keys, or ''
 *
 * In q:
 *   weight      what the field says now
 *   kind        'work', 'warmup', or 'drop' for the lighter part of a drop set
 *   last        the work set done just before on this lift today, or null. `rir` is reps left, null when effort was skipped
 *   firstTime   there is no earlier workout with this lift
 *   lighter     the person picked the lighter session today
 *   passedOver  how many suggestions on this lift were passed over in a row
 *   target      reps left to stop at
 */
export type Question = Parameters<typeof stepKeys>[0];
export type Row = readonly [
  when: string,
  q: Question,
  minus: number | null,
  plus: number | null,
  ring: 'down' | 'up' | null,
  words: string,
];

/** Bench press at 205 lb for 6 to 8 reps, 45 lb bar, smallest plate 2.5 lb, target 2 left. */
const BENCH: Question = {
  equipment: 'barbell',
  unit: 'lb',
  rack: DEFAULT_LIFTING,
  lowerBody: false,
  weight: 205,
  kind: 'work',
  repMin: 6,
  repMax: 8,
  last: null,
  firstTime: false,
  lighter: false,
  passedOver: 0,
  target: 2,
};
const bench = (over: Partial<Question> = {}): Question => ({ ...BENCH, ...over });
/** The set just before was done at the same weight, for so many reps with so many left. */
const after = (reps: number, rir: number | null, over: Partial<Question> = {}): Question => {
  const q = bench(over);
  return { ...q, last: { weight: q.weight, reps, rir } };
};
const dumbbells = { equipment: 'dumbbell', weight: 30, repMin: 10, repMax: 16 } as const;
const pullUp = { equipment: 'pull_up_bar' } as const;

export const ROWS: readonly Row[] = [
  ['the first work set today, nothing to go on', bench(), 5, 5, null, ''],
  ['a warm-up', bench({ kind: 'warmup' }), 5, 5, null, ''],
  ['the lighter half of a drop set', after(8, 2, { kind: 'drop' }), 5, 5, null, ''],
  ['first time on a lift, before any set', bench({ firstTime: true }), 5, 5, null, 'First time. Start light.'],
  ['first time on a lift, last set had 3 left', after(7, 3, { firstTime: true }), 5, 5, 'up', 'Finding your weight'],
  ['effort skipped, reps in range', after(7, null), 5, 5, null, ''],
  ['effort skipped, reps missed', after(5, null), 5, 5, 'down', 'Missed 1. Lighter gets them back.'],
  ['0 left, reps in range', after(7, 0), 5, 5, 'down', 'All out. Lighter keeps your reps.'],
  ['0 left and 1 rep under', after(5, 0), 15, 5, 'down', 'Missed 1. Lighter gets them back.'],
  ['0 left and 3 under', after(3, 0), 30, 5, 'down', 'Missed 3. Lighter gets them back.'],
  ['1 left', after(7, 1), 5, 5, null, 'On target'],
  ['2 left', after(7, 2), 5, 5, null, 'On target'],
  ['3 left, below the top of the range', after(7, 3), 5, 5, null, 'On target'],
  ['3 left at the top of the range', after(8, 3), 5, 5, 'up', 'Top of the range, 3 spare'],
  ['4 or more left, below the top', after(7, 4), 5, 5, 'up', 'Plenty left'],
  ['4 or more left at the top', after(8, 4), 5, 10, 'up', 'Plenty left. Room for more.'],
  ['4 or more left, lighter session picked', after(8, 4, { lighter: true }), 5, 5, null, 'Easy is right today'],
  ['0 left, lighter session picked', after(7, 0, { lighter: true }), 5, 5, 'down', 'All out. Lighter keeps your reps.'],
  ['4 or more left, passed over twice', after(8, 4, { passedOver: 2 }), 5, 10, 'up', ''],
  ['4 or more left, passed over four times', after(8, 4, { passedOver: 4 }), 5, 5, null, ''],
  ['dumbbells, 4 or more left, below the top', after(12, 4, dumbbells), 5, 5, null, 'Add reps before weight'],
  ['dumbbells, 4 or more left at the top', after(16, 4, dumbbells), 5, 5, 'up', 'Plenty left. Room for more.'],
  [
    'a pin stack, 0 left',
    after(10, 0, { equipment: 'cable', weight: 160, repMin: 8, repMax: 12 }),
    10,
    10,
    'down',
    'All out. Lighter keeps your reps.',
  ],
  [
    '35 lb on a belt, 4 or more left at the top',
    after(8, 4, { ...pullUp, weight: 35 }),
    2.5,
    2.5,
    'up',
    'Plenty left. Room for more.',
  ],
  ['bodyweight, 4 or more left, below the top', after(7, 4, { ...pullUp, weight: 0 }), null, 2.5, null, 'Add reps first'],
  [
    'bodyweight, 4 or more left at the top',
    after(8, 4, { ...pullUp, weight: 0 }),
    null,
    2.5,
    'up',
    'Top of the range. Add weight.',
  ],
];

/** The same rules at the edges of the table. */
export const EDGES: readonly Row[] = [
  ['kilograms, nothing to go on', bench({ unit: 'kg', weight: 100 }), 2.5, 2.5, null, ''],
  ['kilograms, 4 or more left at the top', after(8, 4, { unit: 'kg', weight: 100 }), 2.5, 5, 'up', 'Plenty left. Room for more.'],
  // 4% for each of 2 reps is 8 kg, and 7.5 kg can be loaded.
  [
    'kilograms, 0 left and 1 rep under',
    after(5, 0, { unit: 'kg', weight: 100 }),
    7.5,
    2.5,
    'down',
    'Missed 1. Lighter gets them back.',
  ],
  ['no rep at all: never more than 20% off', after(0, 0), 40, 5, 'down', 'Missed 6. Lighter gets them back.'],
  ['the empty bar: nothing is lighter', bench({ weight: 45 }), null, 5, null, ''],
  ['the most Telic takes, 1500 lb: nothing is heavier', bench({ weight: 1500 }), 5, null, null, ''],
];
