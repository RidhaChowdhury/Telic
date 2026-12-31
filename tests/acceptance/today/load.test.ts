import { sessionLoad } from '@/domain/load';

import { at, planned, session, type Session } from './day';

/**
 * sessionLoad(session, planned) -> { load, effort: { value, guessed } }, or null for a session that is not finished. `session` is the
 * contract's WorkoutSession, `planned` the planned session it came from, or null.
 */
const effort = (value: number, guessed = false) => ({ value, guessed });
const sport = (minutes: number | null) => ({ minutes, style: null });
/** Climbed for an hour by the clock, 12:30 to 13:30. */
const done = (over: Partial<Session> = {}) => session({ endedAt: at('13:30').toISOString(), ...over });

describe('the load of a finished session', () => {
  it('[SPORT-007] is its minutes times its effort', () => {
    expect(sessionLoad(done({ sport: sport(90), effort: effort(7) }), planned())).toEqual({ load: 630, effort: effort(7) });
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('[SPORT-007] counts an effort of %i as given, whatever was planned', (value) => {
    const given = done({ sport: sport(30), effort: effort(value) });
    expect(sessionLoad(given, planned({ effort: 'hard' }))).toEqual({ load: 30 * value, effort: effort(value) });
  });

  it.each<[string, Partial<Session>]>([
    ['climbing', { kind: 'sport', sportId: 'climb', sport: sport(60) }],
    ['swimming', { kind: 'sport', sportId: 'swim', sport: sport(60) }],
    ['walking', { kind: 'sport', sportId: 'walk', sport: sport(60) }],
    ['something typed by hand', { kind: 'sport', sportId: 'custom:slackline', sport: sport(60) }],
    ['lifting', { kind: 'lift', sportId: 'lift' }],
    ['running', { kind: 'run', sportId: 'run', run: { distanceKm: 10, durationSec: 3600 } }],
    ['mobility', { kind: 'mobility', sportId: 'mobility', mobility: { routineId: 'hips', done: [0, 1] } }],
  ])('[SPORT-007] is the same for an hour of %s at an effort of 6', (_, over) => {
    expect(sessionLoad(done({ ...over, effort: effort(6) }), null)?.load).toBeCloseTo(360);
  });

  it.each([
    ['easy', 3, 180],
    ['moderate', 5, 300],
    ['hard', 8, 480],
  ] as const)(
    '[SPORT-007] with the effort skipped, a session planned as %s counts %i, marked as a guess',
    (kind, value, load) => {
      for (const skipped of [null, undefined])
        expect(sessionLoad(done({ sport: sport(60), effort: skipped }), planned({ effort: kind }))).toEqual({
          load,
          effort: effort(value, true),
        });
    },
  );

  it('[SPORT-007] with the effort skipped and nothing planned, is still marked as a guess', () => {
    const said = sessionLoad(done({ sport: sport(60), effort: null }), null)!;
    expect(said.effort.guessed).toBe(true);
    expect([3, 5, 8]).toContain(said.effort.value);
    expect(said.load).toBe(60 * said.effort.value);
  });

  it('[SPORT-007] keeps a stored guess a guess', () => {
    const guessed = done({ sport: sport(60), effort: effort(3, true) });
    expect(sessionLoad(guessed, null)).toEqual({ load: 180, effort: effort(3, true) });
  });

  it('[SPORT-007] takes the minutes that were typed, else the moving time, else the clock', () => {
    const load = (over: Partial<Session>) => sessionLoad(done({ effort: effort(5), ...over }), null)?.load;
    expect(load({ sport: sport(45) })).toBe(225);
    expect(load({ kind: 'run', sportId: 'run', run: { distanceKm: 8, durationSec: 2400 } })).toBeCloseTo(200);
    expect(load({ kind: 'run', sportId: 'run', run: { distanceKm: 8, durationSec: null } })).toBe(300);
    expect(load({ sport: sport(null) })).toBe(300);
    expect(load({})).toBe(300);
  });

  it('[SPORT-007] is right over midnight', () => {
    const late = { startedAt: at('23:30').toISOString(), endedAt: at('00:30', '2026-12-17').toISOString() };
    expect(sessionLoad(done({ ...late, effort: effort(4) }), null)?.load).toBe(240);
  });

  it('[SPORT-007] is 0 for 0 minutes, and has no ceiling', () => {
    expect(sessionLoad(done({ sport: sport(0), effort: effort(9) }), null)?.load).toBe(0);
    expect(sessionLoad(done({ sport: sport(1440), effort: effort(10) }), null)?.load).toBe(14_400);
  });

  it('[SPORT-007] does not exist while the session is still going on', () => {
    expect(sessionLoad(session({ effort: null }), planned())).toBeNull();
  });
});
