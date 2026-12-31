import { pickCard } from '@/domain/today';

import {
  aDay,
  aLiftingDay,
  at,
  BOULDER,
  CLIMBS,
  doing,
  HABIT,
  HOME,
  LIFTS,
  MONDAY,
  opened,
  openedOn,
  planned,
  session,
  SICK,
  THE_WALL,
  WEDNESDAY,
  YESTERDAY,
  type Day,
  type Open,
} from './day';

const card = (over: Partial<Day> = {}) => pickCard(aDay(over)).card;
/** What the plan and the clock show at 1 pm on this day, when nothing was learned. */
const CLOCK = 'day';

describe('the plan and the clock', () => {
  it.each([
    ['03:59', 'day'],
    ['04:00', 'recovery'],
    ['10:59', 'recovery'],
    ['11:00', 'day'],
    ['17:14', 'day'],
    ['17:15', 'session'],
    ['18:45', 'session'],
    ['18:46', 'day'],
    ['23:59', 'day'],
  ])('[TODAY-008] at %s, with a session that is usually at 18:00, show %s', (clock, expected) => {
    expect(card({ now: at(clock) })).toBe(expected);
  });

  it.each([
    ['16:54', 'day'],
    ['17:40', 'session'],
    ['18:26', 'day'],
  ])('[TODAY-008] take 17:40 when there is no usual time: at %s they show %s', (clock, expected) => {
    expect(card({ now: at(clock), usualMin: {} })).toBe(expected);
  });

  it('[TODAY-008] show no session on a rest day, or when it is done', () => {
    expect(card({ now: at('18:00'), planned: [] })).toBe('day');
    expect(card({ now: at('18:00'), planned: [planned({ status: 'done' })] })).toBe('day');
  });

  it('[TODAY-008] show the food of the day in the morning when Apple Health is not connected', () => {
    expect(card({ now: at('07:10'), healthConnected: false, band: null })).toBe('day');
  });
});

describe('a habit', () => {
  it('[TODAY-008] wins from 5 opens on 3 days', () => {
    const opens = openedOn([1, 1, 2, 2, 3], '13:00', 'recovery');
    expect(card({ opens })).toBe('recovery');
  });

  it('[TODAY-008] does not win with 4 opens', () => {
    expect(card({ opens: openedOn([1, 2, 3, 4], '13:00', 'recovery') })).toBe(CLOCK);
  });

  it('[TODAY-008] does not win with 6 opens on 2 days', () => {
    expect(card({ opens: openedOn([1, 1, 1, 2, 2, 2], '13:00', 'recovery') })).toBe(CLOCK);
  });

  it.each([
    [3, 2, 'recovery', '60%'],
    [6, 4, 'recovery', '60%'],
    [4, 3, CLOCK, '57%'],
    [5, 5, CLOCK, 'half'],
  ])('[TODAY-008] with %i opens of Recovery and %i of the plan shows %s: %s', (recovery, plan, expected) => {
    const days = (count: number) => Array.from({ length: count }, (_, i) => i + 1);
    const opens = [...openedOn(days(recovery), '13:00', 'recovery'), ...openedOn(days(plan), '12:50', 'plan')];
    expect(card({ opens })).toBe(expected);
  });

  it('[TODAY-008] is counted in the newest 10 only', () => {
    const older = Array.from({ length: 20 }, (_, i) => i + 20);
    const mixed = [...openedOn([1, 2, 3, 4, 5], '13:00', 'recovery'), ...openedOn([6, 7, 8, 9, 10], '13:00', 'plan')];
    expect(card({ opens: [...mixed, ...openedOn(older, '13:00', 'recovery')] })).toBe(CLOCK);
    expect(card({ opens: [...HABIT, ...openedOn(older, '13:00', 'plan')] })).toBe('recovery');
  });

  it('[TODAY-008] is forgotten after 56 days', () => {
    expect(card({ opens: openedOn([51, 52, 53, 54, 55], '13:00', 'recovery') })).toBe('recovery');
    expect(card({ opens: openedOn([57, 58, 59, 60, 61], '13:00', 'recovery') })).toBe(CLOCK);
  });

  it.each([
    ['12:14', CLOCK],
    ['12:15', 'recovery'],
    ['13:45', 'recovery'],
    ['13:46', CLOCK],
  ])('[TODAY-008] of %s shows %s at 13:00: it counts within 45 minutes', (clock, expected) => {
    expect(card({ opens: openedOn([1, 2, 3, 4, 5], clock, 'recovery') })).toBe(expected);
  });

  it('[TODAY-008] of 23:40 counts at 00:10, on the other side of midnight', () => {
    // 00:10 on Wednesday still belongs to Tuesday, which has a session too.
    const night = { now: at('00:10'), planned: [planned({ day: YESTERDAY })] };
    expect(card({ ...night, opens: openedOn([2, 3, 4, 5, 6], '23:40', 'recovery') })).toBe('recovery');
  });

  it('[TODAY-008] of rest days does not count on a training day, and the other way round', () => {
    const onRestDays = openedOn([1, 2, 3, 4, 5], '13:00', 'recovery', { dayKind: 'rest' });
    expect(card({ opens: onRestDays })).toBe(CLOCK);
    expect(card({ opens: onRestDays, planned: [] })).toBe('recovery');
    expect(card({ opens: HABIT, planned: [] })).toBe(CLOCK);
  });

  it('[TODAY-008] that is done for today gives way to the plan and the clock, not to the second habit', () => {
    const opens = [...openedOn([1, 2, 3, 4, 5, 6], '13:00', 'training'), ...openedOn([7, 8, 9, 10], '13:00', 'recovery')];
    expect(card({ opens })).toBe('session');
    expect(card({ opens, planned: [planned({ status: 'done' })] })).toBe(CLOCK);
  });

  it('[TODAY-008] is not used when learning is switched off', () => {
    expect(card({ opens: HABIT, settings: { 'today.learn': false } })).toBe(CLOCK);
  });
});

