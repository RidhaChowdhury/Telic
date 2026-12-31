import { checkBody } from '@/contracts/records';
import { makeChoice, pickCard, theCall, todaysSession } from '@/domain/today';

import {
  aDay,
  aLiftingDay,
  at,
  BOULDER,
  planned,
  reopened,
  RIDE,
  TOMORROW,
  UPPER,
  WEDNESDAY,
  YESTERDAY,
  type Choice,
  type Day,
} from './day';

type Change = Parameters<typeof makeChoice>[1];
const today = (over: Partial<Day> = {}) => todaysSession(aDay(over));
/** The day after the person tapped this. */
const after = (change: Change, over: Partial<Day> = {}) => {
  const day = aDay(over);
  return todaysSession({ ...day, choices: [makeChoice(day, change)] });
};

describe('a Recover day', () => {
  const low = { band: 'recover' } as const;

  it('[TODAY-003] keeps the planned session, exactly as it is in the plan', () => {
    expect(today(low)).toMatchObject({ session: BOULDER, selected: 'full', routineId: null, skipped: false });
    expect(today(low)!.session).toEqual(BOULDER);
  });

  it('[TODAY-003] offers a lighter version beside it', () => {
    expect(today(low)).toMatchObject({ offered: true, lighter: { minutes: 45 } });
  });

  it('[TODAY-003] one tap picks the lighter version, the next one takes it back, and the plan never moves', () => {
    expect(after({ pick: 'lighter' }, low)).toMatchObject({ selected: 'lighter', session: BOULDER });
    expect(after({ pick: 'full' }, low)).toEqual(today(low));
  });

  it.each(['maintain', 'push', null] as const)(
    '[TODAY-003] is the only one that offers it: with the band %s it is in the sheet alone',
    (band) => {
      expect(today({ band })).toMatchObject({ session: BOULDER, selected: 'full', offered: false, lighter: { minutes: 45 } });
    },
  );

  it.each([
    [52, 40],
    [60, 45],
    [90, 70],
    [35, 25],
  ])('[TODAY-003] for lifting, a lighter version of %i minutes takes %i', (minutes, lighter) => {
    const day = aLiftingDay({ ...low, planned: [planned({ ...UPPER, minutes })] });
    expect(todaysSession(day)).toMatchObject({ offered: true, lighter: { minutes: lighter, title: 'Lighter Upper' } });
  });

  it.each([
    [120, 60],
    [90, 45],
    [40, 20],
    [30, 20],
  ])('[TODAY-003] for another sport, an easier version of %i minutes takes %i: half, and at least 20', (minutes, easier) => {
    expect(today({ ...low, planned: [planned({ minutes })] })!.lighter!.minutes).toBe(easier);
  });

  it('[TODAY-003] offers the version that the plan already holds, when there is one', () => {
    const offer = {
      title: 'Easy laps',
      style: null,
      minutes: 35,
      effort: 'easy',
      reason: 'A shorter one',
      from: 'coach',
    } as const;
    expect(today({ ...low, planned: [planned({ offer })] })!.lighter).toMatchObject({ title: 'Easy laps', minutes: 35 });
  });

  it('[TODAY-003] gives the offer the shape the plan stores', () => {
    const { session, lighter } = today(low)!;
    expect(checkBody('planned', { ...session, offer: lighter })).toEqual({ ok: true });
  });

  it('[TODAY-003] offers nothing once the session is done, and has none on a rest day', () => {
    expect(today({ ...low, planned: [planned({ status: 'done' })] })?.offered ?? false).toBe(false);
    expect(today({ ...low, planned: [] })).toBeNull();
  });

  it('[TODAY-003] with two sessions, is about the one whose usual time is nearest', () => {
    const both = { ...low, planned: [BOULDER, RIDE], usualMin: { climb: 18 * 60, bike: 7 * 60 } };
    expect(today({ ...both, now: at('08:00') })!.session).toEqual(RIDE);
    expect(today({ ...both, now: at('17:00') })!.session).toEqual(BOULDER);
  });

  it('[TODAY-003] with two sessions at the same usual time, is about the main sport', () => {
    const usualMin = { climb: 18 * 60, bike: 18 * 60 };
    const { sports } = aDay();
    expect(today({ ...low, planned: [RIDE, BOULDER], usualMin })!.session).toEqual(BOULDER);
    expect(today({ ...low, planned: [RIDE, BOULDER], usualMin, sports: [sports[1]!, sports[0]!] })!.session).toEqual(RIDE);
  });

  it('[TODAY-003] says that lighter is an option, and says so when it was picked', () => {
    const lifting = aLiftingDay(low);
    expect(theCall(lifting)).toBe('Lighter is an option.');
    expect(theCall({ ...lifting, choices: [makeChoice(lifting, { pick: 'lighter' })] })).toBe('Lighter today.');
  });
});

