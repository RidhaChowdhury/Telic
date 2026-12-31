/**
 * @jest-environment ./tests/acceptance/coach/phone-in.js
 * @jest-environment-options {"timeZone": "Asia/Tokyo"}
 */
import { at, goesOut, reason, THURSDAY, timesOf } from './reach';

/** Somebody from Houston who has landed in Tokyo, 15 hours further on. */
describe('a phone that travelled east', () => {
  it('[COACH-033] what was meant for 15:00 at home waits until 07:00 where they are', () => {
    // It would be 06:00 on this phone.
    const wish = reason('offTrack', '15:00', { at: '2026-12-16T21:00:00.000Z' });
    const sent = goesOut([wish], { day: THURSDAY, now: new Date('2026-12-16T18:00:00.000Z') });
    expect(timesOf(sent)).toEqual([[wish.id, at('07:00', THURSDAY)]]);
  });

  it('[COACH-033] quiet hours start at 22:00 where they are, although it is morning at home', () => {
    const wish = reason('offTrack', '07:30', { at: '2026-12-16T13:30:00.000Z' });
    expect(goesOut([wish], { now: new Date('2026-12-16T12:00:00.000Z') })).toEqual([]);
  });

  it('[COACH-033] 72 hours after a crisis card are real hours, not days on the calendar', () => {
    // It showed on Monday at 10:00 in Houston. On Thursday at noon in Tokyo that is 59 hours ago.
    const crisisAt = '2026-12-14T16:00:00.000Z';
    const wish = reason('session', '12:00', { on: THURSDAY });
    expect(goesOut([wish], { day: THURSDAY, now: new Date(at('11:00', THURSDAY)), crisisAt })).toEqual([]);
  });
});
