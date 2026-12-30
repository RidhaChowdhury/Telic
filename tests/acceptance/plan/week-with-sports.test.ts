import { checkBody, type BodyOf } from '@/contracts/records';

import { suggestWeek } from './builder';

const climbing = (timesAWeek: number, fixedDays: readonly number[] = []) => ({
  id: 'climb',
  name: 'Climbing',
  timesAWeek,
  fixedDays,
});
const LIFTING = { id: 'lift', name: 'Lifting', timesAWeek: 1, fixedDays: [] };

const daysOf = (week: BodyOf<'week'>, sportId: string) =>
  week.days.flatMap((sessions, day) => (sessions.some((s) => s.sportId === sportId) ? [day] : []));
/** The week repeats, so Sunday is beside Monday. */
const beside = (a: number, b: number) => (a - b + 7) % 7 === 1 || (b - a + 7) % 7 === 1;

/** Every way to climb on some days of the week and not on all: 126. */
const FIXED = Array.from({ length: 126 }, (_, i) => [0, 1, 2, 3, 4, 5, 6].filter((day) => (i + 1) & (1 << day)));

describe('a week with climbing first and one lifting day', () => {
  it.each([1, 2])('[SPORT-016] climbing %s times a week, the lifting day is not beside a climbing day', (times) => {
    const week = suggestWeek([climbing(times), LIFTING]);
    const [climbs, lifts] = [daysOf(week, 'climb'), daysOf(week, 'lift')];
    expect(checkBody('week', week)).toEqual({ ok: true });
    expect(climbs).toHaveLength(times);
    expect(lifts).toHaveLength(1);
    expect(climbs.filter((day) => day === lifts[0] || beside(day, lifts[0]!))).toEqual([]);
  });

  it('[SPORT-016] climbing fixed on Monday and Thursday leaves only Saturday: Sunday is beside Monday', () => {
    expect(daysOf(suggestWeek([climbing(2, [0, 3]), LIFTING]), 'lift')).toEqual([5]);
  });

  it('[SPORT-016] wherever climbing is fixed, the lifting day keeps clear of it when a free day allows that', () => {
    const wrong = FIXED.filter((climbs) => {
      const clear = [0, 1, 2, 3, 4, 5, 6].filter((d) => !climbs.includes(d) && !climbs.some((c) => beside(c, d)));
      const lift = daysOf(suggestWeek([climbing(climbs.length, climbs), LIFTING]), 'lift');
      return clear.length > 0 && !(lift.length === 1 && clear.includes(lift[0]!));
    });
    expect(wrong).toEqual([]);
  });

  it('[SPORT-016] when no free day avoids it, there is still a lifting day, and climbing stays where it is fixed', () => {
    const week = suggestWeek([climbing(3, [0, 2, 4]), LIFTING]);
    expect(daysOf(week, 'climb')).toEqual([0, 2, 4]);
    expect(daysOf(week, 'lift')).toHaveLength(1);
    expect([1, 3, 5, 6]).toContain(daysOf(week, 'lift')[0]);
  });
});
