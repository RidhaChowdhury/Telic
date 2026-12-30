/** @jest-environment ./tests/acceptance/notifications/houston-time.js */
import { planFresh, want, type Input, type Want } from './day';

/** A phone in Houston. On March 14, 2027, 02:00 becomes 03:00. On November 7, 02:00 becomes 01:00. */
const coach = (instant: string): Want => ({ ...want('coach', '12:00'), id: 'coach-1', at: instant });
const sentAt = (wish: Want, day: string, now: string, over: Partial<Input> = {}) =>
  planFresh([wish], { day, now: new Date(now), ...over }).map((n) => n.at);

describe('quiet hours over the change of clocks', () => {
  it('[NOTIF-004] in March, something from 23:00 goes at 07:00 on the new clock, after 7 hours', () => {
    const wish = coach('2027-03-14T05:00:00.000Z');
    expect(sentAt(wish, '2027-03-13', '2027-03-13T20:00:00.000Z')).toEqual([]);
    expect(sentAt(wish, '2027-03-14', '2027-03-13T20:00:00.000Z')).toEqual(['2027-03-14T12:00:00.000Z']);
  });

  it('[NOTIF-004] in November, something from 23:00 goes at 07:00 on the new clock, after 9 hours', () => {
    const wish = coach('2027-11-07T04:00:00.000Z');
    expect(sentAt(wish, '2027-11-06', '2027-11-06T20:00:00.000Z')).toEqual([]);
    expect(sentAt(wish, '2027-11-07', '2027-11-06T20:00:00.000Z')).toEqual(['2027-11-07T13:00:00.000Z']);
  });

  it.each([
    ['06:59 in March', '2027-03-14', '2027-03-14T11:59:00.000Z', '2027-03-14T12:00:00.000Z'],
    ['21:59 in March', '2027-03-14', '2027-03-15T02:59:00.000Z', '2027-03-15T02:59:00.000Z'],
    ['06:59 in November', '2027-11-07', '2027-11-07T12:59:00.000Z', '2027-11-07T13:00:00.000Z'],
    ['21:59 in November', '2027-11-07', '2027-11-08T03:59:00.000Z', '2027-11-08T03:59:00.000Z'],
  ])('[NOTIF-004] on that day the hours are those on the clock: %s', (_, day, wanted, sent) => {
    expect(sentAt(coach(wanted), day, `${day}T06:30:00.000Z`)).toEqual([sent]);
  });
});
