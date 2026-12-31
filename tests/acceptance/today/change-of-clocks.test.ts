/** @jest-environment ./tests/acceptance/today/houston-time.js */
import { sessionLoad } from '@/domain/load';
import { cardToShow, makeChoice, pickCard, sleepCard, todaysSession } from '@/domain/today';

import { aDay, at, minuteOf, planned, reopened, session, type Day } from './day';
import { nights } from './nights';

/** A phone in Houston. On March 14, 2027, 02:00 becomes 03:00. On November 7, 02:00 becomes 01:00. */
const MARCH = { before: '2027-03-13', day: '2027-03-14', after: '2027-03-15' };
const NOVEMBER = { before: '2027-11-06', day: '2027-11-07', after: '2027-11-08' };
const iso = (time: string) => new Date(time);

describe.each([
  ['March', MARCH],
  ['November', NOVEMBER],
])('the night the clocks change in %s', (_, { before, day }) => {
  const evening = aDay({
    now: at('20:00', before),
    planned: [planned({ day: before }), planned({ id: 'lead', day })],
  });
  const opens = (now: Date) => todaysSession({ ...evening, choices: reopened([makeChoice(evening, { pick: 'lighter' })]), now });

  it('[TODAY-022] a choice of the evening is kept until 03:59 on the clock, and gone at 04:00', () => {
    expect(opens(at('00:30', day))).toMatchObject({ session: { id: 'boulder' }, selected: 'lighter' });
    expect(opens(at('03:59', day))).toMatchObject({ session: { id: 'boulder' }, selected: 'lighter' });
    expect(opens(at('04:00', day))).toMatchObject({ session: { id: 'lead' }, selected: 'full' });
  });
});

describe('the hour that is lost, and the one that comes twice', () => {
  it('[TODAY-010] an app that was away for 5 minutes over the change shows the same card', () => {
    // 01:58 in winter time to 03:03 in summer time. On the clock it is more than an hour.
    const awaySince = '2027-03-14T07:58:00.000Z';
    expect(cardToShow({ card: 'recovery', awaySince }, aDay({ now: iso('2027-03-14T08:03:00.000Z') })).card).toBe('recovery');
  });

  it('[TODAY-010] an app that was away for an hour between 01:30 and 01:30 picks again', () => {
    const awaySince = '2027-11-07T06:30:00.000Z';
    expect(cardToShow({ card: 'recovery', awaySince }, aDay({ now: iso('2027-11-07T07:30:00.000Z') })).card).toBe('day');
  });

  it.each([
    ['01:30 to 03:30 in March', '2027-03-14T07:30:00.000Z', '2027-03-14T08:30:00.000Z', 60],
    ['01:30 to 01:30 in November', '2027-11-07T06:30:00.000Z', '2027-11-07T07:30:00.000Z', 60],
  ])('[SPORT-007] a session from %s counts the minutes that passed', (_, startedAt, endedAt, minutes) => {
    const night = session({ startedAt, endedAt, effort: { value: 5, guessed: false } });
    expect(sessionLoad(night, null)?.load).toBe(minutes * 5);
  });

  it('[TODAY-024] usual is a time on the clock, also on the morning after the change', () => {
    // In bed for 5h 15m, because the night was an hour shorter. Usually up at 06:47, on any clock.
    const days = nights(MARCH.day, { bed: '22:57', up: '05:12', awakeMin: 13 });
    expect(sleepCard(days, 480)).toMatchObject({
      title: 'You slept 5h 02m',
      line: '2h 58m short · woke 1h 35m earlier than usual',
    });
  });

  it('[TODAY-008] a habit of 13:00 is still one of 13:00 after the change', () => {
    const opens: Day['opens'] = ['2027-03-09', '2027-03-10', '2027-03-11', '2027-03-12', '2027-03-13'].map((day) => ({
      at: at('13:40', day).toISOString(),
      minute: minuteOf('13:40'),
      screen: 'recovery',
      first: true,
      dayKind: 'training',
      placeId: null,
    }));
    const now = at('13:00', MARCH.after);
    const day = aDay({ now, planned: [planned({ day: MARCH.after })], opens, checkIns: [MARCH.after] });
    expect(pickCard(day).card).toBe('recovery');
  });
});
