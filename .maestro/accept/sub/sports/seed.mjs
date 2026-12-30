#!/usr/bin/env node
/**
 * Somebody made up who trains in many ways and does not lift, for the walk. Prints the SQL that puts them into the closed
 * app's log, in the shapes of src/contracts.
 *   node seed.mjs one    Slackline is today, 45 minutes. Tomorrow: Slackline once more, and Yoga. Nothing was ever done
 *   node seed.mjs four   Lead climb, Swim intervals, Boxing and Pickleball are today
 *   node seed.mjs open   as "one", and today's Slackline is running. It began on a whole minute, 20 minutes ago
 *   node seed.mjs none   no plan and nothing done
 *   node seed.mjs gone   takes it all away again, with the settings below
 *
 * Slackline is a sport typed by hand. Today is told to put training first, and the weekly check-in is days away, so that
 * the session is on Today at any hour. Finished sessions are not written to Apple Health: its sheet would come up in between.
 *
 * Telic's day runs to 03:59 in some rules and to midnight in others. Between midnight and 4 AM both days have the plan of today.
 */
import { pathToFileURL } from 'node:url';

export const STATES = ['one', 'four', 'open', 'none', 'gone'];
const SPORTS = [
  ['custom:slackline', 'Slackline'],
  ['climb', 'Climbing'],
  ['swim', 'Swimming'],
  ['boxing', 'Boxing'],
  ['pickleball', 'Pickleball'],
  ['yoga', 'Yoga'],
  ['mobility', 'Mobility'],
];
const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysFrom = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);

const planned = (id, day, order, sportId, title, style, minutes) => ({
  id,
  day: key(day),
  order,
  sportId,
  routineId: null,
  title,
  style,
  minutes,
  effort: 'moderate',
  fixed: false,
  status: 'planned',
  offer: null,
});

/** Every record as { kind, id, day, at, body }. */
export function rows(state, now = new Date()) {
  if (!STATES.includes(state)) throw new Error(`No such state: ${state}. Say one of ${STATES.join(', ')}.`);
  if (state === 'gone') return [];
  const today = now.getHours() < 4 ? [daysFrom(now, 0), daysFrom(now, -1)] : [daysFrom(now, 0)];
  const tomorrow = daysFrom(now, 1);
  const plan = [];
  if (state === 'one' || state === 'open') {
    today.forEach((d, i) => plan.push(planned(`walk-slackline${i || ''}`, d, 0, 'custom:slackline', 'Slackline', null, 45)));
    plan.push(planned('walk-slackline-next', tomorrow, 0, 'custom:slackline', 'Slackline', null, 45));
    plan.push(planned('walk-yoga-next', tomorrow, 1, 'yoga', 'Yoga', null, 45));
  }
  if (state === 'four') {
    plan.push(planned('walk-lead', today[0], 0, 'climb', 'Lead climb', 'lead', 90));
    plan.push(planned('walk-swim', today[0], 1, 'swim', 'Swim intervals', 'intervals', 45));
    plan.push(planned('walk-boxing', today[0], 2, 'boxing', 'Boxing', 'class', 60));
    plan.push(planned('walk-pickleball', today[0], 3, 'pickleball', 'Pickleball', 'match', 75));
  }
  const out = [
    { kind: 'sports', id: 'sports', body: { sports: SPORTS.map(([id, name]) => ({ id, name, aim: null, fixedDays: [] })) } },
    { kind: 'setting', id: 'today.first', body: { value: 'training' } },
    { kind: 'setting', id: 'today.checkin', body: { value: WEEK[daysFrom(now, 3).getDay()] } },
    { kind: 'setting', id: 'session.health', body: { value: false } },
    ...plan.map((p) => ({ kind: 'planned', id: p.id, day: p.day, body: p })),
  ];
  if (state === 'open') {
    const start = new Date(Math.floor(now.getTime() / 60_000) * 60_000 - 20 * 60_000);
    const body = {
      id: 'walk-running',
      kind: 'sport',
      title: 'Slackline',
      day: key(start),
      startedAt: start.toISOString(),
      endedAt: null,
      exercises: [],
      run: null,
      mobility: null,
      notes: '',
      sportId: 'custom:slackline',
      sport: { minutes: null, style: null },
      effort: null,
      plannedId: 'walk-slackline',
    };
    out.push({ kind: 'session', id: body.id, day: body.day, at: body.startedAt, body });
  }
  return out;
}

const text = (x) => (x === undefined ? 'NULL' : `'${(typeof x === 'string' ? x : JSON.stringify(x)).replace(/'/g, "''")}'`);
export const sql = (state, now = new Date()) =>
  [
    'BEGIN IMMEDIATE;',
    `DELETE FROM records WHERE kind IN ('session', 'set', 'program', 'week', 'planned', 'day_choice', 'situation', 'sports', 'health_workout') OR (kind = 'setting' AND id IN ('today.first', 'today.checkin', 'session.health'));`,
    ...rows(state, now).map(
      (r) =>
        `INSERT INTO records (kind, id, day, at, body, edited_at) VALUES (${[r.kind, r.id, r.day, r.at, r.body].map(text).join(', ')}, ${text(now.toISOString())});`,
    ),
    'COMMIT;',
    '',
  ].join('\n');

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.stdout.write(sql(process.argv[2]));
