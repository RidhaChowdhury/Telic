import type { ExportRecords } from '@/data/export';
import { bodyReader, idParts, isSingle, partsOf, type LogState } from '@/data/logModel';

/**
 * Everything the person logged and set up, by kind, as it is stored. Only records: no token, account or answer is part of
 * the log's lists, and where a place is lives in a table of its own that is never read here.
 */
export function exportRecords(s: LogState): ExportRecords {
  const sessions = s.sessions.map(partsOf);
  const records: Record<string, object[]> = {
    profile: [s.profile],
    prefs: [s.prefs],
    lifting: [s.lifting],
    food: [...s.food],
    water: [...s.water],
    session: sessions.map((x) => x.head),
    set: sessions.flatMap((x) => [...x.sets.values()]),
    check: [...s.checks],
    routine: [...s.routines],
    program: [...s.programs],
    exercise: [...s.customExercises],
  };
  // What no list holds: settings, kinds a newer app wrote, and sets that wait for their workout.
  const read = bodyReader(s);
  for (const syncId of Object.keys(s.loose)) {
    const [kind, id] = idParts(syncId);
    const body = read(syncId) as object;
    (records[kind] ??= []).push(isSingle(kind) || kind === id || 'id' in body ? body : { id, ...body });
  }
  return Object.fromEntries(Object.entries(records).filter(([, rows]) => rows.length > 0));
}
