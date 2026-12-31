/**
 * @jest-environment ./tests/acceptance/coach/phone-in.js
 * @jest-environment-options {"timeZone": "America/Chicago"}
 */
import { at, atMost, goesOut, idsOf, reason, row, situation, timesOf, type Reason } from './reach';

/** A phone in Houston. On March 14, 2027, 02:00 becomes 03:00. On November 7, 02:00 becomes 01:00. */
const something = (instant: string, over: Partial<Reason> = {}) => reason('offTrack', '12:00', { at: instant, ...over });
const NO_QUIET = { settings: { 'notif.quiet.on': false } };

describe('the change of clocks', () => {
  it.each([
    ['March', '2027-03-14', '2027-03-14T05:00:00.000Z', '2027-03-14T12:00:00.000Z'],
    ['November', '2027-11-07', '2027-11-07T04:00:00.000Z', '2027-11-07T13:00:00.000Z'],
  ])('[COACH-033] in %s, what came up at 23:00 goes at 07:00 on the new clock', (_, day, came, goes) => {
    const wish = something(came);
    expect(timesOf(goesOut([wish], { day, now: new Date(came) }))).toEqual([[wish.id, goes]]);
  });

  it('[COACH-033] the day in November has 25 hours, and At most counts for all of them', () => {
    const early = something('2027-11-07T05:15:00.000Z', { id: 'at 00:15' });
    const late = something('2027-11-08T05:45:00.000Z', { id: 'at 23:45' });
    const sent = goesOut([late], {
      ...NO_QUIET,
      ...atMost(1),
      day: '2027-11-07',
      now: new Date('2027-11-07T20:00:00.000Z'),
      earlier: [row(early, 'sent', '2027-11-07')],
    });
    expect(sent).toEqual([]);
  });

  it('[COACH-033] the day in March has 23 hours, and the next one starts at none', () => {
    const early = something('2027-03-14T06:15:00.000Z', { id: 'at 00:15' });
    const next = something('2027-03-15T05:10:00.000Z', { id: 'at 00:10 the day after' });
    const sent = goesOut([next], {
      ...NO_QUIET,
      ...atMost(1),
      day: '2027-03-15',
      now: new Date('2027-03-15T05:01:00.000Z'),
      earlier: [row(early, 'sent', '2027-03-14')],
    });
    expect(idsOf(sent)).toEqual([next.id]);
  });

  it('[COACH-033] in March, 72 hours after a crisis card are over an hour later on the clock', () => {
    // It showed on Friday at 10:00. On Monday at 10:30 it is 71 and a half hours ago.
    const crisisAt = at('10:00', '2027-03-12');
    const monday = { day: '2027-03-15', crisisAt };
    expect(goesOut([something(at('10:30', monday.day))], { ...monday, now: new Date(at('10:15', monday.day)) })).toEqual([]);
    expect(goesOut([something(at('11:30', monday.day))], { ...monday, now: new Date(at('11:15', monday.day)) })).toHaveLength(1);
  });

  it('[COACH-033] in November, an hour earlier', () => {
    const crisisAt = at('10:00', '2027-11-05');
    const monday = { day: '2027-11-08', crisisAt };
    expect(goesOut([something(at('08:30', monday.day))], { ...monday, now: new Date(at('08:15', monday.day)) })).toEqual([]);
    expect(goesOut([something(at('09:30', monday.day))], { ...monday, now: new Date(at('09:15', monday.day)) })).toHaveLength(1);
  });
});

describe('somebody who has just come from further east', () => {
  it('[COACH-033] a morning call for 07:30 in London waits until 07:00 in Houston', () => {
    // It would be 01:30 on this phone.
    const call = reason('morning', '07:30', { at: '2026-12-16T07:30:00.000Z' });
    expect(timesOf(goesOut([call], { now: new Date('2026-12-16T05:00:00.000Z') }))).toEqual([
      [call.id, '2026-12-16T13:00:00.000Z'],
    ]);
  });

  it('[COACH-033] what went out on Wednesday in Tokyo counts for the Wednesday that goes on in Houston', () => {
    // 07:30 and 17:15 in Tokyo. They land at noon, and it is Wednesday again.
    const earlier = [
      row(reason('morning', '07:30', { at: '2026-12-15T22:30:00.000Z' })),
      row(reason('session', '17:15', { at: '2026-12-16T08:15:00.000Z' })),
    ];
    const sent = goesOut([reason('offTrack', '15:00')], { ...atMost(2), now: new Date(at('12:00')), earlier });
    expect(sent).toEqual([]);
  });

  it('[COACH-033] somebody who got sick on Thursday in Tokyo is still sick when it is Wednesday in Houston', () => {
    const sick = situation({ from: '2026-12-17' });
    expect(goesOut([reason('session', '17:15')], { now: new Date(at('12:00')), situations: [sick] })).toEqual([]);
  });
});
