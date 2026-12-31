import { toKg, type LiftExercise, type LiftSet } from '../../log';
import {
  DEFAULT_LIFTING as S,
  EFFORTS,
  effortNumber,
  effortSpoken,
  effortText,
  floorLoadable,
  keysFor,
  loads,
  nearestInstead,
  nearestLoadable,
  stepKeys,
  type ExercisePlan,
  type StepQuestion,
} from '..';

const plan = (over: Partial<ExercisePlan> = {}): ExercisePlan =>
  ({ exerciseId: 'bench-press', equipment: 'barbell', lowerBody: false, repMin: 6, repMax: 8, ...over }) as ExercisePlan;
const set = (w: number | null, reps: number | null, rir: number | null = null, over: Partial<LiftSet> = {}): LiftSet => ({
  weightKg: w === null ? null : toKg(w, 'lb'),
  reps,
  rir,
  done: true,
  ...over,
});
const open = (w: number): LiftSet => set(w, null, null, { done: false });
const lift = (sets: LiftSet[], over: Partial<ExercisePlan> = {}): LiftExercise => ({
  name: 'Bench press',
  sets,
  plan: plan(over),
});
const on = { lighter: false, settings: S, unit: 'lb' as const };

const q = (over: Partial<StepQuestion> = {}): StepQuestion => ({
  equipment: 'barbell',
  unit: 'lb',
  rack: S,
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
  ...over,
});

describe('what each kind of equipment can be loaded with', () => {
  it.each([
    ['trap_bar', 0, 5],
    ['leg_press', 0, 5],
    ['lat_pulldown_machine', 10, 20],
    ['leg_extension', 10, 20],
    ['dumbbell', 0, 5],
    ['rings', 0, 2.5],
    ['kettlebell', 0, 5],
    ['', 0, 5],
  ])('%s starts at %d, then %d', (equipment, first, second) => {
    expect(loads(equipment, S, 'lb').slice(0, 2)).toEqual([first, second]);
  });

  it('names nothing for a kettlebell or a lift nobody knows: any piece may be there', () => {
    expect(nearestLoadable(53, 'kettlebell', S, 'lb')).toBe(53);
    expect(nearestLoadable(17.3, '', S, 'lb')).toBe(17.3);
  });

  it('never prefills a pin stack with a weight between two plates', () => {
    expect(floorLoadable(77, 'cable', S, 'lb')).toBe(70);
    expect(floorLoadable(4, 'cable', S, 'lb')).toBe(10);
  });

  it('follows the plates when they change in Settings', () => {
    const rack = { bar: S.bar, plates: { ...S.plates, lb: [45, 25] } };
    expect(stepKeys(q({ rack, weight: 135 }))).toMatchObject({ down: { to: 95 }, up: { to: 145 } });
    expect(stepKeys(q({ weight: 135 }))).toMatchObject({ down: { to: 130 }, up: { to: 140 } });
  });
});

describe('the two keys', () => {
  it('goes from a weight that cannot be loaded to the ones beside it', () => {
    expect(stepKeys(q({ weight: 207.5 }))).toMatchObject({ down: { by: 2.5, to: 205 }, up: { by: 2.5, to: 210 } });
    expect(stepKeys(q({ weight: 20 }))).toMatchObject({ down: null, up: { by: 25, to: 45 } });
  });

  it('says nothing more once the weight has changed', () => {
    const last = { weight: 205, reps: 3, rir: 0 };
    expect(stepKeys(q({ last })).forward).toBe('down');
    expect(stepKeys(q({ last, weight: 175 }))).toMatchObject({ forward: null, words: '', down: { by: 5 } });
  });

  it('does not call it missed when the reps were there and the person stopped', () => {
    expect(stepKeys(q({ last: { weight: 205, reps: 5, rir: 3 } }))).toMatchObject({ forward: null, words: '' });
  });

  it('points nowhere when there is nothing lighter', () => {
    expect(stepKeys(q({ weight: 45, last: { weight: 45, reps: 3, rir: 0 } }))).toMatchObject({
      down: null,
      forward: null,
      words: '',
    });
  });

  it('leaves an assisted machine alone, where more weight is less work', () => {
    const last = { weight: 60, reps: 3, rir: 0 };
    expect(stepKeys(q({ equipment: 'assisted_pull_up_machine', weight: 60, last }))).toMatchObject({ forward: null, words: '' });
  });

  it('takes a big lift of the legs up in steps twice as large', () => {
    const last = { weight: 405, reps: 8, rir: 4 };
    expect(stepKeys(q({ weight: 405, last, lowerBody: true })).up).toEqual({ by: 20, to: 425 });
    expect(stepKeys(q({ weight: 405, last })).up).toEqual({ by: 10, to: 415 });
  });
});

