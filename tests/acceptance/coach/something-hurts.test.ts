import { checkBody } from '@/contracts/records';
import { BODY_PARTS } from '@/contracts/safety';

import {
  ALL,
  DAY_7,
  DAY_8,
  days,
  daysOf,
  fit,
  fitOne,
  hurting,
  ids,
  lifting,
  LISTED,
  LOADED,
  LOWER,
  PUSH,
  routine,
  somethingHurts,
  sport,
  SPORTS,
  TODAY,
  TOMORROW,
  UPPER,
} from './week';

describe.each(BODY_PARTS)('something hurts: %s', (part) => {
  const situation = hurting(part);

  it('[COACH-004] the lifts on its list are out, and the others stay as they were', () => {
    const before = fitOne(lifting(TODAY, ALL))!;
    const after = fitOne(lifting(TODAY, ALL), [situation])!;
    expect(before.lifts).toHaveLength(25);
    expect(after.lifts).toEqual(before.lifts.filter((l) => !LISTED[part].includes(l.exerciseId)));
  });

  const { hard, little } = LOADED[part];
  const plan = SPORTS.map((id) => sport(TODAY, id));
  const after = () => fit(plan, [situation]);

  it('[COACH-004] a session of another sport that loads it hard is taken out', () => {
    expect(after().map((s) => s.sportId)).toEqual(SPORTS.filter((id) => !hard.includes(id)));
  });

  it('[COACH-004] a session of another sport that loads it a little is easy, and not longer', () => {
    const eased = after().filter((s) => little.some((id) => id === s.sportId));
    expect(eased.map((s) => s.effort)).toEqual(little.map(() => 'easy'));
    expect(eased.filter((s) => s.minutes! <= 0 || s.minutes! > 90)).toEqual([]);
  });

  it('[COACH-004] a session of another sport that does not load it stays as it was', () => {
    const free = (s: { sportId: string }) => ![...hard, ...little].some((id) => id === s.sportId);
    expect(after().filter(free)).toEqual(fit(plan).filter(free));
  });

  it('[COACH-004] the line about seeing a doctor is there', () => {
    expect(somethingHurts({ id: 'hurts-1', part, day: TODAY }).note).toBe(
      'Pain that lasts or gets worse: see a doctor or physio.',
    );
  });

  it('[COACH-004] can be stored', () => {
    expect(checkBody('situation', situation)).toEqual({ ok: true });
  });
});

describe('a sore shoulder, set today', () => {
  const shoulder = hurting('shoulder');
  const benchDays = (first: string, count: number, set: string) =>
    daysOf(
      fit(
        days(first, count).map((day) => lifting(day, UPPER)),
        [hurting('shoulder', set)],
      ).filter((s) => ids(s)!.includes('bench-press')),
    );

  it('[COACH-004] keeps the lifts out for 7 days, today counted, and they are back on the eighth', () => {
    expect(benchDays(TODAY, 9, TODAY)).toEqual([DAY_8, '2026-12-30']);
  });

  it('[COACH-004] changes no day before it was set', () => {
    expect(benchDays(TODAY, 3, '2026-12-24')).toEqual([TODAY, TOMORROW]);
  });

  it('[COACH-004] counts 7 days over the new year', () => {
    expect(benchDays('2026-12-29', 8, '2026-12-29')).toEqual(['2027-01-05']);
  });

  it('[COACH-004] keeps other sports that load it out or easy for the same 7 days', () => {
    const at = [TODAY, DAY_7, DAY_8];
    expect(
      daysOf(
        fit(
          at.map((day) => sport(day, 'swim')),
          [shoulder],
        ),
      ),
    ).toEqual([DAY_8]);
    expect(
      fit(
        at.map((day) => sport(day, 'climb')),
        [shoulder],
      ).map((s) => s.effort),
    ).toEqual(['easy', 'easy', 'hard']);
  });

  it('[COACH-004] a day with no lift left becomes rest', () => {
    expect(fit([lifting(TODAY, PUSH), lifting(TOMORROW, LOWER)], [shoulder]).map((s) => s.title)).toEqual(['lower']);
  });

  it('[COACH-004] a day with one lift left becomes rest', () => {
    const day = routine('arms', [
      ['bench-press', 4],
      ['lateral-raise', 3],
      ['tricep-pushdown', 3],
    ]);
    expect(fit([lifting(TODAY, day)], [shoulder], { routines: [day] })).toEqual([]);
  });

  it('[COACH-004] a day with two lifts left stays', () => {
    const day = routine('three', [
      ['bench-press', 4],
      ['weighted-pull-up', 3],
      ['tricep-pushdown', 3],
    ]);
    expect(ids(fitOne(lifting(TODAY, day), [shoulder], { routines: [day] }))).toEqual(['weighted-pull-up', 'tricep-pushdown']);
  });

  it('[COACH-004] a day that never had more than one lift, and not one that loads it, stays', () => {
    const day = routine('one', [['squat', 5]]);
    expect(ids(fitOne(lifting(TODAY, day), [shoulder], { routines: [day] }))).toEqual(['squat']);
  });

  it('[COACH-004] a ride on the day whose lifts are all out stays', () => {
    const sessions = fit([lifting(TODAY, PUSH), sport(TODAY, 'bike', { order: 1 })], [shoulder]);
    expect(sessions).toEqual(fit([sport(TODAY, 'bike', { order: 1 })]));
  });

  it('[COACH-004] a class on a fixed day that loads it hard is out too', () => {
    expect(fit([sport(TODAY, 'boxing', { fixed: true })], [shoulder])).toEqual([]);
  });

  it('[COACH-004] a session that is already done stays as it was', () => {
    const done = [lifting(TODAY, UPPER, { status: 'done' }), sport(TODAY, 'swim', { status: 'done' })];
    expect(fit(done, [shoulder])).toEqual(fit(done));
  });

  it('[COACH-004] and a sore elbow take out the lifts of both', () => {
    expect(ids(fitOne(lifting(TODAY, ALL), [shoulder, hurting('elbow')]))).toEqual(
      ids(fitOne(lifting(TODAY, ALL)))!.filter((id) => ![...LISTED.shoulder, ...LISTED.elbow].includes(id)),
    );
  });

  it('[COACH-004] adds nothing for somebody without a plan', () => {
    expect(fit([], [shoulder], { routines: [] })).toEqual([]);
  });
});
