import { strToU8, zipSync } from 'fflate';

import { matchLibrary } from '@/data/exercises/match';
import { readTable } from '@/data/import/readTable';
import { readWorkoutLog } from '@/domain/lifting/importLog';

import { busyMonths, NOTHING } from './files';

/** Strava sends a ZIP. Its activities.csv has one row for each run or ride, with no sets. Made up, as everything here. */
const ACTIVITIES = `Activity ID,Activity Date,Activity Name,Activity Type,Activity Description,Elapsed Time,Distance
101,"Nov 2, 2026, 6:04:11 PM",Easy run,Run,,1800,5.01
102,"Nov 30, 2026, 7:30:00 AM","River loop, windy",Ride,,5400,38.2
103,"Dec 14, 2026, 6:10:00 PM",Intervals,Run,,2700,8.4
`;
const zip = zipSync({
  'profile.csv': strToU8('Athlete ID,First Name\n1,Ada\n'),
  'activities/101.gpx': strToU8('<gpx></gpx>'),
  'activities.csv': strToU8(ACTIVITIES),
});
function read(existing = NOTHING) {
  const said = readWorkoutLog(readTable(zip), { match: matchLibrary, existing, unit: 'lb' });
  if (typeof said === 'string') throw new Error(`The file was not read: ${said}`);
  return said;
}

it('[IMP-002] the ZIP of Strava: it counts the activities, by month', () => {
  const r = read();
  expect(r.found).toBe(3);
  expect(busyMonths(r)).toEqual([
    ['2026-11', 2],
    ['2026-12', 1],
  ]);
});

it('[IMP-002] the ZIP of Strava: each keeps its name, its day and how long it took', () => {
  expect(read().sessions.map((s) => [s.day, s.title, (Date.parse(s.endedAt ?? '') - Date.parse(s.startedAt)) / 60_000])).toEqual([
    ['2026-11-02', 'Easy run', 30],
    ['2026-11-30', 'River loop, windy', 90],
    ['2026-12-14', 'Intervals', 45],
  ]);
});

it('[IMP-004] the ZIP of Strava adds nothing the second time', () => {
  const { sessions, routines, customExercises } = read();
  expect(read({ sessions, routines, customExercises })).toMatchObject({ sessions: [], alreadyImported: 3 });
});
