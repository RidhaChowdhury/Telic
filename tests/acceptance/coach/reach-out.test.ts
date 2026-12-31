import { DEFAULT_COACH } from '@/contracts/entities/coach';

import {
  ALL,
  at,
  atMost,
  FOOD,
  goesOut,
  idsOf,
  MORNING,
  OFF_TRACK,
  other,
  reach,
  reason,
  row,
  SESSION,
  THURSDAY,
  timesOf,
  TUESDAY,
  WEDNESDAY,
  WEEKLY,
} from './reach';

const at13 = new Date(at('13:00'));

describe('the coach is switched off, or part of it', () => {
  // Whether the morning call goes out without the coach is an open question, in docs/build/BLOCKED.md.
  it.each([
    ['the check-in', WEEKLY],
    ['something that looks off', OFF_TRACK],
    ['a session', SESSION],
    ['food', FOOD],
  ])('[COACH-033] on a new phone, before a yes to the coach, it sends nothing about %s', (_, why) => {
    expect(goesOut([why], { prefs: DEFAULT_COACH })).toEqual([]);
  });

  it('[COACH-033] with the coach on and Reach out first off, it sends nothing at all', () => {
    expect(goesOut(ALL, { prefs: reach({ enabled: false }) })).toEqual([]);
  });

  it('[COACH-033] with both on, it does send', () => {
    expect(idsOf(goesOut([MORNING]))).toEqual([MORNING.id]);
  });

  it.each(ALL.map((r) => [r.why, r] as const))('[COACH-033] the switch for %s stops that one and nothing else', (why, off) => {
    const neighbour = off === OFF_TRACK ? MORNING : OFF_TRACK;
    expect(idsOf(goesOut([off, neighbour], { prefs: reach({ [why]: false }) }))).toEqual([neighbour.id]);
  });

  it('[COACH-033] somebody who said yes to the coach and changed nothing else gets no food nudge', () => {
    expect(goesOut([FOOD], { prefs: { ...DEFAULT_COACH, enabled: true } })).toEqual([]);
  });

  it('[COACH-033] switched off in the middle of the day, what was already planned for the evening is gone', () => {
    const sent = goesOut([MORNING, SESSION], {
      now: at13,
      earlier: [row(MORNING), row(SESSION, 'planned')],
      prefs: reach({ enabled: false }),
    });
    expect(sent).toEqual([]);
  });

  it('[COACH-033] with notifications switched off for the whole app, the coach sends nothing', () => {
    expect(goesOut(ALL, { settings: { 'notif.cap': 'off' } })).toEqual([]);
  });

  it('[COACH-033] with nothing to say, nothing is sent', () => {
    expect(goesOut([])).toEqual([]);
  });
});

describe('the coach has reached out as often as At most allows', () => {
  it.each([
    [1, [MORNING]],
    [2, [MORNING, OFF_TRACK]],
    [3, [MORNING, OFF_TRACK, SESSION]],
  ])('[COACH-033] at most %d: after that many, another reason sends nothing', (max, gone) => {
    const sent = goesOut([FOOD], { ...atMost(max), now: new Date(at('18:00')), earlier: gone.map((r) => row(r)) });
    expect(sent).toEqual([]);
  });

  it('[COACH-033] after one less, it does', () => {
    const sent = goesOut([FOOD], { ...atMost(2), now: new Date(at('18:00')), earlier: [row(MORNING)] });
    expect(idsOf(sent)).toEqual([FOOD.id]);
  });

  it('[COACH-033] somebody who changed nothing gets 2 a day', () => {
    expect(goesOut([MORNING, WEEKLY, OFF_TRACK, SESSION], { prefs: { ...DEFAULT_COACH, enabled: true } })).toHaveLength(2);
  });

  it('[COACH-033] what iOS sent while Telic was closed counts too', () => {
    expect(goesOut([SESSION], { ...atMost(1), now: at13, earlier: [row(MORNING, 'planned')] })).toEqual([]);
  });

  it('[COACH-033] what is planned for later today does not count twice', () => {
    const sent = goesOut([MORNING, SESSION], { ...atMost(2), now: at13, earlier: [row(MORNING), row(SESSION, 'planned')] });
    expect(idsOf(sent)).toEqual([SESSION.id]);
  });

  it('[COACH-033] lowered to 1 after one went out, nothing more is sent that day', () => {
    const sent = goesOut([MORNING, SESSION], { ...atMost(1), now: at13, earlier: [row(MORNING), row(SESSION, 'planned')] });
    expect(sent).toEqual([]);
  });
});

