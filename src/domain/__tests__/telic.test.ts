import { coach } from '../coach';
import { secondCard, usualWorkoutMin } from '../context';
import { addDays } from '../dates';
import { buildExercises, DEFAULT_LIFTING, isLighter, lighterMinutes, lighterName, planFor, workSets } from '../lifting';
import { sessionLoad } from '../load';
import {
  DEFAULT_PREFS,
  DEFAULT_PROFILE,
  mealFor,
  sumFood,
  type FoodEntry,
  type LiftSet,
  type Profile,
  type WorkoutSession,
} from '../log';
import { buildDailyMetrics } from '../metrics';
import { planNotifications, MAX_PER_DAY } from '../notifications';
import { foodTarget } from '../nutrition';
import { dailyPlan, skippedYesterday, workoutKindOf, type DailyPlan } from '../plan';
import { answer, pendingQuestion, snooze } from '../questions';
import { leastKcal, MAX_LOSS_RATE, shamingWords } from '../safety';
import { scoreHistory } from '../score';
import type { TodayInput } from '../today';
import { DEFAULT_SETTINGS, type RecoveryResult } from '../types';
import { expandRoutine, formatSeconds, ROUTINES, routineSeconds, volumeKg } from '../workout';
import { at, steadyRaw } from './helpers';

const DAY = '2026-12-17';
const NOW = at(DAY, 9);

const lifter: Profile = {
  ...DEFAULT_PROFILE,
  sex: 'male',
  birthYear: 2003,
  heightCm: 178,
  weightKg: 91,
  goal: 'lose',
  intensity: 'steady',
  focus: 'hybrid',
};

const beginner: Profile = {
  ...DEFAULT_PROFILE,
  sex: 'female',
  birthYear: 2000,
  heightCm: 152,
  weightKg: 50,
  targetWeightKg: 45,
  goal: 'lose',
  intensity: 'push',
  activity: 'low',
  focus: 'general',
};

describe('food targets and guardrails', () => {
  it('returns null until the profile has sex, age, height and weight', () => {
    expect(foodTarget(DEFAULT_PROFILE, 0, NOW)).toBeNull();
  });

  it('never prescribes below the calorie floor or resting energy', () => {
    const t = foodTarget(beginner, 0, NOW)!;
    expect(t.kcal).toBeGreaterThanOrEqual(leastKcal({ sex: 'female', restingKcal: null }));
    expect(t.kcal).toBeGreaterThanOrEqual(t.restingKcal);
    expect(t.floored).toBe(true);
    expect(t.reason).toMatch(/minimum/);
  });

  it('never plans more than 1% of body weight lost per week', () => {
    for (const intensity of ['gentle', 'steady', 'push'] as const) {
      const t = foodTarget({ ...lifter, intensity }, 0, NOW)!;
      expect(-t.weeklyChangeKg).toBeLessThanOrEqual(MAX_LOSS_RATE * lifter.weightKg! + 0.01);
    }
  });

  it('plans no loss for someone at or under a body mass index of 18.5, and says so', () => {
    const light = { ...beginner, weightKg: 42, targetWeightKg: 40 };
    const t = foodTarget(light, 0, NOW)!;
    expect(t.kcal).toBe(foodTarget({ ...light, goal: 'maintain' }, 0, NOW)!.kcal);
    expect(t.weeklyChangeKg).toBeGreaterThanOrEqual(0);
    expect(t.reason).toMatch(/holds your weight/);
  });

  it('gives no target in the year someone turns 18, because their birthday may be ahead', () => {
    expect(foodTarget({ ...lifter, birthYear: 2008 }, 0, NOW)).toBeNull();
    expect(foodTarget({ ...lifter, birthYear: 2007 }, 0, NOW)).not.toBeNull();
  });

  it('defaults to a gentle 0.5% a week at steady intensity', () => {
    const t = foodTarget(lifter, 0, NOW)!;
    expect(t.weeklyChangeKg).toBeCloseTo(-0.005 * 91, 1);
  });

  it('plans 1.8 g of protein per kg of today’s weight, whatever the goal is', () => {
    for (const goal of ['lose', 'maintain', 'gain'] as const)
      expect(foodTarget({ ...lifter, goal, targetWeightKg: 70 }, 0, NOW)!.proteinG).toBe(165);
  });

  it('adds energy on training days and holds at the target weight', () => {
    const rest = foodTarget(lifter, 0, NOW)!;
    const train = foodTarget(lifter, 60, NOW)!;
    expect(train.kcal).toBeGreaterThan(rest.kcal);
    const atGoal = foodTarget({ ...lifter, targetWeightKg: 95 }, 0, NOW)!;
    expect(atGoal.weeklyChangeKg).toBeCloseTo(0, 1);
  });
});

