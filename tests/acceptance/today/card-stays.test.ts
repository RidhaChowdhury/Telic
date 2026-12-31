import { cardToShow } from '@/domain/today';

import { aDay, at, HABIT, planned, session, type Day } from './day';

/**
 * cardToShow(shown, day) is what Today asks each time it could draw again. `shown` is the card on the screen, with the time the
 * app left the screen, or null for as long as it is being looked at. Null in place of `shown`: Today was just opened.
 */
const looking = (card: string) => ({ card, awaySince: null });
const left = (card: string, clock: string) => ({ card, awaySince: at(clock).toISOString() });
const show = (shown: ReturnType<typeof looking> | ReturnType<typeof left> | null, over: Partial<Day>) =>
  cardToShow(shown, aDay(over)).card;

describe('while somebody looks at Today', () => {
  it('[TODAY-010] the card does not change after 10 minutes', () => {
    // At 10:55 the clock shows Recovery. From 11:00 on it would show the food of the day.
    expect(show(null, { now: at('10:55') })).toBe('recovery');
    expect(show(looking('recovery'), { now: at('11:05') })).toBe('recovery');
  });

  it.each(['11:00', '14:00', '18:00', '23:59'])('[TODAY-010] the card of 10:55 is still there at %s', (clock) => {
    expect(show(looking('recovery'), { now: at(clock) })).toBe('recovery');
  });

  it('[TODAY-010] a habit or a check-in that comes up meanwhile does not take its place', () => {
    expect(show(looking('day'), { opens: HABIT })).toBe('day');
    expect(show(looking('day'), { settings: { 'today.checkin': 'wednesday' } })).toBe('day');
  });

  it('[TODAY-010] a session that starts is on the card at once', () => {
    expect(show(looking('day'), { openSession: session() })).toBe('resume');
  });

  // Not time passing, but something the person did: TODAY-020 and TODAY-023 want that card gone.
  it('[TODAY-010] a session that was finished or skipped does not stay on the card', () => {
    const now = at('18:00');
    const skip = {
      day: '2026-12-16',
      sportId: 'climb',
      plannedId: 'boulder',
      pick: 'full',
      routineId: null,
      skipped: true,
    } as const;
    expect(show(looking('session'), { now })).toBe('session');
    expect(show(looking('session'), { now, choices: [skip] })).toBe('day');
    expect(show(looking('resume'), { now, planned: [planned({ status: 'done' })] })).toBe('day');
  });
});

describe('after the app was away', () => {
  it('[TODAY-010] for less than 10 minutes, the card is the same', () => {
    expect(show(left('recovery', '10:56'), { now: at('11:05') })).toBe('recovery');
  });

  it('[TODAY-010] for more than 10 minutes, it is chosen again', () => {
    expect(show(left('recovery', '10:54'), { now: at('11:05') })).toBe('day');
  });

  it('[TODAY-010] for a whole day, it is chosen again', () => {
    expect(show(left('day', '13:00'), { now: at('09:00', '2026-12-17') })).toBe('recovery');
  });

  it('[TODAY-010] for less than 10 minutes, with a session started meanwhile, it is that session', () => {
    const openSession = session({ startedAt: at('11:02').toISOString() });
    expect(show(left('recovery', '11:00'), { now: at('11:05'), openSession })).toBe('resume');
  });
});
