import { checkBody } from '@/contracts/records';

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
  known,
  lifting,
  LISTED,
  LOWER,
  PUSH,
  sport,
  TODAY,
  TOMORROW,
  trip,
  UPPER,
  type Fitted,
} from './week';

/**
 * A hotel gym has dumbbells, and nobody needs kit for a lift with nothing but the floor. The canvas says it has cables too and
 * docs/specs/gyms.md does not, so no test here needs a cable lift to stay or to go.
 */
const HOTEL = ['dumbbell', 'cable', 'bodyweight'];
const HOTEL_TRIP = trip(TODAY, DAY_7);
const needs = (sessions: readonly Fitted[]) => [...new Set(sessions.flatMap((s) => s.lifts.map((l) => l.equipment)))];
const notThere = (sessions: readonly Fitted[], kit = HOTEL) => needs(sessions).filter((e) => !kit.includes(e));

describe('a trip with a hotel gym to December 28', () => {
  it('[COACH-008] every session in those days uses only that kit', () => {
    const plan = [UPPER, LOWER, PUSH, ALL].map((workout, i) => lifting(days(TODAY, 4)[i]!, workout));
    expect(notThere(fit(plan))).not.toEqual([]);
    expect(notThere(fit(plan, [HOTEL_TRIP]))).toEqual([]);
  });

  it('[COACH-008] the last day counts, and the normal plan is back the day after', () => {
    const plan = days(TODAY, 9).map((day) => lifting(day, UPPER));
    const [usual, now] = [fit(plan), fit(plan, [HOTEL_TRIP])];
    expect(daysOf(now)).toEqual(days(TODAY, 9));
    expect(notThere(now.filter((s) => s.day === DAY_7))).toEqual([]);
    expect(now.filter((s) => s.day >= DAY_8)).toEqual(usual.filter((s) => s.day >= DAY_8));
  });

  it('[COACH-008] the days before a trip that starts later are the normal plan', () => {
    const plan = [TODAY, TOMORROW, '2026-12-24'].map((day) => lifting(day, UPPER));
    const now = fit(plan, [trip('2026-12-24', DAY_7)]);
    expect(now.slice(0, 2)).toEqual(fit(plan).slice(0, 2));
    expect(notThere(now.slice(2))).toEqual([]);
  });

  it('[COACH-008] a trip of one day is that day only', () => {
    const plan = [TODAY, TOMORROW].map((day) => lifting(day, UPPER));
    const now = fit(plan, [trip(TODAY, TODAY)]);
    expect(notThere(now.slice(0, 1))).toEqual([]);
    expect(now[1]).toEqual(fit(plan)[1]);
  });

  it('[COACH-008] a lift that the hotel gym can do stays, with its sets', () => {
    const raise = (session: Fitted | undefined) => session!.lifts.find((l) => l.exerciseId === 'lateral-raise');
    const usual = raise(fitOne(lifting(TODAY, UPPER)));
    expect(usual).toMatchObject({ sets: 3 });
    expect(raise(fitOne(lifting(TODAY, UPPER), [HOTEL_TRIP]))).toEqual(usual);
  });

  it('[COACH-008] the session still trains the same muscles, when there are lifts for them with that kit', () => {
    const muscles = (session: Fitted | undefined) => [...new Set(ids(session)!.map((id) => known(id).primaryMuscles[0]!))].sort();
    expect(muscles(fitOne(lifting(TODAY, UPPER), [HOTEL_TRIP]))).toEqual(muscles(fitOne(lifting(TODAY, UPPER))));
  });

  it('[COACH-008] a lift with no replacement is out, never kept without its kit', () => {
    const library = ['bench-press', 'weighted-pull-up', 'machine-press', 'barbell-row'].map(known);
    expect(notThere(fit([lifting(TODAY, UPPER)], [HOTEL_TRIP], { library }))).toEqual([]);
  });

  it('[COACH-008] a run needs no kit and stays as it was', () => {
    expect(fit([sport(TODAY, 'run')], [HOTEL_TRIP])).toEqual(fit([sport(TODAY, 'run')]));
  });

  it('[COACH-008] rest days stay rest days', () => {
    expect(daysOf(fit([lifting(TODAY, UPPER), lifting(DAY_7, UPPER)], [HOTEL_TRIP]))).toEqual([TODAY, DAY_7]);
  });

  it('[COACH-008] a session that is already done stays as it was', () => {
    const done = [lifting(TODAY, UPPER, { status: 'done' })];
    expect(fit(done, [HOTEL_TRIP])).toEqual(fit(done));
  });

  it('[COACH-004] with a sore shoulder, no replacement is a lift that is out', () => {
    const now = fit([lifting(TODAY, UPPER), lifting(TOMORROW, PUSH), lifting(DAY_7, ALL)], [hurting('shoulder'), HOTEL_TRIP]);
    expect(now.length).toBeGreaterThan(0);
    expect(now.flatMap((s) => ids(s)!).filter((id) => LISTED.shoulder.includes(id))).toEqual([]);
  });

  it('[COACH-008] can be stored', () => {
    expect(checkBody('situation', HOTEL_TRIP)).toEqual({ ok: true });
  });
});

describe('a trip without a gym', () => {
  it('[COACH-008] every lift in those days needs only a person and a floor', () => {
    const now = fit([lifting(TODAY, UPPER), lifting(DAY_7, UPPER)], [trip(TODAY, DAY_7, 'none')]);
    expect(daysOf(now)).toEqual([TODAY, DAY_7]);
    expect(needs(now)).toEqual(['bodyweight']);
  });
});
