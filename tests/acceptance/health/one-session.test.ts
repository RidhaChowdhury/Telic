import type { z } from 'zod';

import type { HealthWorkout } from '@/contracts/entities/recovery';
import type { WorkoutSession } from '@/contracts/entities/training';
import { mergeWorkouts } from '@/data/health/merge';

/**
 * SPORT-014 and the "once" of SPORT-010: what was logged in Telic beside what a Watch or another app put in Apple Health.
 *
 * `mergeWorkouts(sessions, workouts)` of `@/data/health/merge` takes the finished sessions of Telic and the workouts read from
 * Health, both in the shape of the contract, and gives each thing the person did once, in any order. Which of Apple's types
 * belongs to which sport is the table in docs/specs/sports.md, part B 4.
 */
type Session = z.infer<typeof WorkoutSession>;
type FromHealth = z.infer<typeof HealthWorkout>;
/** The fields of a HealthWorkout, with the session's own id when there is one. Null: only Health has it. */
type Shown = FromHealth & { readonly session: Session | null };
const merged = (sessions: readonly Session[], workouts: readonly FromHealth[]): Shown[] => [...mergeWorkouts(sessions, workouts)];
const ids = (shown: readonly Shown[]) => shown.map((x) => x.id).sort();

const DAY = '2026-12-30';
/** The time on that day. The tests run in UTC. */
const at = (clock: string) => `${DAY}T${clock}.000Z`;

/** An hour of climbing that was logged as 55 minutes. */
const session = (over: Partial<Session> = {}): Session => ({
  id: 'telic-1',
  kind: 'sport',
  sportId: 'climb',
  title: 'Boulder with Mo',
  day: DAY,
  startedAt: at('18:00:00'),
  endedAt: at('19:00:00'),
  exercises: [],
  run: null,
  mobility: null,
  notes: 'New shoes',
  sport: { minutes: 55, style: 'boulder' },
  effort: { value: 7, guessed: false },
  ...over,
});
/** The same hour, as a Watch saw it. */
const watch = (over: Partial<FromHealth> = {}): FromHealth => ({
  id: 'health-1',
  day: DAY,
  start: at('18:01:30'),
  end: at('19:03:00'),
  activity: 'climbing',
  minutes: 61.5,
  kcal: 412,
  distanceKm: null,
  avgHr: 131,
  source: 'Watch',
  ...over,
});
const RUN = session({
  kind: 'run',
  sportId: 'run',
  title: 'Easy run',
  sport: null,
  run: { distanceKm: null, durationSec: null },
});

describe('a Telic session and a Health workout of the same thing', () => {
  it('[SPORT-014] show as one session, with the heart rate and energy of Health', () => {
    const shown = merged([session()], [watch()]);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ id: 'telic-1', avgHr: 131, kcal: 412 });
  });

  it('[SPORT-014] keep what Telic logged: the name, the time, the minutes, the effort and the note', () => {
    const [shown] = merged([session()], [watch()]);
    expect(shown).toMatchObject({ day: DAY, start: at('18:00:00'), end: at('19:00:00'), minutes: 55 });
    expect(shown!.session).toEqual(session());
  });

  it('[SPORT-014] take the distance from Health when none was logged', () => {
    const [shown] = merged([RUN], [watch({ activity: 'running', distanceKm: 8.2 })]);
    expect(shown!.distanceKm).toBe(8.2);
  });

  it('[SPORT-014] keep the distance and the heart rate of a run that Telic has', () => {
    const run = { ...RUN, run: { distanceKm: 8, durationSec: null, avgHr: 150 } };
    const [shown] = merged([run], [watch({ activity: 'running', distanceKm: 8.2, avgHr: 148 })]);
    expect(shown).toMatchObject({ distanceKm: 8, avgHr: 150, kcal: 412 });
  });

  it('[SPORT-014] keep the distance of any other sport that was typed in', () => {
    const ride = session({ sportId: 'bike', title: 'Ride', sport: { minutes: 60, style: null, distanceKm: 30 } });
    const [shown] = merged([ride], [watch({ activity: 'cycling', distanceKm: 32.5 })]);
    expect(shown!.distanceKm).toBe(30);
  });

  it('[SPORT-014] leave out what neither has, and do not call it 0', () => {
    const [shown] = merged([session()], [watch({ kcal: null, avgHr: null })]);
    expect(shown).toMatchObject({ id: 'telic-1', kcal: null, avgHr: null, distanceKm: null });
  });

  it('[SPORT-014] show as one across midnight, on the day Telic has', () => {
    const late = session({ startedAt: at('23:59:30'), endedAt: '2026-12-31T00:40:00.000Z' });
    const shown = merged(
      [late],
      [watch({ day: '2026-12-31', start: '2026-12-31T00:01:00.000Z', end: '2026-12-31T00:41:00.000Z' })],
    );
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ id: 'telic-1', day: DAY });
  });
});