describe('more reasons in a day than At most', () => {
  it('[COACH-033] the morning call and the session go first, whatever wants to go earlier', () => {
    const early = reason('offTrack', '07:10');
    expect(idsOf(goesOut([FOOD, early, SESSION, MORNING], atMost(2)))).toEqual([MORNING.id, SESSION.id]);
  });

  it('[COACH-033] with a single one, it is the morning call', () => {
    expect(idsOf(goesOut([reason('offTrack', '07:10'), SESSION, MORNING], atMost(1)))).toEqual([MORNING.id]);
  });

  it('[COACH-033] after those, the earlier one goes', () => {
    expect(idsOf(goesOut([FOOD, OFF_TRACK, WEEKLY], atMost(2)))).toEqual([WEEKLY.id, OFF_TRACK.id]);
  });

  it('[COACH-033] a morning call whose time has passed takes no place', () => {
    // Telic is opened for the first time that day at 13:00.
    expect(idsOf(goesOut([MORNING, SESSION], { ...atMost(1), now: at13 }))).toEqual([SESSION.id]);
  });

  it('[COACH-033] a kind that is switched off takes no place', () => {
    expect(idsOf(goesOut([MORNING, SESSION], { prefs: reach({ maxPerDay: 1, morning: false }) }))).toEqual([SESSION.id]);
  });

  it('[COACH-033] what was left out today is not sent tomorrow', () => {
    const earlier = [row(MORNING), row(OFF_TRACK, 'dropped')];
    const sent = goesOut([OFF_TRACK], { ...atMost(1), day: THURSDAY, now: new Date(at('21:00')), earlier });
    expect(sent).toEqual([]);
  });

  it('[COACH-033] tomorrow starts at none', () => {
    const next = reason('morning', '07:30', { on: THURSDAY });
    const sent = goesOut([next], { ...atMost(1), day: THURSDAY, now: new Date(at('21:00')), earlier: [row(SESSION)] });
    expect(idsOf(sent)).toEqual([next.id]);
  });

  it('[COACH-033] a day ends at midnight, also for the count', () => {
    // Quiet hours are off.
    const late = reason('offTrack', '23:50', { on: TUESDAY });
    const early = reason('offTrack', '00:10');
    const sent = goesOut([early], {
      ...atMost(1),
      now: new Date(at('00:01')),
      earlier: [row(late, 'sent', TUESDAY)],
      settings: { 'notif.quiet.on': false },
    });
    expect(idsOf(sent)).toEqual([early.id]);
  });
});

describe('At most beside the cap of the whole app', () => {
  it.each([
    [3, '1', 1],
    [1, '3', 1],
    [3, '2', 2],
    [2, '3', 2],
    [3, '3', 3],
  ])('[COACH-033] the lower number wins: at most %d with a cap of %s sends %d', (max, cap, count) => {
    expect(goesOut(ALL, { ...atMost(max), settings: { 'notif.cap': cap } })).toHaveLength(count);
  });

  it('[COACH-033] what Telic sends by itself uses up none of the coach’s own', () => {
    const others = [other('backup', '12:30'), other('winddown', '21:30')];
    expect(idsOf(goesOut([SESSION], { ...atMost(1), others }))).toEqual(['telic-backup', SESSION.id, 'telic-winddown']);
  });

  it('[COACH-033] also not when that went out earlier in the day', () => {
    const backup = { id: 'telic-backup', day: WEDNESDAY, kind: 'backup', at: at('12:30'), state: 'sent' } as const;
    expect(idsOf(goesOut([SESSION], { ...atMost(1), now: at13, earlier: [backup] }))).toEqual([SESSION.id]);
  });

  it('[COACH-033] and still goes out when the coach has used up its own', () => {
    const sent = goesOut([OFF_TRACK, SESSION], {
      ...atMost(1),
      now: at13,
      earlier: [row(MORNING)],
      others: [other('winddown', '21:30')],
    });
    expect(idsOf(sent)).toEqual(['telic-winddown']);
  });
});

describe('quiet hours, 22:00 to 07:00', () => {
  const late = reason('offTrack', '23:00');
  const next = reason('morning', '07:30', { on: THURSDAY });
  const tomorrow = { day: THURSDAY, now: new Date(at('22:30')) };

  it('[COACH-033] what comes up at 23:00 is not sent that evening', () => {
    expect(goesOut([late])).toEqual([]);
  });

  it('[COACH-033] it goes at 07:00', () => {
    expect(timesOf(goesOut([late], tomorrow))).toEqual([[late.id, at('07:00', THURSDAY)]]);
  });

  it('[COACH-033] it counts on the day it goes out: with at most 1, the morning call goes and it does not', () => {
    expect(idsOf(goesOut([late, next], { ...tomorrow, ...atMost(1) }))).toEqual([next.id]);
  });

  it('[COACH-033] it does not use up the evening before', () => {
    // Held until tomorrow, so today's only place is free for the session.
    expect(idsOf(goesOut([late, SESSION], atMost(1)))).toEqual([SESSION.id]);
  });

  it('[COACH-033] one that no longer helps at 07:00 is not sent, and takes no place', () => {
    const over = reason('offTrack', '23:00', { id: 'over', until: at('23:30') });
    const noon = reason('offTrack', '12:00', { on: THURSDAY });
    expect(idsOf(goesOut([over, noon], { ...tomorrow, ...atMost(1) }))).toEqual([noon.id]);
  });
});

/** The same "random" days in every run. */
function* numbers(seed: number) {
  for (let n = seed; ;) yield (n = (n * 48_271) % 2_147_483_647);
}

it('[COACH-033] on 1,000 made-up days the coach is never over At most or the cap, and never inside quiet hours', () => {
  const next = numbers(33);
  const pick = <T>(from: readonly T[]): T => from[next.next().value! % from.length]!;
  const clock = () => `${pick([...Array(24).keys()])}:${pick([...Array(60).keys()])}`;
  let sentInAll = 0;
  for (let i = 0; i < 1000; i++) {
    const reasons = Array.from({ length: pick([0, 1, 3, 6, 20]) }, (_, k) => reason(pick(ALL).why, clock(), { id: `r${k}` }));
    const max = pick([1, 2, 3]);
    const cap = pick(['off', '1', '2', '3']);
    const sent = goesOut(reasons, { ...atMost(max), now: new Date(at('00:00')), settings: { 'notif.cap': cap } });
    expect(sent.length).toBeLessThanOrEqual(Math.min(max, cap === 'off' ? 0 : Number(cap)));
    for (const n of sent) expect(n.at >= at('07:00') && n.at < at('22:00')).toBe(true);
    sentInAll += sent.length;
  }
  expect(sentInAll).toBeGreaterThan(500);
});
