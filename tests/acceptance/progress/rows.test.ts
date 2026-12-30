import { progressPage, stepHandle } from '@/domain/trend';

import {
  aPerson,
  BIKES,
  CLIMBS,
  day,
  doing,
  EARLY,
  EIGHT_WEEKS,
  LIFTS,
  lifted,
  MOBILITY,
  type Person,
  session,
  START,
  summary,
  texts,
  TODAY,
} from './person';

/** The check-in has no then and now, and it can only be opened once S6-05 is there. So it may be there or not. */
const rowsOf = (over: Partial<Person> = {}) => progressPage(aPerson(over)).rows.filter((row) => row.id !== 'check-in');
const ids = (over: Partial<Person> = {}) => rowsOf(over).map((row) => row.id);
const row = (id: string, over: Partial<Person> = {}) => {
  const found = rowsOf(over).find((r) => r.id === id);
  if (!found) throw new Error(`There is no row "${id}".`);
  return found;
};

describe('then and now', () => {
  it.each([
    ['bike', /(?<![\d.])20 mi\b/, /(?<![\d.])30 mi\b/],
    ['mobility', /(?<![\d.])20 min\b/, /(?<![\d.])40 min\b/],
    ['recovery', /^\D*60\D*$/, /^\D*75\D*$/],
    ['sleep', /\b7h 00m\b/, /\b8h 00m\b/],
    ['food', /(?<!\d)2,400(?!\d)/, /(?<!\d)2,800(?!\d)/],
    // The hardest grade that was sent, or the sends in a week: sports.md names both.
    ['climb', /V3|(?<!\d)4(?!\d)/, /V4|(?<!\d)6(?!\d)/],
  ])('[PROG-002] %s shows what it was on the date of the handle, and what it is today', (id, then, now) => {
    const shown = row(id, { since: EARLY });
    expect(shown.then).toMatch(then);
    expect(shown.now).toMatch(now);
  });

  it('[PROG-002] the same row shows another number when the handle is on another date', () => {
    expect(row('sleep', { since: day(49) }).then).toMatch(/\b8h 00m\b/);
    expect(row('food', { since: day(49) }).then).toMatch(/2,800/);
    expect(row('bike', { since: day(49) }).then).toMatch(/\b30 mi\b/);
  });

  it('[PROG-002] on each day of the last 6 weeks every row has a number for then, and the same one for now', () => {
    const now = rowsOf().map((r) => r.now);
    const wrong = EIGHT_WEEKS.slice(14, -1).filter((since) => {
      const rows = rowsOf({ since });
      return rows.length !== 6 || rows.some((r, i) => !/\d/.test(r.then) || /NaN/.test(r.then) || r.now !== now[i]);
    });
    expect(wrong).toEqual([]);
  });

  it('[PROG-002] every row is spoken with the date it is compared with', () => {
    // EARLY is November 15.
    expect(rowsOf().filter((r) => !/\bNov(ember)? 15\b/.test(r.says))).toEqual([]);
  });

  it('[PROG-002] a date for which nothing was logged says so, and shows no number', () => {
    const days = EIGHT_WEEKS.map((d, n) => summary(d, { score: 70, kcal: n > 6 && n < 25 ? null : 2400 }));
    const food = row('food', { days });
    expect(food.then).toMatch(/[a-z]/i);
    expect(food.then).not.toMatch(/\d/);
    expect(food.now).toMatch(/2,400/);
    expect(row('sleep', { days }).then).toMatch(/\b7h 00m\b/);
  });

  it('[PROG-002] a distance is in kilometers for somebody who uses them', () => {
    const bike = row('bike', { settings: { 'units.distance': 'km' } });
    expect(bike.then).toMatch(/(?<![\d.])32(\.2)? km\b/);
    expect(bike.now).toMatch(/(?<![\d.])48(\.3)? km\b/);
  });
});