/** The score itself takes HRV, resting heart rate and sleep, and has no way to be told a feeling: REC-001. */
describe('how do you feel?', () => {
  it.each(['maintain', 'push', null] as const)('[REC-008] Rough offers a lighter session, with the band %s', (band) => {
    const before = today({ band, feel: null })!;
    expect(before.offered).toBe(false);
    const { session, selected, offered, lighter } = today({ band, feel: 1 })!;
    expect({ session, selected, offered }).toEqual({ session: before.session, selected: 'full', offered: true });
    expect(lighter!.minutes).toBe(before.lighter!.minutes);
  });

  it('[REC-008] Rough leaves the planned session as it is and selected', () => {
    expect(today({ feel: 1 })).toMatchObject({ session: BOULDER, selected: 'full', skipped: false });
  });

  it.each([3, 4, 5])('[REC-008] %i of 5 offers nothing on an ordinary day', (feel) => {
    expect(today({ feel })!.offered).toBe(false);
  });

  it('[REC-008] Great on a Recover day takes nothing away', () => {
    expect(today({ band: 'recover', feel: 5 })).toMatchObject({ session: BOULDER, selected: 'full', offered: true });
  });
});

const PICKS: [string, Change, object][] = [
  ['lighter', { pick: 'lighter' }, { selected: 'lighter', skipped: false, routineId: null }],
  ['mobility', { pick: 'mobility' }, { selected: 'mobility', skipped: false }],
  ['another saved workout', { routineId: 'lower' }, { selected: 'full', skipped: false, routineId: 'lower' }],
  ['a skip', { skipped: true }, { skipped: true }],
];

describe.each(PICKS)('%s, chosen today', (_, change, chosen) => {
  const plan = [BOULDER, planned({ id: 'lead', day: TOMORROW, title: 'Lead climb' })];
  const evening = aDay({ now: at('19:00'), planned: plan });
  const stored = (): Choice[] => reopened([makeChoice(evening, change)]);
  const opens = (now: Date) => todaysSession({ ...evening, now, choices: stored() });

  it('[TODAY-022] is a record that can be stored, under the day it is for', () => {
    const [choice] = stored();
    expect(checkBody('day_choice', choice)).toEqual({ ok: true });
    expect(choice).toMatchObject({ day: WEDNESDAY, sportId: 'climb', plannedId: 'boulder' });
  });

  it.each([
    ['19:01', WEDNESDAY],
    ['23:59', WEDNESDAY],
    ['00:00', TOMORROW],
    ['03:59', TOMORROW],
  ])('[TODAY-022] is still there when the app is opened again at %s', (clock, day) => {
    expect(opens(at(clock, day))).toMatchObject({ ...chosen, session: { id: 'boulder' } });
  });

  it.each(['04:00', '19:00'])('[TODAY-022] is gone the next day at %s, and the next session is there in full', (clock) => {
    expect(opens(at(clock, TOMORROW))).toMatchObject({
      session: { id: 'lead' },
      selected: 'full',
      skipped: false,
      routineId: null,
    });
  });

  it('[TODAY-022] tapped at 01:00 belongs to the evening before, and is gone at 04:00', () => {
    const night = { ...evening, now: at('01:00', TOMORROW) };
    const choices = reopened([makeChoice(night, change)]);
    expect(choices[0]!.day).toBe(WEDNESDAY);
    expect(todaysSession({ ...night, choices })).toMatchObject({ ...chosen, session: { id: 'boulder' } });
    expect(todaysSession({ ...night, choices, now: at('04:00', TOMORROW) })).toMatchObject({
      session: { id: 'lead' },
      selected: 'full',
    });
  });
});

describe('a choice of another day', () => {
  it('[TODAY-022] does not touch today, however many are stored', () => {
    const yesterday = aDay({ now: at('12:00', YESTERDAY), planned: [planned({ day: YESTERDAY })] });
    const old = [makeChoice(yesterday, { skipped: true }), makeChoice(yesterday, { pick: 'lighter' })];
    expect(today({ choices: old })).toEqual(today());
  });

  it('[TODAY-022] a skipped session is off the card until 03:59, and tomorrow has its own', () => {
    const plan = [BOULDER, planned({ id: 'lead', day: TOMORROW })];
    const evening = aDay({ now: at('18:00'), planned: plan });
    const choices = reopened([makeChoice(evening, { skipped: true })]);
    expect(pickCard(evening).card).toBe('session');
    expect(pickCard({ ...evening, choices }).card).toBe('day');
    expect(pickCard({ ...evening, choices, now: at('18:00', TOMORROW) }).card).toBe('session');
  });
});