function setup(lastDayOverride?: (raw: ReturnType<typeof steadyRaw>) => void) {
  const raw = steadyRaw(DAY, 40);
  lastDayOverride?.(raw);
  const days = buildDailyMetrics(raw, addDays(DAY, -39), DAY);
  const results = scoreHistory(days, DEFAULT_SETTINGS);
  return { days, results };
}

type PlanOfDay = Pick<TodayInput, 'planned' | 'choices'>;

describe('daily plan', () => {
  it('keeps the session on a low day, as on an ordinary one', () => {
    const { days, results } = setup();
    const on = (band: RecoveryResult['band']) =>
      dailyPlan({
        today: DAY,
        history: days,
        results: results.map((r, i) => (i === results.length - 1 ? { ...r, band } : r)),
        sessions: [],
        profile: lifter,
        prefs: DEFAULT_PREFS,
        sleepNeedMin: 480,
        now: NOW,
      });
    expect(on('recover').session).toEqual(on('maintain').session);
    expect(on('recover').session.kind).toBe('lift');
    // The food goes with the plan, not with the score.
    expect(on('recover').food).toEqual(on('maintain').food);
  });

  it('asks about yesterday when nothing was done, unless that day said to rest', () => {
    const { days, results } = setup();
    const y = addDays(DAY, -1);
    const history = days.map((d) => ({ ...d, workouts: [] }));
    const on = (band: RecoveryResult['band']) => results.map((r) => (r.day === y ? { ...r, band } : r));
    const asks = (scores: readonly RecoveryResult[], sessions: readonly WorkoutSession[] = [], plan: PlanOfDay | null = null) =>
      skippedYesterday(DAY, scores, history, sessions, plan);
    expect(asks(on('maintain'))).toBe(true);
    // Until the new Today is there, the line beside a low score says "Rest day."
    expect(asks(on('recover'))).toBe(false);
    // No score, no call, so nothing was asked of that day.
    expect(asks(on(null))).toBe(false);
    expect(asks([])).toBe(false);

    const boulder: PlanOfDay['planned'][number] = {
      id: 'climb',
      day: y,
      order: 0,
      sportId: 'climb',
      routineId: null,
      title: 'Boulder',
      minutes: 90,
      effort: null,
      fixed: false,
      status: 'planned',
      offer: null,
    };
    const planned = [boulder];
    const skip = { day: y, sportId: 'climb', plannedId: 'climb', pick: 'full', routineId: null, skipped: true } as const;
    expect(asks([], [], { planned, choices: [] })).toBe(true);
    // With a plan, the score has no say.
    expect(asks(on('recover'), [], { planned, choices: [] })).toBe(true);
    expect(asks([], [], { planned, choices: [skip] })).toBe(false);
    expect(asks([], [], { planned, choices: [skip, { ...skip, skipped: false }] })).toBe(true);
    expect(asks([], [], { planned: [{ ...boulder, status: 'done' }], choices: [] })).toBe(false);
    // A rest day in the plan, whatever the score was.
    expect(asks(on('push'), [], { planned: [], choices: [] })).toBe(false);
    const run = { day: y, kind: 'run', endedAt: 'x' } as WorkoutSession;
    expect(asks([], [run], { planned, choices: [] })).toBe(false);
  });

  it('after a day without training, does what the person chose: moves it, or keeps today moderate', () => {
    const { days, results } = setup();
    const on = (onSkippedWorkout: 'push' | 'adjust') =>
      dailyPlan({
        today: DAY,
        history: days.map((d) => ({ ...d, workouts: [] })),
        results: results.map((r) => ({ ...r, band: r.day === DAY ? 'push' : 'maintain' })),
        sessions: [],
        profile: lifter,
        prefs: { ...DEFAULT_PREFS, onSkippedWorkout },
        sleepNeedMin: 480,
        now: NOW,
      });
    expect(on('push')).toMatchObject({ session: { title: 'Heavy lift' }, note: expect.stringMatching(/moves to today/) });
    expect(on('adjust')).toMatchObject({ session: { title: 'Steady lift' }, note: expect.stringMatching(/stays moderate/) });
  });

  it('alternates lift and run for a hybrid athlete', () => {
    const { days, results } = setup();
    const lift: WorkoutSession = {
      id: 'a',
      kind: 'lift',
      title: 'Lift',
      day: addDays(DAY, -1),
      startedAt: at(addDays(DAY, -1), 18).toISOString(),
      endedAt: at(addDays(DAY, -1), 19).toISOString(),
      exercises: [],
      run: null,
      mobility: null,
      notes: '',
    };
    const plan = dailyPlan({
      today: DAY,
      history: days,
      results,
      sessions: [lift],
      profile: lifter,
      prefs: DEFAULT_PREFS,
      sleepNeedMin: 480,
      now: NOW,
    });
    expect(plan.session.kind).toBe('run');
  });

  it('explains itself with reasons and a food target', () => {
    const { days, results } = setup();
    const plan = dailyPlan({
      today: DAY,
      history: days,
      results,
      sessions: [],
      profile: lifter,
      prefs: DEFAULT_PREFS,
      sleepNeedMin: 480,
      now: NOW,
    });
    expect(plan.reasons.map((r) => r.id)).toEqual(expect.arrayContaining(['hrv', 'sleep']));
    expect(plan.food?.kcal).toBeGreaterThan(0);
  });

  it('trims after an over day only when the user asked for that, and never through the floor', () => {
    const { days, results } = setup();
    const base = { today: DAY, history: days, results, sessions: [], sleepNeedMin: 480, now: NOW };
    const letGo = dailyPlan({
      ...base,
      profile: lifter,
      prefs: { ...DEFAULT_PREFS, onMissedFood: 'let-go' },
      overYesterdayKcal: 600,
    });
    const tighten = dailyPlan({
      ...base,
      profile: lifter,
      prefs: { ...DEFAULT_PREFS, onMissedFood: 'tighten' },
      overYesterdayKcal: 600,
    });
    expect(tighten.food!.kcal).toBe(letGo.food!.kcal - 200);
    const floored = dailyPlan({
      ...base,
      profile: beginner,
      prefs: { ...DEFAULT_PREFS, onMissedFood: 'tighten' },
      overYesterdayKcal: 600,
    });
    expect(floored.food!.kcal).toBeGreaterThanOrEqual(leastKcal({ sex: 'female', restingKcal: null }));
  });

  it('classifies imported Apple Health workouts', () => {
    expect(workoutKindOf('Running')).toBe('run');
    expect(workoutKindOf('Traditional strength training')).toBe('lift');
    expect(workoutKindOf('Yoga')).toBe('mobility');
    expect(workoutKindOf('Cycling')).toBeNull();
  });
});

