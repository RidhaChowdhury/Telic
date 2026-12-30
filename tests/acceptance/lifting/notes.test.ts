import { lastNote } from '@/domain/lifting';
import { setNote } from '@/domain/lifting/edit';
import type { WorkoutSession } from '@/domain/log';
import { EMPTY_LOG, hydrate, logReducer, type LogState } from '@/state/logStore';

import { doSets, finish, fourLifts, lift } from './workout';

const DAYS = ['2026-03-02', '2026-03-09', '2026-03-16'] as const;

/** Does Bench on one of the days, writes `note` on it (or nothing), and saves the finished workout. */
function train(log: LogState, day: (typeof DAYS)[number], note?: string): LogState {
  const start = `${day}T17:00:00.000Z`;
  const open: WorkoutSession = { ...doSets(fourLifts(), 2), id: day, day, startedAt: start };
  const written = note === undefined ? open : setNote(open, 0, note);
  return logReducer(log, { type: 'session/put', session: finish(written, Date.parse(start) + 3_600_000) });
}
/** The note on a lift when it is done again. */
const shownNext = (log: LogState, name = 'Bench') => lastNote(log.sessions, lift(name));

describe('a note on a lift', () => {
  it('[LIFT-133] shows the next time the lift is done', () => {
    expect(shownNext(train(EMPTY_LOG, DAYS[0], 'Seat on 4'))).toBe('Seat on 4');
  });

  it('[LIFT-133] still shows after the app was closed', () => {
    const saved = JSON.stringify(train(EMPTY_LOG, DAYS[0], 'Seat on 4'));
    expect(shownNext(hydrate(JSON.parse(saved)))).toBe('Seat on 4');
  });

  it('[LIFT-133] goes on showing after a workout where nothing was written', () => {
    expect(shownNext(train(train(EMPTY_LOG, DAYS[0], 'Seat on 4'), DAYS[1]))).toBe('Seat on 4');
  });

  it('[LIFT-133] gives way to a newer one', () => {
    expect(shownNext(train(train(EMPTY_LOG, DAYS[0], 'Seat on 4'), DAYS[1], 'Seat on 5'))).toBe('Seat on 5');
  });

  it.each([
    ['empty', ''],
    ['with only spaces', '   '],
  ])('[LIFT-133] saved %s clears it from then on', (_, text) => {
    const cleared = train(train(EMPTY_LOG, DAYS[0], 'Seat on 4'), DAYS[1], text);
    expect(shownNext(cleared)).toBeNull();
    expect(shownNext(train(cleared, DAYS[2]))).toBeNull();
  });

  it('[LIFT-133] does not show on another lift', () => {
    expect(shownNext(train(EMPTY_LOG, DAYS[0], 'Seat on 4'), 'Row')).toBeNull();
  });
});
