import { read, tryToRead, weights } from './files';

/**
 * IMP-006: any CSV, once its columns are matched. `columns` counts from 0. Matching them on the screen, and the first row
 * that is read back there, is in the flow accept/import-columns.yml.
 */
const OWN = `Notes,Load,Set no.,Movement,Started,Reps
felt good,185,1,Back Squat,2026-12-14,8
,185,2,Back Squat,2026-12-14,6
tired,95,1,Overhead Press,2026-12-16,10
`;
const MATCHED = { date: 4, exercise: 3, reps: 5, weight: 1 };
const lines = (csv: string, how: Parameters<typeof read>[1]) =>
  read(csv, how).sessions.flatMap((s) =>
    s.exercises.flatMap((e) => e.sets.map((x) => [s.day, e.exerciseId, x.reps, x.weightKg])),
  );

it('[IMP-006] the matched columns are the ones that are read', () => {
  expect(lines(OWN, { columns: MATCHED, unit: 'kg' })).toEqual([
    ['2026-12-14', 'squat', 8, 185],
    ['2026-12-14', 'squat', 6, 185],
    ['2026-12-16', 'ohp', 10, 95],
  ]);
});

it('[IMP-006] another match reads another column', () => {
  expect(lines(OWN, { columns: { ...MATCHED, reps: 2 }, unit: 'kg' }).map((l) => l[2])).toEqual([1, 2, 1]);
});

it('[IMP-006] date, exercise and reps are enough', () => {
  const r = read(OWN, { columns: { ...MATCHED, weight: null } });
  expect(r.found).toBe(2);
  expect(weights(r, 'squat')[0]).toEqual([null, null]);
});

it('[IMP-006] a file with semicolons and decimal commas is read right', () => {
  const csv = 'Datum;Übung;Wdh;Last\n2026-12-14;Back Squat;8;102,5\n';
  expect(lines(csv, { columns: { date: 0, exercise: 1, reps: 2, weight: 3 }, unit: 'kg' })).toEqual([
    ['2026-12-14', 'squat', 8, 102.5],
  ]);
});

it.each([
  ['2026-12-21', '2026-12-21'],
  ['2026-12-21 23:50', '2026-12-21'],
  ['12/21/2026', '2026-12-21'],
  ['21/12/2026', '2026-12-21'],
  ['21 Dec 2026', '2026-12-21'],
])('[IMP-006] a row of %s is on that day', (written, day) => {
  const csv = `When,What,Reps\n${written},Back Squat,8\n`;
  expect(read(csv, { columns: { date: 0, exercise: 1, reps: 2, weight: null } }).sessions.map((s) => s.day)).toEqual([day]);
});

it('[IMP-006] rows without a date or reps are left out, and it says how many', () => {
  const r = read(`${OWN},,,Back Squat,someday,8\n,185,3,Back Squat,2026-12-14,\n`, { columns: MATCHED });
  expect([r.found, r.skippedRows]).toEqual([2, 2]);
});

it('[IMP-006] columns that hold no dates or reps give no workouts, and a reason', () => {
  expect(typeof tryToRead(OWN, { columns: { date: 0, exercise: 3, reps: 3, weight: 1 } })).toBe('string');
});

it('[IMP-004] a file whose columns were matched adds nothing the second time', () => {
  const first = read(OWN, { columns: MATCHED });
  const existing = { sessions: first.sessions, routines: first.routines, customExercises: first.customExercises };
  expect(read(OWN, { columns: MATCHED, existing }).sessions).toEqual([]);
});
