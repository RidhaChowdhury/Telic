import { matchLibrary } from '@/data/exercises/match';
import { readCsv } from '@/data/import/readTable';
import { readWorkoutLog, type ImportResult } from '@/domain/lifting/importLog';
import type { WeightUnit } from '@/domain/log';

/**
 * Made-up exports, in the shape each app writes, and the one call that reads them: readWorkoutLog(table, options).
 *
 * New in its options:
 *   unit      the unit for weights the file names none for. First the person's own. Switching it is reading again
 *   columns   which column holds what, counted from 0, for a file whose columns were matched by hand
 * New in its answer, beside sessions, routines, customExercises, alreadyImported and skippedRows:
 *   found        every workout in the file, also those that are in Telic already
 *   months       how many of them each month has, oldest first
 *   unit         the unit its weights were read in
 *   unitInFile   whether the file itself names that unit. If not, the screen says whose unit it is and offers the other
 */
type Options = Parameters<typeof readWorkoutLog>[1];
export type Existing = Options['existing'];
export const NOTHING: Existing = { sessions: [], routines: [], customExercises: [] };

export interface How {
  readonly unit?: WeightUnit;
  readonly existing?: Existing;
  readonly columns?: Options['columns'];
}

/** Whatever it says about this text: a result, or a word for why it is none. */
export const tryToRead = (csv: string, { unit = 'lb', existing = NOTHING, columns }: How = {}) =>
  readWorkoutLog(readCsv(csv), { match: matchLibrary, existing, unit, ...(columns ? { columns } : {}) });

export function read(csv: string, how: How = {}): ImportResult {
  const said = tryToRead(csv, how);
  if (typeof said === 'string') throw new Error(`The file was not read: ${said}`);
  return said;
}

/** The log after Add was tapped. */
export const added = (r: ImportResult): Existing => ({
  sessions: r.sessions,
  routines: r.routines,
  customExercises: r.customExercises,
});

/** Months that have a workout. Whether an empty month in between is listed as 0 or left out is not judged here. */
export const busyMonths = (r: ImportResult) => r.months.filter((m) => m.workouts > 0).map((m) => [m.month, m.workouts]);

/** The weights of one lift in kg, workout by workout. */
export const weights = (r: ImportResult, exerciseId: string) =>
  r.sessions.map((s) => s.exercises.find((e) => e.exerciseId === exerciseId)?.sets.map((x) => x.weightKg));

// ---------- Hevy ----------
const HEVY = (unit: 'lbs' | 'kg') =>
  `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_${unit}","reps","distance_${unit === 'kg' ? 'km' : 'miles'}","duration_seconds","rpe"`;

export const hevy = (rows: readonly string[], unit: 'lbs' | 'kg' = 'lbs') => [HEVY(unit), ...rows, ''].join('\n');

export const MONDAY = [
  '"Upper","2 Nov 2026, 18:00","2 Nov 2026, 19:10","","Bench Press (Barbell)",,"",0,"warmup",135,5,,,',
  '"Upper","2 Nov 2026, 18:00","2 Nov 2026, 19:10","","Bench Press (Barbell)",,"",1,"normal",185,8,,,8',
  '"Upper","2 Nov 2026, 18:00","2 Nov 2026, 19:10","","Bench Press (Barbell)",,"",2,"normal",185,7,,,9',
  '"Upper","2 Nov 2026, 18:00","2 Nov 2026, 19:10","","Lat Pulldown (Cable)",,"",0,"normal",120,12,,,',
];
/** It began before midnight on November 30 and ended on December 1. */
export const LATE = [
  '"Lower","30 Nov 2026, 23:30","1 Dec 2026, 00:40","","Squat (Barbell)",,"",0,"normal",225,5,,,',
  '"Lower","30 Nov 2026, 23:30","1 Dec 2026, 00:40","","Squat (Barbell)",,"",1,"normal",225,5,,,',
];
export const DECEMBER = ['"Upper","14 Dec 2026, 07:15","14 Dec 2026, 08:05","","Bench Press (Barbell)",,"",0,"normal",190,8,,,'];

// ---------- Strong: it names no unit ----------
export const STRONG_HEAD =
  'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE';
export const strong = (rows: readonly string[]) => [STRONG_HEAD, ...rows, ''].join('\n');
export const STRONG = strong([
  '2026-11-02 18:00:00,"Upper",1h 10m,"Bench Press (Barbell)",1,100,5,0,0,"","",',
  '2026-11-02 18:00:00,"Upper",1h 10m,"Bench Press (Barbell)",2,102.5,5,0,0,"","",',
  '2026-11-09 18:00:00,"Upper",1h 2m,"Bench Press (Barbell)",1,105,5,0,0,"","",',
]);

// ---------- MacroFactor ----------
export const MACROFACTOR = `"Date","Workout Duration","Workout","Exercise","Exercise Base Weight (lb)","Set Type","Weight (lb)","Reps","RIR","Duration","Distance short (yd)","Distance long (mi)"
"2026-11-02","3600","Upper A","Barbell Bench Press",,"Standard Set","215","8","2",,,
"2026-11-09","4200","Upper A","Barbell Bench Press",,"Standard Set","225","8","1",,,
"2026-11-09","4200","Upper A","Cable Y Raise Deluxe",,"Standard Set","20","12","1",,,
`;
