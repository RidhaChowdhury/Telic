import { coach } from '../coach';
import { secondCard, usualWorkoutMin } from '../context';
import { addDays } from '../dates';
import { DEFAULT_PREFS, DEFAULT_PROFILE, mealFor, sumFood, type FoodEntry, type Profile, type WorkoutSession } from '../log';
import { buildDailyMetrics } from '../metrics';
import { planNotifications, MAX_PER_DAY } from '../notifications';
import { foodTarget } from '../nutrition';
import { dailyPlan, workoutKindOf, type DailyPlan } from '../plan';
import { answer, pendingQuestion, snooze } from '../questions';
import { leastKcal, MAX_LOSS_RATE, shamingWords } from '../safety';
import { scoreHistory } from '../score';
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

describe('daily plan', () => {
  it('prescribes mobility on a recover day', () => {
    const { days, results } = setup();
    const forced: RecoveryResult[] = results.map((r, i) => (i === results.length - 1 ? { ...r, band: 'recover', score: 30 } : r));
    const plan = dailyPlan({
      today: DAY,
      history: days,
      results: forced,
      sessions: [],
      profile: lifter,
      prefs: DEFAULT_PREFS,
      sleepNeedMin: 480,
      now: NOW,
    });
    expect(plan.session.kind).toBe('mobility');
    expect(plan.session.routineId).not.toBeNull();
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

describe('second card', () => {
  const plan: DailyPlan = {
    day: DAY,
    band: 'maintain',
    reasons: [],
    food: null,
    noFood: 'details',
    note: null,
    session: { kind: 'lift', title: 'Moderate lift', detail: '', minutes: 45, routineId: null },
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

  it('does not nudge a workout on a rest day or after training', () => {
    expect(secondCard({ ...base, now: at(DAY, 17), plan: { ...plan, band: 'recover' } })).toBe('food');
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
