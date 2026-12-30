import { at, kinds, MORNING, plan, planFresh, SESSION, THURSDAY, times, want, WEDNESDAY } from './day';

/** Quiet hours are 22:00 to 07:00, unless a test changes them. */
const LATE = want('coach', '23:00');
const tomorrow = { day: THURSDAY, now: new Date(at('22:30')) };

describe('something to say at 23:00', () => {
  it('[NOTIF-004] is not sent that evening', () => {
    expect(planFresh([LATE])).toEqual([]);
  });

  it('[NOTIF-004] is sent at 07:00', () => {
    expect(times(planFresh([LATE], tomorrow))).toEqual([['coach', at('07:00', THURSDAY)]]);
  });

  it('[NOTIF-004] is not sent at 07:00 when it no longer helps by then', () => {
    expect(planFresh([want('winddown', '23:00', { until: at('23:30') })], tomorrow)).toEqual([]);
  });

  it('[NOTIF-004] is sent at 07:00 when it still helps then', () => {
    const until = at('10:00', THURSDAY);
    expect(times(planFresh([want('coach', '23:00', { until })], tomorrow))).toEqual([['coach', at('07:00', THURSDAY)]]);
  });

  it('[NOTIF-004] counts on the day it is sent: with a cap of 1 the morning call goes instead', () => {
    const morning = want('morning', '07:30', { on: THURSDAY });
    expect(kinds(planFresh([LATE, morning], { ...tomorrow, settings: { 'notif.cap': '1' } }))).toEqual(['morning']);
  });

  it('[NOTIF-004] and takes the second place when there is one', () => {
    const morning = want('morning', '07:30', { on: THURSDAY });
    expect(times(planFresh([LATE, morning], tomorrow))).toEqual([
      ['coach', at('07:00', THURSDAY)],
      ['morning', at('07:30', THURSDAY)],
    ]);
  });

  it('[NOTIF-004] is sent at 23:00 when quiet hours are off', () => {
    expect(times(planFresh([LATE], { settings: { 'notif.quiet.on': false } }))).toEqual([['coach', at('23:00')]]);
  });
});

describe('the edges of quiet hours', () => {
  it.each([
    ['21:59', '21:59'],
    ['07:00', '07:00'],
    ['06:59', '07:00'],
    ['00:00', '07:00'],
    ['03:30', '07:00'],
  ])('[NOTIF-004] what wants to go at %s goes at %s', (wanted, sent) => {
    // Planned at midnight, before any of them.
    expect(times(planFresh([want('coach', wanted)], { now: new Date(at('00:00')) }))).toEqual([['coach', at(sent)]]);
  });

  it('[NOTIF-004] they begin at 22:00 sharp', () => {
    const wish = want('coach', '22:00');
    expect(planFresh([wish])).toEqual([]);
    expect(times(planFresh([wish], { ...tomorrow, now: new Date(at('21:00')) }))).toEqual([['coach', at('07:00', THURSDAY)]]);
  });

  it('[NOTIF-004] nothing goes out inside them, whoever wants to send', () => {
    const inside = (['morning', 'session', 'coach', 'winddown', 'weigh', 'water', 'food', 'backup', 'reminder'] as const).flatMap(
      (kind) => ['22:30', '23:59', '00:01', '05:15'].map((clock) => want(kind, clock, { id: `${kind}-${clock}` })),
    );
    const sent = plan(inside, { settings: { 'notif.cap': '3' }, now: new Date(at('00:00')) });
    expect(sent.length).toBeGreaterThan(0);
    for (const n of sent) expect(n.at).toBe(at('07:00'));
  });
});

describe('quiet hours of their own', () => {
  /** 01:00 to 09:30. The setting counts minutes, and goes on after midnight. */
  const own = { settings: { 'notif.quiet.from': 1500, 'notif.quiet.to': 570 }, now: new Date(at('00:00')) };

  it.each([
    ['23:00', '23:00'],
    ['00:30', '00:30'],
    ['01:00', '09:30'],
    ['08:45', '09:30'],
    ['09:30', '09:30'],
  ])('[NOTIF-004] from 01:00 to 09:30, what wants to go at %s goes at %s', (wanted, sent) => {
    expect(times(planFresh([want('coach', wanted)], own))).toEqual([['coach', at(sent)]]);
  });

  it('[NOTIF-004] hold the morning call of somebody who gets up before they end', () => {
    expect(times(planFresh([MORNING, SESSION], own))).toEqual([
      ['morning', at('09:30')],
      ['session', at('17:15')],
    ]);
  });
});

describe('planned in the middle of the night', () => {
  it('[NOTIF-004] what has waited since 23:00 goes at 07:00, not at once', () => {
    const lastNight = want('coach', '23:00', { on: '2026-12-15' });
    const sent = planFresh([lastNight], { day: WEDNESDAY, now: new Date(at('03:10')) });
    expect(times(sent)).toEqual([['coach', at('07:00')]]);
  });
});
