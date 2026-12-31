import { checkBody } from '@/contracts/records';
import { DEFAULT_LIFTING, type LiftType } from '@/domain/lifting';
import { estimateMinutes } from '@/domain/lifting/programEdit';

import {
  ALL,
  days,
  fit,
  fitOne,
  hurting,
  ids,
  known,
  lifting,
  LISTED,
  LOWER,
  only,
  PUSH,
  routine,
  sport,
  TODAY,
  TOMORROW,
  UPPER,
  type Fitted,
} from './week';

/** How long the lifts take, worked out the way Lift shows it. */
const lasts = (s: Fitted) =>
  estimateMinutes(
    s.lifts,
    s.lifts.map((l) => l.sets),
    DEFAULT_LIFTING,
  );
const SIZE: Readonly<Record<LiftType, number>> = { compound: 3, 'two-muscle': 2, isolation: 1 };
const size = (id: string) => SIZE[known(id).liftType];

describe('30 minutes today', () => {
  const upper = lifting(TODAY, UPPER);

  it('[COACH-009] keeps both big lifts of the day', () => {
    expect(lasts(fitOne(upper)!)).toBeGreaterThan(30);
    expect(ids(fitOne(upper, [only(30)]))!.slice(0, 2)).toEqual(['bench-press', 'weighted-pull-up']);
  });

  it('[COACH-009] keeps the big lift when the workout starts with small ones', () => {
    const day = routine('small-first', [
      ['cable-curl', 4],
      ['lateral-raise', 4],
      ['tricep-pushdown', 4],
      ['squat', 4],
    ]);
    expect(ids(fitOne(lifting(TODAY, day), [only(30)], { routines: [day] }))).toContain('squat');
  });

  it('[COACH-009] changes nothing tomorrow, not even the same workout', () => {
    const plan = [upper, lifting(TOMORROW, UPPER), sport(TOMORROW, 'climb'), lifting('2026-12-24', LOWER)];
    const later = (sessions: readonly Fitted[]) => sessions.filter((s) => s.day !== TODAY);
    expect(later(fit(plan, [only(30)]))).toEqual(later(fit(plan)));
  });

  it('[COACH-009] is for one day: a week later the workout is whole again', () => {
    const plan = [lifting('2026-12-29', UPPER)];
    expect(fit(plan, [only(30)])).toEqual(fit(plan));
  });

  it('[COACH-009] fits for somebody who rests 5 minutes', () => {
    const day = { ...UPPER, exercises: UPPER.exercises.map((e) => ({ ...e, restSec: 300 })) };
    const today = fitOne(upper, [only(30)], { routines: [day] })!;
    expect(ids(today)).toContain('bench-press');
    expect(lasts(today)).toBeLessThanOrEqual(30);
  });

  it('[COACH-009] fits a session of another sport too', () => {
    const today = fitOne(sport(TODAY, 'climb'), [only(30)])!;
    expect(today.minutes).toBeLessThanOrEqual(30);
    expect(today.minutes).toBeGreaterThan(0);
  });

  it('[COACH-009] leaves a session that is short enough as it was', () => {
    const yoga = sport(TODAY, 'yoga', { minutes: 20, effort: 'easy' });
    expect(fitOne(yoga, [only(30)])).toEqual(fitOne(yoga));
  });

  it('[COACH-009] is for the whole day when there are two sessions', () => {
    const today = fit([upper, sport(TODAY, 'climb', { order: 1 })], [only(30)]);
    expect(today.length).toBeGreaterThan(0);
    expect(today.reduce((sum, s) => sum + s.minutes!, 0)).toBeLessThanOrEqual(30);
  });

  it('[COACH-009] leaves a session that is already done as it was', () => {
    const done = [lifting(TODAY, UPPER, { status: 'done' })];
    expect(fit(done, [only(30)])).toEqual(fit(done));
  });

  it('[COACH-004] with a sore shoulder, its lifts are still out', () => {
    const today = fitOne(lifting(TODAY, ALL), [hurting('shoulder'), only(30)])!;
    expect(today.lifts.length).toBeGreaterThan(0);
    expect(ids(today)!.filter((id) => LISTED.shoulder.includes(id))).toEqual([]);
  });

  it('[COACH-009] adds nothing to a rest day', () => {
    expect(fit([], [only(30)])).toEqual([]);
  });

  it('[COACH-009] can be stored', () => {
    expect(checkBody('situation', only(30))).toEqual({ ok: true });
  });
});

const DAYS = [15, 20, 30, 45].flatMap((minutes) =>
  [UPPER, LOWER, PUSH, ALL].map((workout) => [minutes, workout.name, workout] as const),
);
describe.each(DAYS)('%i minutes today, with %s planned', (minutes, _, workout) => {
  const today = () => fitOne(lifting(TODAY, workout), [only(minutes)])!;

  it('[COACH-009] what is left fits, and it is not nothing', () => {
    expect(today().lifts.length).toBeGreaterThan(0);
    expect(lasts(today())).toBeLessThanOrEqual(minutes);
    expect(today().minutes).toBeLessThanOrEqual(minutes);
  });

  it('[COACH-009] no lift is out while a smaller one is kept', () => {
    const kept = ids(today())!;
    const out = workout.exercises.map((e) => e.exerciseId).filter((id) => !kept.includes(id));
    expect(Math.min(...kept.map(size))).toBeGreaterThanOrEqual(Math.max(0, ...out.map(size)));
  });

  it('[COACH-009] no lift has more sets than planned, and none is new', () => {
    const planned = new Map(workout.exercises.map((e) => [e.exerciseId, e.sets]));
    expect(today().lifts.filter((l) => l.sets < 1 || l.sets > (planned.get(l.exerciseId) ?? 0))).toEqual([]);
  });
});

describe('more time than the plan needs', () => {
  it('[COACH-009] changes nothing', () => {
    const plan = [lifting(TODAY, UPPER), ...days(TOMORROW, 2).map((day) => sport(day, 'climb'))];
    expect(fit(plan, [only(180)])).toEqual(fit(plan));
  });
});
