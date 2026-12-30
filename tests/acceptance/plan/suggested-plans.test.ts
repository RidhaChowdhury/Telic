import { checkBody, RECORDS } from '@/contracts/records';
import { LIBRARY, libraryExercise } from '@/data/exercises/library';
import { DEFAULT_LIFTING } from '@/domain/lifting';

import { answers, ids, LIFT_DAYS, suggestPlans, type Answers, type Option, type PlannedLift } from './builder';

const plansFor = (over: Partial<Answers> = {}): readonly Option[] => suggestPlans(answers(over), LIBRARY, ids());
const liftsOf = (options: readonly Option[]): readonly PlannedLift[] =>
  options.flatMap((o) => o.routines.flatMap((r) => r.exercises));

/** Every number of days, for each purpose, in a gym and with nothing. */
const EVERY_PLAN = LIFT_DAYS.flatMap((liftDays) =>
  ([1, 3, 5] as const).flatMap((purpose) => [null, []].map((equipment) => ({ liftDays, purpose, equipment }))),
);

describe.each(LIFT_DAYS.map((liftDays) => [liftDays.length, liftDays] as const))(
  'the plans for %s days a week',
  (_, liftDays) => {
    const options = () => plansFor({ liftDays });

    it('[PLAN-003] there are 1 to 3 of them, each with its own name', () => {
      const names = options().map((o) => o.name);
      expect(names.length).toBeGreaterThanOrEqual(1);
      expect(names.length).toBeLessThanOrEqual(3);
      expect(new Set(names).size).toBe(names.length);
    });

    it('[PLAN-003] exactly one of them fits the week best', () => {
      expect(options().filter((o) => o.best)).toHaveLength(1);
    });

    it('[PLAN-003] each lifts on the days the person chose, and on no other', () => {
      for (const { program, routines } of options()) {
        const known = routines.map((r) => r.id);
        expect(program.days).toHaveLength(7);
        expect(program.days.flatMap((id, day) => (id === null ? [] : [day]))).toEqual(liftDays);
        expect(program.days.filter((id) => id !== null && !known.includes(id))).toEqual([]);
      }
    });

    it('[PLAN-003] each can be saved as the active plan', () => {
      for (const { program, routines } of options()) {
        expect(checkBody('program', program)).toEqual({ ok: true });
        expect(routines.map((r) => checkBody('routine', r))).toEqual(routines.map(() => ({ ok: true })));
      }
    });
  },
);

describe('a plan with no gym and no kit', () => {
  /** The library calls these "bodyweight", but its steps ask for a bench, a box, a wall, a chair, handles or a partner. */
  const NEEDS_MORE = [
    'back-extension',
    'bench-decline-plank-hold',
    'bench-dips',
    'bench-leg-pull-in',
    'box-squat',
    'captains-chair-knee-raise',
    'captains-chair-leg-raise',
    'decline-crunch',
    'decline-push-up',
    'deficit-push-ups',
    'donkey-calf-raise',
    'dragon-flag',
    'handstand-push-ups',
    'hyperextension-hold-bench',
    'incline-push-ups',
    'step-up-to-balance',
    'step-ups',
    'supported-single-leg-stand',
    'triceps-dip-hold-bench',
    'wall-push-ups',
    'wall-sit',
  ];

  it.each(LIFT_DAYS.map((liftDays) => [liftDays.length, liftDays] as const))(
    '[PLAN-004] with %s days a week, every lift needs only a person and a floor',
    (_, liftDays) => {
      const options = plansFor({ liftDays, equipment: [] });
      const lifts = liftsOf(options);
      expect(options.flatMap((o) => o.routines).filter((r) => r.exercises.length === 0)).toEqual([]);
      expect(lifts.length).toBeGreaterThan(0);
      expect(lifts.filter((l) => libraryExercise(l.exerciseId)?.equipment !== 'bodyweight').map((l) => l.name)).toEqual([]);
      expect(lifts.filter((l) => NEEDS_MORE.includes(l.exerciseId)).map((l) => l.name)).toEqual([]);
    },
  );
});

describe('every lift of every plan', () => {
  const lifts = () => EVERY_PLAN.flatMap((a) => liftsOf(plansFor(a)));
  const named = (l: PlannedLift) => l.name;

  it('[PLAN-005] has sets', () => {
    expect(lifts().length).toBeGreaterThan(0);
    expect(
      lifts()
        .filter((l) => !(Number.isInteger(l.sets) && l.sets >= 1))
        .map(named),
    ).toEqual([]);
  });

  it('[PLAN-005] has a rep range', () => {
    expect(
      lifts()
        .filter((l) => !(l.repMin >= 1 && l.repMax >= l.repMin))
        .map(named),
    ).toEqual([]);
  });

  it('[PLAN-005] has a rest', () => {
    // Null is the rest of its kind of lift, from the settings.
    expect(
      lifts()
        .filter((l) => !((l.restSec ?? DEFAULT_LIFTING.restSec[l.liftType]) > 0))
        .map(named),
    ).toEqual([]);
  });

  it('[PLAN-005] has an effort target of 0 to 4 reps left', () => {
    expect(
      lifts()
        .filter((l) => !(l.rir >= 0 && l.rir <= 4))
        .map(named),
    ).toEqual([]);
  });

  it('[PLAN-005] has no weight', () => {
    // stepKg is how much is added later. A plan that is new leaves it to the rule.
    const all = lifts();
    expect(all.filter((l) => l.stepKg !== null).map(named)).toEqual([]);
    expect(all.flatMap((l) => Object.keys(l)).filter((k) => k !== 'stepKg' && /weight|load|kg|lb/i.test(k))).toEqual([]);
    expect(JSON.stringify(all)).not.toMatch(/\d\s?(kg|lb|lbs|pounds|kilos)\b/i);
  });

  it('[PLAN-005] keeps all of that when the plan is saved', () => {
    const routines = plansFor().flatMap((o) => o.routines);
    expect(routines.map((r) => RECORDS.routine.schema.parse(r))).toEqual(routines);
  });
});