describe('a habit of one place', () => {
  const THERE = { placeId: THE_WALL.id };
  /** Recovery at the wall and the plan at home, at the same time of day. The plan was opened later and more often. */
  const twoPlaces: Open[] = [
    ...openedOn([11, 12, 13, 14, 15], '13:00', 'recovery', THERE),
    ...openedOn([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], '13:00', 'plan', { placeId: HOME.id }),
  ];
  /** Recovery at the wall, at any hour but this one. */
  const anyHour = ['06:30', '08:00', '16:30', '19:00', '21:00'].map((clock, i) => opened(i + 1, clock, 'recovery', THERE));

  it('[TODAY-008] wins there and not elsewhere', () => {
    expect(card({ opens: twoPlaces, place: THE_WALL })).toBe('recovery');
    expect(card({ opens: twoPlaces, place: HOME })).toBe('plan');
  });

  it('[TODAY-008] wins there at any hour, except at home', () => {
    expect(card({ opens: anyHour, place: THE_WALL })).toBe('recovery');
    expect(card({ opens: anyHour.map((o) => ({ ...o, placeId: HOME.id })), place: HOME })).toBe(CLOCK);
  });

  it('[TODAY-008] is not used when the place is unknown, or when places are switched off', () => {
    expect(card({ opens: anyHour, place: null })).toBe(CLOCK);
    expect(card({ opens: anyHour, place: THE_WALL, settings: { 'today.place': false } })).toBe(CLOCK);
  });
});

/** Days that lead to different cards. */
const DAYS: readonly (readonly [string, Day])[] = [
  ['a morning', aDay({ now: at('07:00') })],
  ['the usual training time', aDay({ now: at('18:00') })],
  ['a habit', aDay({ opens: HABIT })],
  ['two screens used equally often', aDay({ opens: [...HABIT, ...openedOn([1, 2, 3, 4, 5], '13:00', 'plan')] })],
  ['a habit at a place', aDay({ opens: HABIT.map((o) => ({ ...o, placeId: THE_WALL.id })), place: THE_WALL })],
  ['a sick day', aDay({ situations: [SICK] })],
  ['two sessions at the same usual time', aDay({ now: at('18:00'), planned: [BOULDER, planned({ id: 'second', order: 1 })] })],
];

describe('the same day twice', () => {
  afterEach(() => jest.useRealTimers());

  it.each(DAYS)('[TODAY-006] gives the same card for %s, whatever the time on the clock of the phone', (_, day) => {
    jest.useFakeTimers({ now: at('07:30') });
    const first = pickCard(day);
    jest.setSystemTime(at('23:30', '2027-06-01'));
    expect(pickCard(day)).toEqual(first);
  });

  it.each(DAYS)('[TODAY-006] gives the same card for %s, in whatever order the log is read', (_, day) => {
    const turned = { ...day, opens: [...day.opens].reverse(), planned: [...day.planned].reverse() };
    expect(pickCard(turned)).toEqual(pickCard(day));
  });
});

describe('a session in progress', () => {
  const openSession = session();
  const YES = {
    placeId: THE_WALL.id,
    card: 'recovery',
    answer: 'yes',
    ignored: 0,
    at: at('10:00', MONDAY).toISOString(),
  } as const;

  it.each<[string, Partial<Day>]>([
    ['nothing was learned', {}],
    ['another card is a habit', { opens: HABIT }],
    ['another card is a habit at this place', { opens: HABIT.map((o) => ({ ...o, placeId: THE_WALL.id })), place: THE_WALL }],
    ['another card was asked for at this place', { place: THE_WALL, placeCards: [YES] }],
    ['another card is pinned', { settings: { 'today.first': 'food' } }],
    ['the app was opened from a notification', { openedFrom: { card: 'recovery', at: at('12:59').toISOString() } }],
    ['it is morning', { now: at('08:00'), openSession: session({ startedAt: at('07:30').toISOString() }) }],
    ['the planned session is done already', { planned: [planned({ status: 'done' })] }],
    ['nothing is planned', { planned: [] }],
    ['the person has no sports', { sports: [], planned: [] }],
    ['cards are hidden', { settings: { 'today.card.recovery': false, 'today.card.food': false } }],
    ['learning is off', { settings: { 'today.learn': false, 'today.place': false } }],
  ])('[TODAY-007] is on the card when %s', (_, over) => {
    expect(card({ openSession, ...over })).toBe('resume');
  });

  it('[TODAY-007] is on the card for lifting as for any other sport', () => {
    const lifting = session({ kind: 'lift', sportId: 'lift', title: 'Upper' });
    expect(pickCard(aLiftingDay({ openSession: lifting, opens: HABIT })).card).toBe('resume');
    expect(card({ openSession: lifting, sports: doing(CLIMBS, LIFTS) })).toBe('resume');
  });

  it.each(['00:30', '03:59', '04:00', '09:00'])(
    '[TODAY-007] is still on the card at %s, when it was started the evening before',
    (clock) => {
      const late = session({ startedAt: at('23:30').toISOString(), day: WEDNESDAY });
      expect(card({ openSession: late, now: at(clock, '2026-12-17'), opens: HABIT })).toBe('resume');
    },
  );

  it('[TODAY-007] is the only thing that shows that card', () => {
    expect(DAYS.map(([, day]) => pickCard(day).card)).not.toContain('resume');
  });
});

