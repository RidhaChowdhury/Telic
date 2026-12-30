import { EMPTY_LOG, logReducer } from '@/state/logStore';

import { added, DECEMBER, hevy, LATE, MACROFACTOR, MONDAY, read, STRONG } from './files';

/** IMP-004. Given a file that was added, when the same file is read again. */
const FILES = [
  ['Hevy', hevy([...MONDAY, ...LATE])],
  ['Strong', STRONG],
  ['MacroFactor', MACROFACTOR],
] as const;

describe.each(FILES)('a file of %s, a second time', (_, csv) => {
  it('[IMP-004] there is no new workout in it, and it says that all of them are here', () => {
    const first = read(csv);
    const again = read(csv, { existing: added(first) });
    expect([first.sessions.length, again.sessions.length]).toEqual([first.found, 0]);
    expect(again.alreadyImported).toBe(first.found);
  });

  it('[IMP-004] no routine and no exercise of the person is added twice', () => {
    const again = read(csv, { existing: added(read(csv)) });
    expect([again.routines, again.customExercises]).toEqual([[], []]);
  });

  it('[IMP-004] a second tap on Add adds nothing more', () => {
    const first = read(csv);
    const add = { type: 'bulk', add: added(first) } as const;
    const log = [add, add].reduce(logReducer, EMPTY_LOG);
    expect(log.sessions).toHaveLength(first.found);
  });
});

it('[IMP-004] read in pounds the first time and in kilograms the second, it is still the same workouts', () => {
  const existing = added(read(STRONG, { unit: 'lb' }));
  expect(read(STRONG, { unit: 'kg', existing }).sessions).toEqual([]);
});

it('[IMP-004] a newer export of the same app adds only what is new', () => {
  const existing = added(read(hevy([...MONDAY, ...LATE])));
  const r = read(hevy([...DECEMBER, ...LATE, ...MONDAY]), { existing });
  expect(r.sessions.map((s) => s.day)).toEqual(['2026-12-14']);
});

it('[IMP-004] two workouts of one day with the same name are added once each', () => {
  const evening = MONDAY.map((row) => row.replace('18:00', '20:30').replace('19:10', '21:00'));
  const first = read(hevy([...MONDAY, ...evening]));
  expect(first.sessions).toHaveLength(2);
  expect(read(hevy([...MONDAY, ...evening]), { existing: added(first) }).sessions).toEqual([]);
});

it('[IMP-004] a workout that was renamed and corrected in Telic does not come in again', () => {
  const first = read(STRONG);
  const sessions = first.sessions.map((s) => ({
    ...s,
    title: 'My day',
    exercises: s.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => ({ ...x, weightKg: 60 })) })),
  }));
  expect(read(STRONG, { existing: { ...added(first), sessions } }).sessions).toEqual([]);
});
