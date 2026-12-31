import type { LiftExercise, WorkoutSession } from '../../log';
import { liftsDone, liftWorkouts, longDay, monthName, monthWeeks, openingMonth, shiftMonth } from '../history';

const e = (name: string, exerciseId?: string, done = true): LiftExercise => ({
  name,
  exerciseId,
  sets: [{ weightKg: 50, reps: 5, done }],
});
const s = (day: string, over: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id: day,
  kind: 'lift',
  title: 'Upper',
  day,
  startedAt: `${day}T17:00:00.000Z`,
  endedAt: `${day}T18:00:00.000Z`,
  exercises: [e('Bench press', 'bench-press')],
  run: null,
  mobility: null,
  notes: '',
  ...over,
});

describe('[LIFT-009] the months of history', () => {
  it('goes over the end of a year', () => {
    expect([shiftMonth('2026-01', -1), shiftMonth('2026-12', 1), shiftMonth('2026-05', -7)]).toEqual([
      '2025-12',
      '2027-01',
      '2025-10',
    ]);
    expect([monthName('2026-11'), longDay('2026-11-14')]).toEqual(['November 2026', 'Saturday, November 14']);
  });

  it('starts weeks on Monday and has every day once', () => {
    const weeks = monthWeeks([], '2026-11'); // starts on a Sunday, ends on a Monday
    expect(weeks).toHaveLength(6);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0]!.map((d) => d?.day ?? null)).toEqual([null, null, null, null, null, null, '2026-11-01']);
    expect(weeks.flat().filter(Boolean)).toHaveLength(30);
    expect(monthWeeks([], '2027-02')).toHaveLength(4);
    expect(monthWeeks([], '2028-02').flat().filter(Boolean)).toHaveLength(29);
  });

  it('marks the days, also with two workouts on one', () => {
    const early = s('2026-11-14', { id: 'early', startedAt: '2026-11-14T07:00:00.000Z' });
    const workouts = liftWorkouts([early, s('2026-11-14'), s('2026-11-03'), s('2026-10-30')]);
    const marked = monthWeeks(workouts, '2026-11')
      .flat()
      .flatMap((d) => (d?.workouts.length ? [[d.day, d.workouts.map((w) => w.id)]] : []));
    expect(marked).toEqual([
      ['2026-11-03', ['2026-11-03']],
      ['2026-11-14', ['2026-11-14', 'early']],
    ]);
  });

  it('leaves out runs and a workout that is still open', () => {
    expect(liftWorkouts([s('2026-11-01', { kind: 'run' }), s('2026-11-02', { endedAt: null })])).toEqual([]);
  });

  it('opens on the last month with a workout, and on this one without any', () => {
    expect(openingMonth([], '2026-12-21')).toBe('2026-12');
    expect(openingMonth([s('2026-10-30'), s('2026-11-14')], '2026-12-21')).toBe('2026-11');
    // A phone that went back over the date line has a workout of tomorrow.
    expect(openingMonth([s('2027-01-01')], '2026-12-31')).toBe('2026-12');
  });
});

describe('the lifts of history', () => {
  it('is every lift that was done, the last one first', () => {
    const lifts = liftsDone([
      s('2026-11-01', { exercises: [e('Bench press', 'bench-press'), e('Row', 'row'), e('Curl', 'curl', false)] }),
      s('2026-11-14'),
    ]);
    expect(lifts).toEqual([
      { name: 'Bench press', exerciseId: 'bench-press', times: 2, last: '2026-11-14' },
      { name: 'Row', exerciseId: 'row', times: 1, last: '2026-11-01' },
    ]);
  });

  it('knows an old lift without an id by its name', () => {
    const lifts = liftsDone([s('2026-11-01', { exercises: [e('bench press'), e('Old thing')] }), s('2026-11-14')]);
    expect(lifts).toEqual([
      { name: 'Bench press', exerciseId: 'bench-press', times: 2, last: '2026-11-14' },
      { name: 'Old thing', exerciseId: undefined, times: 1, last: '2026-11-01' },
    ]);
  });

  it('counts a lift that was done twice in a workout once', () => {
    const twice = s('2026-11-01', { exercises: [e('Row', 'row'), e('Row', 'row')] });
    expect(liftsDone([twice])).toMatchObject([{ times: 1 }]);
  });
});