describe('a lighter workout', () => {
  const squat = planFor(
    {
      id: 'squat',
      name: 'Squat',
      liftType: 'compound',
      equipment: 'barbell',
      lowerBody: true,
      primaryMuscles: [],
      secondaryMuscles: [],
    },
    'squat',
    4,
  );
  const done = (weightKg: number, reps: number): LiftSet => ({ weightKg, reps, done: true, kind: 'work', rir: 1 });
  const lastTime = (sets: readonly LiftSet[]): WorkoutSession => ({
    id: 'last',
    kind: 'lift',
    title: 'Legs',
    day: addDays(DAY, -7),
    startedAt: at(addDays(DAY, -7), 18).toISOString(),
    endedAt: at(addDays(DAY, -7), 19).toISOString(),
    exercises: [{ name: 'Squat', exerciseId: 'squat', plan: squat, sets }],
    run: null,
    mobility: null,
    notes: '',
  });
  const build = (sets: readonly LiftSet[], over: Partial<Parameters<typeof buildExercises>[0]> = {}) => {
    const built = buildExercises({
      plans: [squat],
      sessions: sets.length ? [lastTime(sets)] : [],
      unit: 'kg',
      settings: DEFAULT_LIFTING,
      ...over,
    })[0]!;
    return { reason: built.reason, work: workSets(built.exercise.sets).map((s) => [s.weightKg, s.reps]) };
  };
  /** Every set at the top of 6 to 8, so a full workout adds weight. */
  const TOPPED = [done(100, 8), done(100, 8), done(95, 8), done(90, 8)];

  it('asks for what was done last time, set by set, with one set less', () => {
    expect(build(TOPPED).reason).toBe('add-weight');
    expect(build(TOPPED, { lighter: true })).toEqual({
      reason: 'held',
      work: [
        [100, 8],
        [100, 8],
        [95, 8],
      ],
    });
    // Fewer sets last time: the last one again.
    expect(build([done(100, 5)], { lighter: true }).work).toEqual([
      [100, 5],
      [100, 5],
      [100, 5],
    ]);
  });

  it('knows no weight for a lift that was never done', () => {
    expect(build([], { lighter: true })).toEqual({ reason: 'first-time', work: Array(3).fill([null, null]) });
  });

  it('holds a lift that is added to it, with all of its sets', () => {
    const added = build(TOPPED, { hold: true });
    expect(added.reason).toBe('held');
    expect(added.work.map(([kg]) => kg)).toEqual([100, 100, 95, 90]);
  });

  it('never goes up in the easy week of a block either, not even to the empty bar', () => {
    const block = { weeks: 4, week: 4, done: [] };
    const top = (kg: number, lighter: boolean) => build([done(kg, 8)], { block, lighter }).work[0]![0];
    expect(top(100, true)).toBe(90);
    expect(top(15, true)).toBe(15);
    expect(top(15, false)).toBe(15);
  });

  it('never asks for more reps than the full workout of that day', () => {
    const block = { weeks: 4, week: 4, done: [] };
    const both = (sets: readonly LiftSet[], over: object = {}) =>
      [false, true].map((lighter) => build(sets, { plans: [{ ...squat, sets: 2 }], lighter, ...over }).work);
    // The easy week goes back to the bottom of 6 to 8. With one set left, there is none to take off.
    expect(both([done(100, 8), done(100, 8)], { block })).toEqual([[[92.5, 6]], [[90, 6]]]);
    // Fewer reps than that last time stay fewer.
    expect(both([done(100, 5), done(100, 5)], { block })).toEqual([[[90, 6]], [[90, 5]]]);
    // More reps than the range, on one set only: the full workout goes back to 8 at the same weight.
    expect(both([done(100, 10), done(100, 7)])).toEqual([
      [
        [100, 8],
        [100, 8],
      ],
      [[100, 8]],
    ]);
  });

  it('is known by its record, its name and its minutes', () => {
    const from = { programId: null, routineId: 'legs', dayIndex: null, week: null, deload: false };
    expect([{ ...from, lighter: true }, from, null, undefined].map((program) => isLighter({ program }))).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect(lighterName('Upper')).toBe('Lighter Upper');
    expect([52, 10, 5, 3, 0].map(lighterMinutes)).toEqual([40, 10, 5, 3, 0]);
  });
});

