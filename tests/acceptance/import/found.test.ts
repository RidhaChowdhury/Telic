import { libraryExercise } from '@/data/exercises/library';

import { added, busyMonths, DECEMBER, hevy, LATE, MACROFACTOR, MONDAY, read, STRONG, strong, weights } from './files';

/** IMP-002. Given an export of an app from the list, when it is read. The flow accept/import-columns.yml shows it on a screen. */
const THREE = hevy([...DECEMBER, ...LATE, ...MONDAY]);

describe('what was found', () => {
  it('[IMP-002] it counts the workouts, not the rows', () => {
    expect(read(THREE).found).toBe(3);
  });

  it('[IMP-002] it says how many workouts each month has, oldest first', () => {
    expect(busyMonths(read(THREE))).toEqual([
      ['2026-11', 2],
      ['2026-12', 1],
    ]);
  });

  it('[IMP-002] workouts that are in Telic already are counted, and are not among the new ones', () => {
    const existing = added(read(hevy(MONDAY)));
    const r = read(THREE, { existing });
    expect([r.found, r.alreadyImported, r.sessions.length]).toEqual([3, 1, 2]);
    expect(busyMonths(r)).toEqual([
      ['2026-11', 2],
      ['2026-12', 1],
    ]);
  });

  it.each([
    ['Hevy in pounds', hevy(MONDAY, 'lbs'), 'lb'],
    ['Hevy in kilograms', hevy(MONDAY, 'kg'), 'kg'],
    ['MacroFactor in pounds', MACROFACTOR, 'lb'],
  ])('[IMP-002] %s: it says the unit that the file names', (_, csv, unit) => {
    expect(read(csv)).toMatchObject({ unit, unitInFile: true });
  });

  it('[IMP-002] two years of workouts with 12 sets each are all counted', () => {
    const days = Array.from({ length: 730 }, (_, i) => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10));
    const csv = strong(
      days.flatMap((d) =>
        Array.from({ length: 12 }, (_, i) => `${d} 18:00:00,"Daily",1h,"Bench Press (Barbell)",${i + 1},100,5,0,0,"","",`),
      ),
    );
    const r = read(csv);
    expect(r.found).toBe(730);
    expect(r.sessions.flatMap((s) => s.exercises.flatMap((e) => e.sets))).toHaveLength(8760);
    expect(busyMonths(r)).toHaveLength(24);
  });
});

describe('nothing is added by reading', () => {
  it('[IMP-002] the log it was read against is as it was', () => {
    const existing = added(read(hevy(MONDAY)));
    const before = JSON.stringify(existing);
    read(THREE, { existing });
    expect(JSON.stringify(existing)).toBe(before);
  });
});

describe('the workouts that Add will add', () => {
  it('[IMP-002] Hevy: each has its name, its day and how long it took', () => {
    expect(
      read(THREE)
        .sessions.map((s) => [s.day, s.title, (Date.parse(s.endedAt ?? '') - Date.parse(s.startedAt)) / 60_000])
        .sort(),
    ).toEqual([
      ['2026-11-02', 'Upper', 70],
      ['2026-11-30', 'Lower', 70],
      ['2026-12-14', 'Upper', 50],
    ]);
  });

  it('[IMP-002] Strong: each has its name, its day and how long it took', () => {
    expect(
      read(STRONG).sessions.map((s) => [s.day, s.title, (Date.parse(s.endedAt ?? '') - Date.parse(s.startedAt)) / 60_000]),
    ).toEqual([
      ['2026-11-02', 'Upper', 70],
      ['2026-11-09', 'Upper', 62],
    ]);
  });

  it('[IMP-002] one that goes past midnight is one workout, on the day it began', () => {
    expect(read(hevy(LATE)).sessions.map((s) => [s.day, s.exercises.flatMap((e) => e.sets).length])).toEqual([['2026-11-30', 2]]);
  });

  it('[IMP-002] two on one day with the same name stay two', () => {
    const evening = MONDAY.map((row) => row.replace('18:00', '20:30').replace('19:10', '21:00'));
    expect(read(hevy([...MONDAY, ...evening])).found).toBe(2);
  });

  it('[IMP-002] a warm-up of Hevy stays a warm-up', () => {
    expect(read(hevy(MONDAY)).sessions[0]?.exercises[0]?.sets.map((s) => [s.kind ?? 'work', s.reps])).toEqual([
      ['warmup', 5],
      ['work', 8],
      ['work', 7],
    ]);
  });

  it('[IMP-002] a name with a comma, quotes, a new line, emoji and another alphabet is kept', () => {
    const rows = MONDAY.map((row) => row.replace('"Upper"', '"Push, ""heavy""\nday 💪 жим"'));
    expect(read(hevy(rows)).sessions.map((s) => s.title)).toEqual(['Push, "heavy"\nday 💪 жим']);
  });

  it('[IMP-002] rows without reps are left out, and it says how many', () => {
    const cardio = '"Upper","2 Nov 2026, 18:00","2 Nov 2026, 19:10","","Treadmill",,"",0,"normal",,,1.2,600,';
    const r = read(hevy([...MONDAY, cardio]));
    expect([r.found, r.skippedRows]).toEqual([1, 1]);
    expect(r.sessions[0]?.exercises.map((e) => e.name)).not.toContain('Treadmill');
  });

  /** The three known mismatches of docs/HANDOFF.md: the name says a barbell, and the lift with another tool was taken. */
  it.each([
    ['Goblet Squat (Dumbbell)', 'dumbbell'],
    ['Decline Bench Press (Barbell)', 'barbell'],
    ['Preacher Curl (Barbell)', 'barbell'],
  ])('[IMP-002] %s is joined to the lift with that equipment', (name, equipment) => {
    const [set = ''] = MONDAY.slice(1);
    const [lift] = read(hevy([set.replace('Bench Press (Barbell)', name)])).sessions[0]?.exercises ?? [];
    const found = libraryExercise(lift?.exerciseId ?? '');
    expect(found?.equipment).toBe(equipment);
    expect(found?.name).toMatch(new RegExp(name.split(' ')[0] ?? ''));
  });

  it('[IMP-002] a lift that Telic does not know comes in under the name in the file', () => {
    const [set = ''] = MONDAY.slice(1);
    const r = read(hevy([set.replace('Bench Press (Barbell)', 'Wombat Curl')]));
    expect(r.customExercises.map((e) => e.name)).toEqual(['Wombat Curl']);
    expect(r.sessions[0]?.exercises.map((e) => [e.name, e.sets.length])).toEqual([['Wombat Curl', 1]]);
  });

  it('[IMP-002] a weight in pounds is stored in kilograms', () => {
    expect(weights(read(hevy(DECEMBER)), 'bench-press')[0]?.[0]).toBeCloseTo(86.183, 2);
  });
});
