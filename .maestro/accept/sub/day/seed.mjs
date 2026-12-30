#!/usr/bin/env node
/**
 * A day of somebody made up, for the today-* flows. Prints the SQL that puts it into the closed app's log.
 *   node seed.mjs <state>
 *
 * It is the lifter of ../lifter/seed.mjs, who also climbs, so that Today has a row called Lift. The plan is Upper, Lower, rest,
 * rest, and Upper is today: 3 lifts, 10 sets, 52 minutes. The card is set to Training in Settings, because a walk runs at any
 * hour and the clock would show another card in the morning. The states:
 *   due      as above. Upper was done 28, 21, 14 and 7 days ago
 *   new      as above, and nothing was ever done
 *   gap      the plan is Upper, rest, Lower, rest: the next training day is not tomorrow
 *   week     Upper is on this weekday and Lower two days later, on set weekdays
 *   sick     due, and sick since yesterday until the person says otherwise
 *   eaten    due, only lifts. 1,340 kcal, 113 g protein and 64 oz of water today, of 2,800 kcal, 140 g protein, 371 g carbs and
 *            84 g fat. Yesterday went 700 kcal over. Harbor oats, 310 kcal and 12 g protein, are usual at this hour
 *   logged   a yogurt, a finished Upper and 16 oz of water today, in that order of time and written in another one
 *   learned  for 8 weeks the plan was opened first, each day at this hour. The card is left to Today
 *   at-gym   for 8 weeks the plan was opened first at a gym, 6 hours away from this one. The card is left to Today
 *
 * Telic's day runs to 03:59 in some rules and to midnight in others. Between midnight and 4 AM both days fit the state.
 */
import { pathToFileURL } from 'node:url';

import { person, sql } from '../lifter/seed.mjs';

export const STATES = ['due', 'new', 'gap', 'week', 'sick', 'eaten', 'logged', 'learned', 'at-gym'];
/** In the middle of an ocean, so it is nobody's gym. */
export const GYM_AT = [10.5, -35.5];

const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysFrom = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
const clock = (d, hour, minute) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute);

const FOODS = {
  'Greek yogurt': [255, 34, 14, 7],
  'Copper beans': [640, 41, 82, 15],
  'Meadow fish': [445, 38, 21, 23],
  'Harbor oats': [310, 12, 54, 6],
  'Willow feast': [3500, 150, 420, 110],
};
function food(name, day, when) {
  const [kcal, proteinG, carbsG, fatG] = FOODS[name];
  const id = `walk-food-${name.toLowerCase().replace(' ', '-')}-${key(day)}`;
  const item = {
    key: `own:walk-${name.toLowerCase().replace(' ', '-')}`,
    name,
    brand: null,
    servingLabel: '1 bowl',
    perServing: { kcal, proteinG, carbsG, fatG },
    barcode: null,
  };
  const at = when.toISOString();
  return {
    kind: 'food',
    id,
    day: key(day),
    at,
    body: { id, day: key(day), at, meal: 'snack', item, quantity: 1, source: 'own' },
  };
}
function water(oz, day, when, n = 1) {
  const id = `walk-water-${key(day)}-${n}`;
  const at = when.toISOString();
  return { kind: 'water', id, day: key(day), at, body: { id, day: key(day), at, ml: Math.round(oz * 29.5735), vessel: null } };
}