describe('how close the two starts must be', () => {
  it.each(['17:58:00', '17:58:01', '18:00:00', '18:01:59', '18:02:00'])(
    '[SPORT-014] Telic at 18:00:00 and Health at %s are one session',
    (start) => {
      expect(merged([session()], [watch({ start: at(start) })])).toHaveLength(1);
    },
  );

  it('[SPORT-014] 2 minutes and 1 second apart are two', () => {
    // Stopped after 2 minutes, so the two do not overlap either.
    const short = session({ endedAt: at('18:02:00'), sport: { minutes: 2, style: null } });
    const shown = merged([short], [watch({ start: at('18:02:01') })]);
    expect(ids(shown)).toEqual(['health-1', 'telic-1']);
  });
});

describe('the same type', () => {
  it.each([
    ['lift', 'traditionalStrengthTraining'],
    ['lift', 'functionalStrengthTraining'],
    ['lift', 'coreTraining'],
    ['run', 'running'],
    ['mobility', 'flexibility'],
    ['mobility', 'cooldown'],
    ['mobility', 'preparationAndRecovery'],
  ] as const)('[SPORT-014] a %s session of Telic is %s in Health', (kind, activity) => {
    const own = session({ kind, sportId: kind, sport: null });
    expect(merged([own], [watch({ activity })])).toHaveLength(1);
  });

  it.each([
    ['swim', 'swimming'],
    ['bike', 'cycling'],
    ['row', 'rowing'],
    ['walk', 'walking'],
    ['hike', 'hiking'],
    ['pickleball', 'pickleball'],
    ['table-tennis', 'tableTennis'],
    ['padel', 'other'],
    ['soccer', 'soccer'],
    ['football', 'americanFootball'],
    ['ultimate', 'discSports'],
    ['boxing', 'boxing'],
    ['bjj', 'martialArts'],
    ['hiit', 'highIntensityIntervalTraining'],
    ['tai-chi', 'taiChi'],
    ['dance', 'socialDance'],
    ['ski', 'downhillSkiing'],
    ['xc-ski', 'crossCountrySkiing'],
    ['skate', 'skatingSports'],
    ['kayak', 'paddleSports'],
    ['wheelchair', 'wheelchairRunPace'],
    ['custom:slackline', 'other'],
  ])('[SPORT-014] the sport %s is %s in Health', (sportId, activity) => {
    expect(merged([session({ sportId })], [watch({ activity })])).toHaveLength(1);
  });

  it('[SPORT-014] a lift from before sports had ids is still a lift', () => {
    const lift = session({ kind: 'lift', sportId: undefined, sport: undefined, effort: undefined });
    expect(merged([lift], [watch({ activity: 'traditionalStrengthTraining' })])).toHaveLength(1);
  });

  it('[SPORT-014] another type at the same time stays a session of its own', () => {
    const shown = merged([session()], [watch({ activity: 'running', start: at('18:00:00') })]);
    expect(ids(shown)).toEqual(['health-1', 'telic-1']);
    expect(shown.find((x) => x.id === 'telic-1')).toMatchObject({ kcal: null, avgHr: null });
  });
});

describe('each thing the person did shows once', () => {
  it('[SPORT-010] a workout that only Health has shows as it is', () => {
    const [shown] = merged([], [watch()]);
    expect(shown).toMatchObject({ ...watch(), session: null });
  });

  it('[SPORT-010] two climbs on one day both show', () => {
    const morning = watch({ id: 'health-2', start: at('08:00:00'), end: at('09:00:00') });
    expect(ids(merged([], [morning, watch()]))).toEqual(['health-1', 'health-2']);
  });

  it('[SPORT-010] a workout that another app copied from the Watch shows once', () => {
    const copy = watch({ id: 'health-2', start: at('18:01:31'), avgHr: null, source: 'Other app' });
    expect(merged([], [watch(), copy])).toHaveLength(1);
  });

  it("[SPORT-010] Telic's own copy in Health is not a second session, also after its time was changed", () => {
    const changed = session({ startedAt: at('17:30:00'), health: { status: 'saved', workoutId: 'health-1', kcal: 300 } });
    const shown = merged([changed], [watch({ start: at('18:00:00'), source: 'Telic', avgHr: null })]);
    expect(ids(shown)).toEqual(['telic-1']);
  });

  it("[SPORT-014] Telic's own copy and the Watch's workout are one session, with the heart rate of the Watch", () => {
    const saved = session({ health: { status: 'saved', workoutId: 'health-2', kcal: 300 } });
    const own = watch({ id: 'health-2', start: at('18:00:00'), end: at('19:00:00'), kcal: 300, avgHr: null, source: 'Telic' });
    const shown = merged([saved], [own, watch()]);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ id: 'telic-1', avgHr: 131 });
  });

  it('[SPORT-014] one Health workout fills in one session, so its energy is never counted twice', () => {
    const byMistake = session({ id: 'telic-0', endedAt: at('18:01:00'), sport: { minutes: 1, style: null } });
    const real = session({ startedAt: at('18:01:20') });
    const shown = merged([byMistake, real], [watch()]);
    expect(ids(shown)).toEqual(['telic-0', 'telic-1']);
    expect(shown.filter((x) => x.kcal !== null)).toHaveLength(1);
  });

  it('[SPORT-014] with Health off, a session shows as it was logged, without a heart rate or energy', () => {
    const [shown] = merged([session()], []);
    expect(shown).toMatchObject({ id: 'telic-1', minutes: 55, kcal: null, avgHr: null, distanceKm: null });
  });
});