describe('second card', () => {
  const plan: DailyPlan = {
    day: DAY,
    band: 'maintain',
    reasons: [],
    food: null,
    noFood: 'details',
    note: null,
    session: { kind: 'lift', title: 'Steady lift', detail: '', minutes: 45, routineId: null },
  };
  const base = {
    focus: null,
    atGym: false,
    openSession: null,
    trainedToday: false,
    plan,
    recovery: null,
    workoutMin: 17 * 60 + 45,
  } as const;

  it('shows recovery in the morning until it has been seen', () => {
    expect(secondCard({ ...base, now: at(DAY, 7, 30) })).toBe('recovery');
    expect(secondCard({ ...base, now: at(DAY, 7, 30), recovery: { day: DAY, viewedAt: 'x', feel: 4, waterMl: 0 } })).toBe('food');
  });

  it('shows the workout near workout time, at the gym, or from a notification', () => {
    expect(secondCard({ ...base, now: at(DAY, 16, 30) })).toBe('workout');
    expect(secondCard({ ...base, now: at(DAY, 13), atGym: true })).toBe('workout');
    expect(secondCard({ ...base, now: at(DAY, 13), focus: 'workout' })).toBe('workout');
    expect(secondCard({ ...base, now: at(DAY, 13) })).toBe('food');
  });

  it('shows the workout on a low day too, and not after training', () => {
    expect(secondCard({ ...base, now: at(DAY, 17), plan: { ...plan, band: 'recover' } })).toBe('workout');
    expect(secondCard({ ...base, now: at(DAY, 17), trainedToday: true })).toBe('food');
  });

  it('always offers to resume an open session', () => {
    const open = { id: 's' } as WorkoutSession;
    expect(secondCard({ ...base, now: at(DAY, 7), focus: 'recovery', openSession: open })).toBe('resume-workout');
  });

  it('infers the usual workout time from recent sessions', () => {
    const { days } = setup();
    const sessions = [1, 2, 3].map((i) => ({
      id: String(i),
      kind: 'lift',
      title: '',
      day: addDays(DAY, -i),
      startedAt: at(addDays(DAY, -i), 17, 30 + i).toISOString(),
      endedAt: null,
      exercises: [],
      run: null,
      mobility: null,
      notes: '',
    })) as WorkoutSession[];
    expect(usualWorkoutMin(null, days, sessions)).toBe(17 * 60 + 32);
    expect(usualWorkoutMin('06:15', days, sessions)).toBe(6 * 60 + 15);
  });
});

