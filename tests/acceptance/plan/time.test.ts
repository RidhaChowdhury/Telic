import { exampleDay, exercise, sessionMinutes, sets } from './builder';

/** Every length the first step can be set to. */
const LENGTHS = Array.from({ length: 13 }, (_, i) => 30 + 5 * i);
const setsOf = (minutes: number) => exampleDay(minutes).lifts.reduce((sum, l) => sum + l.sets, 0);

describe('how much fits in a session', () => {
  it('[PLAN-001] 60 minutes hold 5 lifts and 16 sets', () => {
    const day = exampleDay(60);
    expect(day.lifts).toHaveLength(5);
    expect(setsOf(60)).toBe(16);
  });

  it('[PLAN-001] the warm-up is 5 minutes', () => {
    expect(exampleDay(60).warmupMin).toBe(5);
    expect(sessionMinutes([])).toBe(5);
  });

  it.each([
    ['compound', 3.67],
    ['two-muscle', 2.67],
    ['isolation', 2.17],
  ] as const)('[PLAN-001] a set of a %s lift takes %s minutes', (liftType, minutes) => {
    const lift = exercise('one', ['quadriceps'], [], liftType);
    expect(sessionMinutes([sets(lift, 1)])).toBeCloseTo(5 + minutes, 5);
    expect(sessionMinutes([sets(lift, 4)])).toBeCloseTo(5 + 4 * minutes, 5);
  });

  it('[PLAN-001] a day of 7 big sets, 4 middle ones and 6 small ones takes 54.39 minutes', () => {
    const day = [
      sets(exercise('press', ['anterior_deltoid'], [], 'compound'), 4),
      sets(exercise('incline', ['pectoralis_major'], [], 'compound'), 3),
      sets(exercise('dip', ['triceps_brachii'], [], 'two-muscle'), 4),
      sets(exercise('raise', ['lateral_deltoid'], [], 'isolation'), 3),
      sets(exercise('fly', ['pectoralis_major'], [], 'isolation'), 3),
    ];
    expect(sessionMinutes(day)).toBeCloseTo(54.39, 5);
  });

  it.each(LENGTHS)('[PLAN-001] the example day for %s minutes fits in that time', (minutes) => {
    const day = exampleDay(minutes);
    expect(day.lifts.length).toBeGreaterThan(0);
    expect(day.minutes).toBeCloseTo(sessionMinutes(day.lifts), 5);
    expect(day.minutes).toBeLessThanOrEqual(minutes);
  });

  it('[PLAN-001] more time never holds fewer sets, and 90 minutes hold more than 30', () => {
    const counts = LENGTHS.map(setsOf);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(counts.at(-1)).toBeGreaterThan(counts[0]!);
  });
});