describe('a session, a sick pause and the weekly check-in at once', () => {
  const now = at('13:00', MONDAY);
  const monday = { now, planned: [planned({ day: MONDAY })], checkIns: [] };
  const openSession = session({ day: MONDAY, startedAt: at('12:30', MONDAY).toISOString() });
  const sick = { ...SICK, from: '2026-12-11' };

  it('[TODAY-023] the session comes first, then Paused, then the check-in, as each one ends', () => {
    const cards = [
      card({ ...monday, openSession, situations: [sick] }),
      card({ ...monday, situations: [sick] }),
      card({ ...monday, situations: [{ ...sick, until: '2026-12-13' }] }),
      card({ ...monday, checkIns: [MONDAY] }),
    ];
    expect(cards).toEqual(['resume', 'paused', 'checkin', CLOCK]);
  });

  it('[TODAY-023] none of the three gives way to a habit, a pinned card or the morning', () => {
    const others = {
      now: at('08:00', MONDAY),
      opens: openedOn([1, 2, 3, 4, 5], '08:00', 'food'),
      settings: { 'today.first': 'food' },
    };
    expect(card({ ...monday, ...others, openSession, situations: [sick] })).toBe('resume');
    expect(card({ ...monday, ...others, situations: [sick] })).toBe('paused');
    expect(card({ ...monday, ...others })).toBe('checkin');
  });

  it('[TODAY-023] Paused stays until the person says otherwise, also for weeks', () => {
    expect(card({ situations: [{ ...SICK, from: '2026-11-20' }] })).toBe('paused');
  });

  it('[TODAY-023] Paused shows without Telic Pro', () => {
    expect(card({ ...monday, situations: [sick], pro: false, checkIns: ['2026-12-07'] })).toBe('paused');
  });
});

describe('the weekly check-in', () => {
  const FREE = { pro: false, planned: [planned({ day: MONDAY })] };
  const USED = { ...FREE, checkIns: ['2026-12-07'] };

  it.each([
    ['08:00', 'recovery'],
    ['13:00', 'day'],
    ['18:00', 'session'],
  ])('[TODAY-025] does not show at %s on Monday without a subscription once the free one is used: %s does', (clock, expected) => {
    expect(card({ ...USED, now: at(clock, MONDAY) })).toBe(expected);
  });

  it('[TODAY-025] stays away however long ago the free one was', () => {
    expect(card({ ...FREE, checkIns: ['2026-06-01'], now: at('13:00', MONDAY) })).toBe(CLOCK);
  });

  it('[TODAY-025] gives way to a pinned card or a habit as well', () => {
    const now = at('13:00', MONDAY);
    expect(card({ ...USED, now, settings: { 'today.first': 'recovery' } })).toBe('recovery');
    expect(card({ ...USED, now, opens: openedOn([3, 4, 5, 6, 7], '13:00', 'recovery') })).toBe('recovery');
  });

  it('[TODAY-025] shows on Monday for the first time without a subscription, and every Monday with one', () => {
    expect(card({ ...FREE, now: at('13:00', MONDAY) })).toBe('checkin');
    expect(card({ ...USED, pro: true, now: at('13:00', MONDAY) })).toBe('checkin');
  });

  it('[TODAY-025] shows on the day that was chosen in Settings, and on no other', () => {
    const settings = { 'today.checkin': 'wednesday' };
    expect(card({ settings })).toBe('checkin');
    expect(card({ settings, pro: false, checkIns: ['2026-12-09'] })).toBe(CLOCK);
    expect(card({ settings, now: at('13:00', MONDAY) })).toBe(CLOCK);
  });

  it('[TODAY-025] Monday runs from 04:00 to 03:59', () => {
    expect(card({ now: at('03:59', MONDAY) })).not.toBe('checkin');
    expect(card({ now: at('04:00', MONDAY) })).toBe('checkin');
    expect(card({ now: at('03:59', '2026-12-15') })).toBe('checkin');
    expect(card({ now: at('04:00', '2026-12-15') })).not.toBe('checkin');
  });
});
