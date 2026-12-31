import { alwaysHere, makeChoice, pickCard, theCall, todaysSession } from '@/domain/today';

import {
  aDay,
  aLiftingDay,
  at,
  BIKES,
  CLIMBS,
  doing,
  HABIT,
  HOME,
  LIFTS,
  MOBILITY,
  MONDAY,
  planned,
  RIDE,
  session,
  SICK,
  THE_WALL,
  type Day,
} from './day';

/**
 * SPORT-006, the part of Today. Settings is SET-011 and Progress is PROG-007, each with its own tests. "Workout" is not on the
 * list: docs/specs/sports.md, part B 6, keeps it for lifting, and the check in the same file (section 7) does not name it.
 */
const LIFTING = /\b(lift|lifts|lifting|lifter|sets|\d+ set|reps|\d+ rep|gym|bench|barbell|dumbbells?|supersets?)\b/i;

/** Every text in an answer, without the names of its fields. */
const texts = (x: unknown): string[] =>
  typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(texts) : [];
const todayOf = (day: Day) => texts([pickCard(day), todaysSession(day), theCall(day), alwaysHere(day)]);
const rows = (...sports: (readonly [id: string, name: string])[]) =>
  alwaysHere(aDay({ sports: doing(...sports) })).map((row) => row.id);

const RUNS = ['run', 'Running'] as const;
const PEOPLE: [string, Day['sports'], Day['planned']][] = [
  ['climbs first, bikes and does mobility', doing(CLIMBS, BIKES, MOBILITY), [planned()]],
  ['swims', doing(['swim', 'Swimming']), [planned({ sportId: 'swim', title: 'Swim', style: 'drills' })]],
  [
    'plays soccer and does yoga',
    doing(['soccer', 'Soccer'], ['yoga', 'Yoga']),
    [planned({ sportId: 'soccer', title: 'Practice', style: null })],
  ],
  ['walks', doing(['walk', 'Walking']), [planned({ sportId: 'walk', title: 'Walk', style: null, effort: 'easy', minutes: 30 })]],
  [
    'does something typed by hand',
    doing(['custom:slackline', 'Slackline']),
    [planned({ sportId: 'custom:slackline', title: 'Slackline' })],
  ],
  ['picked no sport', [], []],
];

describe.each(PEOPLE)('somebody who %s', (_, sports, plan) => {
  const day = aDay({ sports, planned: plan, usualMin: {} });

  it.each<[string, Partial<Day>]>([
    ['a morning', { now: at('07:00') }],
    ['the usual training time', { now: at('17:40') }],
    ['a Recover day', { band: 'recover' }],
    ['a Push day', { band: 'push' }],
    ['a day without a score', { band: null }],
    ['a rest day', { planned: [] }],
    ['a rough day', { feel: 1 }],
    ['a sick day', { situations: [SICK] }],
    ['the day of the check-in', { now: at('13:00', MONDAY) }],
    ['a habit', { opens: HABIT }],
    ['a habit at the wall', { opens: HABIT.map((o) => ({ ...o, placeId: THE_WALL.id })), place: THE_WALL }],
    ['a day at home', { opens: HABIT.map((o) => ({ ...o, placeId: HOME.id })), place: HOME }],
    [
      'a session in progress',
      { openSession: session({ title: plan[0]?.title ?? 'Session', sportId: plan[0]?.sportId ?? 'custom:other' }) },
    ],
    ['a session that is done', { planned: plan.map((p) => ({ ...p, status: 'done' as const })) }],
  ])('[SPORT-006] sees no lifting row, no set count and no lifting word on %s', (__, over) => {
    const all = todayOf({ ...day, ...over });
    expect(all.length).toBeGreaterThan(0);
    expect(all.filter((text) => LIFTING.test(text))).toEqual([]);
  });

  if (plan.length > 0)
    it('[SPORT-006] sees none after picking the easier version, mobility or a skip either', () => {
      const changes = [{ pick: 'lighter' }, { pick: 'mobility' }, { skipped: true }] as const;
      const all = changes.flatMap((change) => todayOf({ ...day, choices: [makeChoice(day, change)] }));
      expect(all.filter((text) => LIFTING.test(text))).toEqual([]);
    });
});

describe('the rows that are always there', () => {
  it('[SPORT-006] are the first two sports in the order of the person, food and the plan', () => {
    expect(rows(CLIMBS, BIKES, MOBILITY)).toEqual(['climb', 'bike', 'food', 'plan']);
    expect(rows(BIKES, CLIMBS, MOBILITY)).toEqual(['bike', 'climb', 'food', 'plan']);
    expect(rows(RUNS, CLIMBS)).toEqual(['run', 'climb', 'food', 'plan']);
  });

  it('[SPORT-006] are Training, food, water and the plan for somebody with one sport', () => {
    expect(rows(CLIMBS)).toEqual(['training', 'food', 'water', 'plan']);
  });

  it('[SPORT-006] have lifting where the person puts it, and only then', () => {
    expect(rows(LIFTS, CLIMBS)).toEqual(['lift', 'climb', 'food', 'plan']);
    expect(rows(CLIMBS, LIFTS)).toEqual(['climb', 'lift', 'food', 'plan']);
    expect(rows(CLIMBS, BIKES, LIFTS)).not.toContain('lift');
  });
});

describe('the words on a Recover day', () => {
  const low = { band: 'recover' } as const;

  it('[SPORT-006] are about easier, not lighter, for anything but lifting', () => {
    expect(theCall(aDay(low))).toBe('Easier is an option.');
    expect(theCall(aDay({ ...low, planned: [RIDE] }))).toBe('Easier is an option.');
    expect(theCall(aLiftingDay(low))).toBe('Lighter is an option.');
  });

  it('[SPORT-006] are Easier today once that was picked', () => {
    const day = aDay(low);
    expect(theCall({ ...day, choices: [makeChoice(day, { pick: 'lighter' })] })).toBe('Easier today.');
  });

  it('[SPORT-006] follow the session of today, not the main sport', () => {
    const sports = doing(CLIMBS, LIFTS);
    const { planned: upper } = aLiftingDay();
    expect(theCall(aDay({ ...low, sports }))).toBe('Easier is an option.');
    expect(theCall(aDay({ ...low, sports, planned: upper }))).toBe('Lighter is an option.');
  });
});