describe('the keys of a set in the workout', () => {
  it('goes by the last work set, not by a warm-up or a set still open', () => {
    const e = lift([set(135, 5, 4, { kind: 'warmup' }), set(205, 8, 4), open(205), open(205)]);
    expect(keysFor(e, 1, 205, [], on).words).toBe('First time. Start light.');
    expect(keysFor(e, 3, 205, [lift([set(200, 8, 2)])], on)).toMatchObject({ forward: 'up', up: { to: 215 } });
  });

  it('stops talking after two suggestions passed over, and pointing after four', () => {
    const past = lift([set(205, 8, 2)]);
    const easy = (n: number) => lift([...Array.from({ length: n }, () => set(205, 8, 4)), open(205)]);
    expect(keysFor(easy(2), 2, 205, [past], on).words).toBe('Plenty left. Room for more.');
    expect(keysFor(easy(3), 3, 205, [past], on)).toMatchObject({ forward: 'up', words: '' });
    expect(keysFor(easy(5), 5, 205, [past], on)).toMatchObject({ forward: null, words: '' });
  });

  it('remembers from one workout to the next, and forgets once a suggestion was taken', () => {
    const passed = lift([set(205, 8, 4), set(205, 8, 4), set(205, 8, 4)]);
    const took = lift([set(205, 8, 4), set(215, 8, 2)]);
    const today = lift([set(205, 8, 4), open(205)]);
    expect(keysFor(today, 1, 205, [passed], on).words).toBe('');
    expect(keysFor(today, 1, 205, [took, passed], on).words).toBe('Plenty left. Room for more.');
  });

  it('does not count the next workout starting lighter as a suggestion passed over', () => {
    const one = lift([set(205, 8, 4)]);
    expect(keysFor(lift([set(205, 8, 4), open(205)]), 1, 205, [one, one, one, one, one], on).words).toBe(
      'Plenty left. Room for more.',
    );
  });

  it('works for a lift without a plan', () => {
    const e: LiftExercise = { name: 'Something', sets: [set(50, 5, 2), open(50)] };
    expect(keysFor(e, 1, 50, [e], on)).toMatchObject({ down: { to: 45 }, up: { to: 55 }, words: 'On target' });
  });
});

describe('the nearest weight', () => {
  it('is named when the weight cannot be loaded, and not when it can', () => {
    expect(nearestInstead(207.5, lift([open(205)]), [], S, 'lb')).toBe(205);
    expect(nearestInstead(205, lift([open(205)]), [], S, 'lb')).toBeNull();
  });

  it('is not named for a weight that was lifted before: their gym has it', () => {
    expect(nearestInstead(207.5, lift([open(205)]), [lift([set(207.5, 8)])], S, 'lb')).toBeNull();
    expect(nearestInstead(207.5, lift([set(207.5, 8), open(207.5)]), [], S, 'lb')).toBeNull();
  });
});

describe('effort', () => {
  it('is ten minus the reps left as RPE, and the reps left as RIR', () => {
    expect(EFFORTS.map((n) => effortNumber(n, 'rpe'))).toEqual(['10', '9', '8', '7', '≤6']);
    expect(EFFORTS.map((n) => effortNumber(n, 'rir'))).toEqual(['0', '1', '2', '3', '4+']);
    expect(effortText(2, 'rpe')).toBe('RPE 8');
    expect(effortText(2, 'rir')).toBe('RIR 2');
  });

  it('says in words what a sign would not', () => {
    expect(effortSpoken(4, 'rpe')).toBe('RPE 6 or less');
    expect(effortSpoken(4, 'rir')).toBe('RIR 4 or more');
  });

  it('says nothing for a set without it', () => {
    expect(effortText(null, 'rpe')).toBeNull();
    expect(effortSpoken(undefined, 'rir')).toBeNull();
  });
});