describe('notifications', () => {
  const args = {
    wakeMin: 7 * 60 + 30,
    workoutMin: 17 * 60 + 45,
    restDay: false,
    gymGeofence: false,
    bedtimeMin: 22 * 60 + 30,
    sessionTitle: 'Heavy lift',
  };

  it('never schedules more than three, whatever the setting', () => {
    expect(planNotifications({ ...args, perDay: 10 }).length).toBeLessThanOrEqual(MAX_PER_DAY);
  });

  it('defaults to the morning card and the workout nudge', () => {
    expect(planNotifications({ ...args, perDay: 2 }).map((n) => n.kind)).toEqual(['morning', 'workout']);
  });

  it('holds a slot for gym arrival instead of adding one', () => {
    expect(planNotifications({ ...args, perDay: 2, gymGeofence: true }).map((n) => n.kind)).toEqual(['morning']);
  });
});

describe('coach questions', () => {
  it('asks once, then remembers the answer', () => {
    const q = pendingQuestion({ today: DAY, prefs: DEFAULT_PREFS, skippedYesterday: true, overYesterdayKcal: null });
    expect(q?.id).toBe('skipped-workout');
    const prefs = answer(DEFAULT_PREFS, 'skipped-workout', 'adjust');
    expect(prefs.onSkippedWorkout).toBe('adjust');
    expect(pendingQuestion({ today: DAY, prefs, skippedYesterday: true, overYesterdayKcal: null })).toBeNull();
  });

  it('respects "ask me later" for three days', () => {
    const prefs = snooze(DEFAULT_PREFS, 'missed-food', DAY);
    const args = { prefs, skippedYesterday: false, overYesterdayKcal: 500 };
    expect(pendingQuestion({ ...args, today: addDays(DAY, 1) })).toBeNull();
    expect(pendingQuestion({ ...args, today: addDays(DAY, 3) })?.id).toBe('missed-food');
  });

  it('never uses shaming language', () => {
    const { days, results } = setup();
    const strings: string[] = [];
    const q1 = pendingQuestion({ today: DAY, prefs: DEFAULT_PREFS, skippedYesterday: true, overYesterdayKcal: null })!;
    const q2 = pendingQuestion({ today: DAY, prefs: DEFAULT_PREFS, skippedYesterday: false, overYesterdayKcal: 800 })!;
    strings.push(q1.text, q2.text, ...q1.options.map((o) => o.label), ...q2.options.map((o) => o.label));
    for (const band of ['push', 'maintain', 'recover'] as const) {
      const forced = results.map((r, i) => (i === results.length - 1 ? { ...r, band } : r));
      const d = coach(days, forced, DEFAULT_SETTINGS);
      strings.push(d.call, d.training, ...d.lines.map((l) => l.text));
      for (const profile of [
        lifter,
        beginner,
        { ...lifter, focus: 'running' as const },
        { ...lifter, focus: 'general' as const },
      ]) {
        const p = dailyPlan({
          today: DAY,
          history: days,
          results: forced,
          sessions: [],
          profile,
          prefs: DEFAULT_PREFS,
          sleepNeedMin: 480,
          now: NOW,
        });
        strings.push(p.session.title, p.session.detail, p.food?.reason ?? '', ...p.reasons.map((r) => r.label));
      }
    }
    expect(strings.flatMap(shamingWords)).toEqual([]);
  });
});

