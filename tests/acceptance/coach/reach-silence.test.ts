import { imBack } from '@/domain/coach/situations';

import {
  ALL,
  at,
  FOOD,
  goesOut,
  hoursAfter,
  idsOf,
  MORNING,
  other,
  reason,
  row,
  SESSION,
  situation,
  THURSDAY,
  TUESDAY,
  WEDNESDAY,
} from './reach';

const named = ALL.map((r) => [r.why, r] as const);

describe('a crisis card showed in the last 72 hours', () => {
  /** The evening before. */
  const crisisAt = at('20:40', TUESDAY);

  it.each(named)('[COACH-033] the coach sends nothing, with every switch on: %s', (_, why) => {
    expect(goesOut([why], { crisisAt })).toEqual([]);
  });

  it.each(['weigh', 'food'] as const)('[COACH-033] Telic’s own reminder about %s is not sent either', (kind) => {
    expect(goesOut([], { crisisAt, others: [other(kind, '15:00')] })).toEqual([]);
  });

  it('[COACH-033] a session that was already planned for today is gone once the card has shown', () => {
    const earlier = [row(MORNING), row(SESSION, 'planned')];
    expect(goesOut([MORNING, SESSION], { crisisAt: at('13:00'), now: new Date(at('13:01')), earlier })).toEqual([]);
  });

  it('[COACH-033] so is one that was planned the evening before', () => {
    const next = reason('session', '17:15', { on: THURSDAY });
    expect(goesOut([next], { day: THURSDAY, now: new Date(at('20:41')), crisisAt: at('20:40') })).toEqual([]);
  });

  it.each(named)('[COACH-033] after 71 hours and 59 minutes still nothing: %s', (_, why) => {
    const shown = hoursAfter(why.at, -72 + 1 / 60);
    expect(goesOut([why], { crisisAt: shown, now: new Date(at('06:00')) })).toEqual([]);
  });

  it.each(named)('[COACH-033] after 72 hours and a minute it is sent again: %s', (_, why) => {
    const shown = hoursAfter(why.at, -72 - 1 / 60);
    // Planned right before, when the 72 hours are over too.
    const now = new Date(Date.parse(why.at) - 30_000);
    expect(idsOf(goesOut([why], { crisisAt: shown, now }))).toEqual([why.id]);
  });

  it('[COACH-033] after that, the reminders about weight and food are back too', () => {
    const others = [other('weigh', '10:00'), other('food', '19:00')];
    expect(idsOf(goesOut([], { crisisAt: at('09:00', '2026-12-12'), others }))).toEqual(['telic-weigh', 'telic-food']);
  });

  it('[COACH-033] and nothing on the Lock Screen gives away that there was one', () => {
    const after = goesOut([MORNING, SESSION, FOOD], { crisisAt: at('05:00', '2026-12-13') });
    expect(after).toHaveLength(3);
    expect(after).toEqual(goesOut([MORNING, SESSION, FOOD]));
  });
});

describe('somebody is sick', () => {
  const SICK = situation();

  it.each(named)('[COACH-033] the coach is quiet until they say that they are back: %s', (_, why) => {
    expect(goesOut([why], { situations: [SICK] })).toEqual([]);
  });

  it('[COACH-033] from the moment they say so, also for what was already planned that day', () => {
    const sent = goesOut([SESSION, FOOD], {
      now: new Date(at('13:00')),
      earlier: [row(SESSION, 'planned'), row(FOOD, 'planned')],
      situations: [situation({ from: WEDNESDAY })],
    });
    expect(sent).toEqual([]);
  });

  it('[COACH-033] also for a morning that is planned the evening before', () => {
    const next = reason('morning', '07:30', { on: THURSDAY });
    expect(goesOut([next], { day: THURSDAY, now: new Date(at('20:00')), situations: [SICK] })).toEqual([]);
  });

  it('[COACH-033] after I’m back it reaches out again', () => {
    expect(idsOf(goesOut([SESSION], { situations: imBack([SICK], WEDNESDAY) }))).toEqual([SESSION.id]);
  });
});

it.each([
  ['something hurts', situation({ kind: 'hurting', detail: ['shoulder'] })],
  ['they travel', situation({ kind: 'travel', detail: ['hotel'], until: THURSDAY })],
  ['they are short on time', situation({ kind: 'short-on-time', minutes: 20, from: WEDNESDAY, until: WEDNESDAY })],
])('[COACH-033] the coach is not silent because %s', (_, one) => {
  expect(idsOf(goesOut([MORNING, SESSION], { situations: [one] }))).toEqual([MORNING.id, SESSION.id]);
});
