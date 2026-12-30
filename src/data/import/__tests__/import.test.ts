import { strToU8, zipSync } from 'fflate';

import { libraryExercise } from '@/data/exercises/library';
import { buildExercises, DEFAULT_LIFTING, exerciseHistory } from '@/domain/lifting';
import { readDay, readWorkoutLog, type ImportResult } from '@/domain/lifting/importLog';
import { fromKg } from '@/domain/log';

import { readCsv, readTable } from '../readTable';

// Made up, in the shape of MacroFactor's workout log export. Never the owner's real file: the repo is public.
const CSV = `"Date","Workout Duration","Workout","Exercise","Exercise Base Weight (lb)","Set Type","Weight (lb)","Reps","RIR","Duration","Distance short (yd)","Distance long (mi)"
"2026-11-02","3600","Upper A","Barbell Bench Press",,"Warm-Up Set","135","5",,,,
"2026-11-02","3600","Upper A","Barbell Bench Press",,"Standard Set","215","8","2",,,
"2026-11-02","3600","Upper A","Barbell Bench Press",,"Failure Set","215","8","0",,,
"2026-11-02","3600","Upper A","Pin-Loaded Machine ""Low"" Row",,"Standard Set","120","12","6",,,
"2026-11-02","3600","Upper A","Treadmill",,"Standard Set",,,,"600",,"1.2"
"2026-11-09","4200","Upper A","Barbell Bench Press",,"Standard Set","225","8","1",,,
"2026-11-09","4200","Upper A","Machine Assisted Pull-Up",,"Standard Set","-20","10","1",,,
`;

const match = (name: string) => (/^barbell bench press$/i.test(name) ? libraryExercise('bench-press') : null);
const none = { sessions: [], routines: [], customExercises: [] };
const read = (csv: string, existing: Parameters<typeof readWorkoutLog>[1]['existing'] = none) =>
  readWorkoutLog(readCsv(csv), { match, existing }) as ImportResult;

describe('MacroFactor import', () => {
  const r = read(CSV);

  it('turns rows into finished workouts, with warm-ups and effort', () => {
    expect(r.sessions.map((s) => [s.day, s.title, s.exercises.length])).toEqual([
      ['2026-11-02', 'Upper A', 2],
      ['2026-11-09', 'Upper A', 2],
    ]);
    const bench = r.sessions[0]!.exercises[0]!;
    expect(bench.exerciseId).toBe('bench-press');
    expect(bench.sets.map((s) => [Math.round(fromKg(s.weightKg!, 'lb')), s.reps, s.kind, s.rir])).toEqual([
      [135, 5, 'warmup', null],
      [215, 8, 'work', 2],
      [215, 8, 'work', 0],
    ]);
    const s = r.sessions[0]!;
    expect(Date.parse(s.endedAt!) - Date.parse(s.startedAt)).toBe(3_600_000);
    expect(r.skippedRows).toBe(1);
  });

  it('keeps lifts the library lacks as custom ones, and logs assistance by reps', () => {
    expect(r.customExercises.map((e) => [e.name, e.equipment])).toEqual([
      ['Pin-Loaded Machine "Low" Row', 'machine'],
      ['Machine Assisted Pull-Up', 'machine'],
    ]);
    expect(r.sessions[0]!.exercises[1]!.sets[0]!.rir).toBe(4);
    expect(r.sessions[1]!.exercises[1]!.sets[0]).toMatchObject({ weightKg: null, reps: 10 });
  });

  it('makes one routine per workout name, from the last time', () => {
    expect(r.routines.map((x) => [x.name, x.exercises.map((e) => [e.name, e.sets])])).toEqual([
      [
        'Upper A',
        [
          [libraryExercise('bench-press')!.name, 1],
          ['Machine Assisted Pull-Up', 1],
        ],
      ],
    ]);
  });

  it('adds nothing the second time, and only new workouts from a longer export', () => {
    const existing = { sessions: r.sessions, routines: r.routines, customExercises: r.customExercises };
    expect(read(CSV, existing)).toMatchObject({ sessions: [], routines: [], customExercises: [], alreadyImported: 2 });
    const longer = read(`${CSV}"2026-11-16","3000","Upper A","Barbell Bench Press",,"Standard Set","230","6","2",,,\n`, existing);
    expect(longer.sessions.map((s) => s.day)).toEqual(['2026-11-16']);
    expect(new Set([...r.sessions, ...longer.sessions].map((s) => s.id)).size).toBe(3);
  });

  it('leaves an imported routine alone after it was renamed and edited', () => {
    const renamed = { ...r.routines[0]!, name: 'My day' };
    const later = read(CSV, { sessions: [], routines: [renamed], customExercises: [] });
    expect(later.routines.map((x) => x.id)).not.toContain(renamed.id);
  });

  it('feeds history, records and today’s target like a native workout', () => {
    const rows = exerciseHistory(r.sessions, { exerciseId: 'bench-press', name: 'x' });
    expect(rows.map((x) => x.prs)).toEqual([['e1rm', 'heaviest'], []]);
    const [b] = buildExercises({
      plans: [{ ...r.routines[0]!.exercises[0]!, warmups: 0 }],
      sessions: r.sessions,
      unit: 'lb',
      settings: DEFAULT_LIFTING,
    });
    expect(b!.reason).toBe('add-weight');
  });

  it('reads the same table from an Excel file', () => {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const cells = readCsv(CSV);
    const strings: string[] = [];
    const sheet = cells
      .map((row, y) => {
        const cs = row.map((v, x) => {
          const ref = `${String.fromCharCode(65 + x)}${y + 1}`;
          if (v === '') return '';
          if (/^-?\d+(\.\d+)?$/.test(v)) return `<c r="${ref}"><v>${v}</v></c>`;
          strings.push(v);
          return `<c r="${ref}" t="s"><v>${strings.length - 1}</v></c>`;
        });
        return `<row r="${y + 1}">${cs.join('')}</row>`;
      })
      .join('');
    const file = zipSync({
      'xl/sharedStrings.xml': strToU8(
        `<sst>${strings.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`,
      ),
      'xl/worksheets/sheet1.xml': strToU8(
        '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>About</t></is></c></row></sheetData></worksheet>',
      ),
      'xl/worksheets/sheet2.xml': strToU8(`<worksheet><sheetData>${sheet}</sheetData></worksheet>`),
    });
    expect(readWorkoutLog(readTable(file), { match, existing: none })).toEqual(r);
  });

  it('says so when the file is something else', () => {
    expect(readWorkoutLog(readCsv('Date,Calories\n2026-01-01,2000\n'), { match, existing: none })).toBe('not-a-workout-log');
    expect(readWorkoutLog([], { match, existing: none })).toBe('empty');
  });

  it('reads the date styles spreadsheets use', () => {
    expect(['2026-1-5', '1/5/2026', '46027', 'soon'].map(readDay)).toEqual(['2026-01-05', '2026-01-05', '2026-01-05', null]);
  });
});