describe('the load of a session', () => {
  const swim = {
    id: 's',
    kind: 'sport',
    title: 'Swim',
    day: DAY,
    startedAt: at(DAY, 7).toISOString(),
    endedAt: at(DAY, 8).toISOString(),
    exercises: [],
    run: null,
    mobility: null,
    notes: '',
    sportId: 'swim',
  } as const;

  it('is minutes times effort, and says when the effort is a guess', () => {
    const effort = { value: 7, guessed: false };
    expect(sessionLoad({ ...swim, effort }, null)).toEqual({ load: 420, effort });
    expect(sessionLoad({ ...swim, sport: { minutes: 45, style: null } }, { effort: 'hard' })).toEqual({
      load: 360,
      effort: { value: 8, guessed: true },
    });
    expect(sessionLoad({ ...swim, run: { distanceKm: 5, durationSec: 1800 } }, { effort: null })?.load).toBe(150);
    expect(sessionLoad({ ...swim, endedAt: null }, null)).toBeNull();
  });
});

describe('loggers', () => {
  it('counts volume from ticked sets only', () => {
    expect(
      volumeKg([
        {
          name: 'x',
          sets: [
            { weightKg: 100, reps: 5, done: true },
            { weightKg: 100, reps: 5, done: false },
          ],
        },
      ]),
    ).toBe(500);
  });

  it('sums food and picks the meal from the clock', () => {
    const e = (kcal: number, q: number): FoodEntry => ({
      id: String(kcal),
      day: DAY,
      at: '',
      meal: 'lunch',
      quantity: q,
      source: 'quick',
      item: {
        key: 'k',
        name: 'n',
        brand: null,
        servingLabel: '1',
        barcode: null,
        perServing: { kcal, proteinG: 10, carbsG: null, fatG: null },
      },
    });
    expect(sumFood([e(200, 1.5), e(100, 1)])).toMatchObject({ kcal: 400, proteinG: 25, entries: 2 });
    expect(mealFor(at(DAY, 8))).toBe('breakfast');
    expect(mealFor(at(DAY, 12))).toBe('lunch');
    expect(mealFor(at(DAY, 16))).toBe('snack');
    expect(mealFor(at(DAY, 19))).toBe('dinner');
  });

  it('formats timers', () => {
    expect(formatSeconds(272)).toBe('4:32');
    expect(formatSeconds(3725)).toBe('1:02:05');
  });
});

describe('mobility timers', () => {
  it('runs per-side holds twice', () => {
    const r = ROUTINES[0]!;
    const holds = expandRoutine(r);
    expect(holds.reduce((a, h) => a + h.seconds, 0)).toBe(routineSeconds(r));
    expect(holds[0]?.name).toMatch(/left$/);
  });
});
