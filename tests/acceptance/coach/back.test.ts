import { isDeepStrictEqual } from 'node:util';

import { checkBody } from '@/contracts/records';

import {
  DAY_7,
  DAY_8,
  days,
  daysOf,
  fit,
  fitOne,
  hurting,
  ids,
  imBack,
  lifting,
  routine,
  sets,
  sickSince,
  sport,
  TODAY,
  TOMORROW,
  UPPER,
  type Situation,
} from './week';

/** Sick since Saturday, and back today. */
const SICK = sickSince('2026-12-19');
const BACK: readonly Situation[] = imBack([SICK], TODAY);

describe('back after a pause', () => {
  it('[COACH-007] training stays paused until the person says so, and starts again that day', () => {
    const plan = [lifting(TODAY, UPPER), sport(TOMORROW, 'climb')];
    expect(fit(plan, [SICK])).toEqual([]);
    expect(daysOf(fit(plan, BACK))).toEqual([TODAY, TOMORROW]);
  });

  it('[COACH-007] each lift has one set less, and none is gone', () => {
    const usual = fitOne(lifting(TODAY, UPPER));
    const first = fitOne(lifting(TODAY, UPPER), BACK);
    expect(sets(usual)).toEqual([4, 4, 3, 3, 3]);
    expect(sets(first)).toEqual([3, 3, 2, 2, 2]);
    expect(ids(first)).toEqual(ids(usual));
  });

  it('[COACH-007] a lift with one set keeps it', () => {
    const day = routine('small', [
      ['squat', 2],
      ['leg-curl', 1],
    ]);
    expect(sets(fitOne(lifting(TODAY, day), BACK, { routines: [day] }))).toEqual([1, 1]);
  });

  it('[COACH-007] one set less is counted from the sets of that day, when they differ from the workout', () => {
    expect(sets(fitOne(lifting(TODAY, UPPER, { sets: { 'bench-press': 6 } }), BACK))).toEqual([5, 3, 2, 2, 2]);
  });

  it.each(['run', 'climb', 'soccer', 'custom:slackline'])('[COACH-007] a session of another sport is shorter: %s', (id) => {
    const minutes = fitOne(sport(TODAY, id), BACK)!.minutes!;
    expect(minutes).toBeLessThan(90);
    expect(minutes).toBeGreaterThanOrEqual(20);
  });

  it('[COACH-007] a session without a length stays in the week', () => {
    expect(fitOne(sport(TODAY, 'climb', { minutes: null }), BACK)).toMatchObject({ sportId: 'climb', minutes: null });
  });

  it('[COACH-007] the easier week is 7 days from the day the person is back, and then the plan is as it was', () => {
    const plan = days(TODAY, 9).flatMap((day) => [lifting(day, UPPER), sport(day, 'climb')]);
    const [usual, now] = [fit(plan), fit(plan, BACK)];
    const changed = now.filter((s, i) => !isDeepStrictEqual(s, usual[i]));
    expect(now).toHaveLength(usual.length);
    expect([...new Set(daysOf(changed))]).toEqual(days(TODAY, 7));
    expect(now.filter((s) => s.day >= DAY_8)).toEqual(usual.filter((s) => s.day >= DAY_8));
  });

  it('[COACH-007] only the pause ends: a sore shoulder stays out', () => {
    const now = imBack([SICK, hurting('shoulder')], TODAY);
    expect(ids(fitOne(lifting(DAY_7, UPPER), now))).toEqual(['weighted-pull-up', 'seated-cable-row', 'tricep-pushdown']);
  });

  it('[COACH-007] can be stored', () => {
    expect(BACK.length).toBeGreaterThan(0);
    expect(BACK.map((s) => checkBody('situation', s))).toEqual(BACK.map(() => ({ ok: true })));
  });
});