/** The made-up lifter, and what else is in the log on this day: records, opens and pins. */
export function day(state, now = new Date()) {
  if (!STATES.includes(state)) throw new Error(`No such state: ${state}. Say one of ${STATES.join(', ')}.`);
  const today = now.getHours() < 4 ? [daysFrom(now, -1), daysFrom(now, 0)] : [daysFrom(now, 0)];
  const p = person('training', now);
  const [program] = p.programs;
  const [upper, lower] = p.routines;
  if (state === 'new') {
    p.sessions = [];
    p.programs = [{ ...program, lastDay: null }];
  }
  if (state === 'gap') p.programs = [{ ...program, days: [upper.id, null, lower.id, null] }];
  if (state === 'sick')
    p.situations = [{ id: 'walk-sick', kind: 'sick', from: key(daysFrom(now, -1)), until: null, detail: [], minutes: null }];
  if (state !== 'eaten') p.sports = { sports: [...p.sports.sports, { id: 'climb', name: 'Climbing', aim: null, fixedDays: [] }] };

  const letDecide = state === 'learned' || state === 'at-gym';
  const records = [
    { kind: 'setting', id: 'today.checkin', body: { value: WEEK[daysFrom(now, 3).getDay()] } },
    ...(letDecide ? [] : [{ kind: 'setting', id: 'today.first', body: { value: 'training' } }]),
  ];

  if (state === 'week') {
    const on = (routine) => [
      {
        sportId: 'lift',
        title: routine.name,
        style: null,
        minutes: 52,
        distanceKm: null,
        grade: null,
        routineId: routine.id,
        fixed: false,
      },
    ];
    const lowerDay = daysFrom(now, 2);
    const days = Array.from({ length: 7 }, () => []);
    const at = (d) => (d.getDay() + 6) % 7;
    for (const d of today) days[at(d)] = on(upper);
    days[at(lowerDay)] = on(lower);
    records.push({ kind: 'week', id: 'week', body: { mode: 'weekdays', days } });
    p.programs = [{ ...program, kind: 'list', days: [upper.id, lower.id] }];
    p.planned.push({
      ...p.planned[0],
      id: `walk-planned-${key(lowerDay)}`,
      day: key(lowerDay),
      routineId: lower.id,
      title: lower.name,
    });
  }

  if (state === 'eaten') {
    for (const d of today) {
      const when = (minutesAgo) => new Date(Math.max(now.getTime() - minutesAgo * 60_000, clock(now, 0, 0).getTime()));
      records.push(food('Greek yogurt', d, when(9)), food('Copper beans', d, when(6)), food('Meadow fish', d, when(3)));
      records.push(water(30, d, when(8), 1), water(34, d, when(2), 2));
    }
    const first = today[0];
    records.push(food('Willow feast', daysFrom(first, -1), daysFrom(first, -1)));
    for (const ago of [2, 3, 4, 5]) {
      const d = daysFrom(first, -ago);
      records.push(food('Harbor oats', d, clock(d, now.getHours(), now.getMinutes())));
    }
    const target = { from: key(daysFrom(first, -10)), kcal: 2800, proteinG: 140, carbsG: 371, fatG: 84, adjustKcal: 0 };
    records.push({
      kind: 'target',
      id: target.from,
      day: target.from,
      body: { ...target, basis: { sex: 'male', restingKcal: 1780 } },
    });
  }

  if (state === 'logged') {
    // Early enough to be in the past: at 4 AM, and until 4:20 AM on both days, at 8 PM and just after midnight.
    const early = now.getHours() < 4 || (now.getHours() === 4 && now.getMinutes() < 20);
    const sets = early
      ? [
          [daysFrom(now, -1), 20],
          [daysFrom(now, 0), 0],
        ]
      : [[daysFrom(now, 0), 4]];
    const [done] = p.sessions.slice(-1);
    for (const [d, hour] of sets) {
      records.push(water(16, d, clock(d, hour, 16)), food('Greek yogurt', d, clock(d, hour, 5)));
      const [startedAt, endedAt] = [8, 13].map((minute) => clock(d, hour, minute).toISOString());
      p.sessions.push({ ...done, id: `walk-today-${key(d)}`, day: key(d), startedAt, endedAt });
    }
    p.planned = p.planned.map((x) => ({ ...x, status: 'done' }));
    p.programs = [{ ...program, position: 1, lastDay: key(today.at(-1)) }];
  }

  const opens = [];
  if (letDecide)
    for (let ago = 55; ago >= 1; ago -= 1) {
      const at = new Date(daysFrom(now, -ago).setHours(now.getHours(), now.getMinutes(), 0, 0));
      if (state === 'at-gym') at.setHours((at.getHours() + 6) % 24);
      opens.push({
        at: at.toISOString(),
        minute: at.getHours() * 60 + at.getMinutes(),
        placeId: state === 'at-gym' ? 'walk-gym' : null,
      });
    }
  if (state === 'at-gym') {
    const facts = { len: null, lap: null, grade: null };
    const gym = {
      id: 'walk-gym',
      name: 'Granite Hall',
      kind: 'gym',
      listedId: null,
      unit: 'lb',
      usual: true,
      visitingUntil: null,
      facts,
    };
    const inside = { bars: { barbell: 45, trap: 0, ez: 0 }, plates: [], dumbbells: null, pieces: [], spotPlates: [] };
    records.push({ kind: 'gym', id: gym.id, body: { ...gym, ...inside } });
  }
  return { person: p, records, opens, pinned: state === 'at-gym' };
}

const text = (x) =>
  x === undefined || x === null ? 'NULL' : `'${(typeof x === 'string' ? x : JSON.stringify(x)).replace(/'/g, "''")}'`;
export function lines(state, now = new Date()) {
  const { person: p, records, opens, pinned } = day(state, now);
  const at = text(now.toISOString());
  return [
    sql(p, 'records', now),
    'BEGIN IMMEDIATE;',
    `DELETE FROM records WHERE kind IN ('food', 'own_food', 'water', 'target', 'gym') OR (kind = 'setting' AND id LIKE 'today.%');`,
    ...['opens', 'pins', 'place_cards', 'place_choices'].map((table) => `DELETE FROM ${table};`),
    ...records.map(
      (r) =>
        `INSERT OR REPLACE INTO records (kind, id, day, at, body, edited_at) VALUES (${[r.kind, r.id, r.day, r.at, r.body].map(text).join(', ')}, ${at});`,
    ),
    // The plan was open first, on a training day, and long enough to count.
    ...opens.map(
      (o) =>
        `INSERT INTO opens (at, minute, screen, first, day_kind, place_id) VALUES (${text(o.at)}, ${o.minute}, 'plan', 1, 'training', ${text(o.placeId)});`,
    ),
    ...(pinned
      ? [
          `INSERT INTO pins (place_id, lat, lon, radius_m, named, used_at) VALUES ('walk-gym', ${GYM_AT.join(', ')}, 150, 1, ${at});`,
        ]
      : []),
    'COMMIT;',
    '',
  ].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.stdout.write(lines(process.argv[2]));