/** The finger and the screen are in .maestro/accept/progress.yml, VoiceOver itself is in docs/build/PHONE_CHECKS.md. */
describe('the date handle', () => {
  const handleAt = (since: string | null) => {
    const { handle } = progressPage(aPerson({ since }));
    if (!handle) throw new Error('There is no handle after 8 weeks.');
    return handle;
  };

  it('[PROG-002] a swipe up with VoiceOver goes a week later, and a swipe down a week earlier', () => {
    expect(stepHandle(handleAt(EARLY), 'up')).toBe(day(28));
    expect(stepHandle(handleAt(EARLY), 'down')).toBe(day(14));
  });

  it.each(['up', 'down'] as const)('[PROG-002] swiping %s again and again ends at the last date there is', (way) => {
    let handle = handleAt(EARLY);
    for (let i = 0; i < 20; i += 1) handle = handleAt(stepHandle(handle, way));
    expect(handle.day).toBe(way === 'up' ? handle.last : handle.first);
    expect(stepHandle(handle, way)).toBe(handle.day);
  });

  it('[PROG-002] can go to every date from the first day of the 8 weeks, but not to today', () => {
    const { first, last } = handleAt(null);
    expect(first).toBe(START);
    expect(last).toBe(day(55));
  });

  it.each([null, TODAY, '2027-03-01', '2025-01-01'])('[PROG-002] is on a date it can go to when it was left on %s', (since) => {
    const { day: at, first, last } = handleAt(since);
    expect(at >= first && at <= last).toBe(true);
  });
});

/** The same words as in tests/acceptance/today/any-sport.test.ts, and what the lifting row shows on the drawing. */
const LIFTING =
  /\b(lift|lifts|lifting|lifter|sets|\d+ set|reps|\d+ rep|gym|bench|barbell|dumbbells?|supersets?|deadlift|squat|pull-up)\b/i;
const OTHERS = ['recovery', 'sleep', 'food'];

describe('the order of the rows', () => {
  it('[PROG-007] climbing leads for somebody who climbs first, then come the other sports, recovery, sleep and food', () => {
    expect(ids()).toEqual(['climb', 'bike', 'mobility', ...OTHERS]);
  });

  it('[PROG-007] nothing on the page is about lifting for somebody who does not lift', () => {
    const all = texts(progressPage(aPerson()));
    expect(all.length).toBeGreaterThan(10);
    expect(all.filter((text) => LIFTING.test(text))).toEqual([]);
  });

  it('[PROG-007] an old lifting workout, from an import for example, does not bring lifting back', () => {
    const { sessions } = aPerson();
    const page = progressPage(aPerson({ sessions: [...sessions, lifted(day(30))] }));
    expect(texts(page).filter((text) => LIFTING.test(text))).toEqual([]);
  });

  it('[PROG-007] biking leads once it was moved above climbing', () => {
    expect(ids({ sports: doing(BIKES, CLIMBS, MOBILITY) })).toEqual(['bike', 'climb', 'mobility', ...OTHERS]);
  });

  it('[PROG-007] lifting has a row where the person put it, when they do lift', () => {
    const sessions = [...aPerson().sessions, lifted(day(30)), lifted(day(51))];
    expect(ids({ sports: doing(CLIMBS, LIFTS), sessions })).toEqual(['climb', 'lift', ...OTHERS]);
  });

  it('[PROG-007] a sport typed by hand has a row with its name and its minutes', () => {
    const sessions = EIGHT_WEEKS.filter((_, n) => n % 7 === 4).map((d) => session(d, 'custom:slackline', 45));
    const slackline = row('custom:slackline', { sports: doing(['custom:slackline', 'Slackline'], CLIMBS), sessions });
    expect(slackline.name).toBe('Slackline');
    expect(slackline.now).toMatch(/(?<![\d.])45 min\b/);
  });

  it('[PROG-007] a sport that was not done for 8 weeks has no row until it is done again', () => {
    const climbs = aPerson().sessions.filter((s) => s.sportId === 'climb');
    const rode = (on: string) => session(on, 'bike', 60, { sport: { minutes: 60, style: null, distanceKm: 20 } });
    const sports = doing(CLIMBS, BIKES);
    expect(ids({ sports, sessions: [rode('2026-10-10'), ...climbs] })).toEqual(['climb', ...OTHERS]);
    expect(ids({ sports, sessions: [rode('2026-10-10'), ...climbs, rode(day(50))] })).toEqual(['climb', 'bike', ...OTHERS]);
  });

  it('[PROG-007] somebody who picked no sport has recovery, sleep and food', () => {
    expect(ids({ sports: [], sessions: [] })).toEqual(OTHERS);
  });
});
