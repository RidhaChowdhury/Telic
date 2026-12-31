#!/usr/bin/env node
/**
 * Reads the records of the log as JSON on the standard input, and says what is not as the flow left it. Exit 1 on anything.
 *   node saved.mjs without-sets   food and the bedtime were set, the sets were unticked
 *   node saved.mjs nothing        as `three` and `second` were seeded: no change was made
 *   node saved.mjs safe           of `unsafe`: the target is back over the least he may eat, and nothing else was changed
 */
import { readFileSync } from 'node:fs';

import { BENCH, daysFrom, key, today, UPPER } from './seed.mjs';

const EXPECTED = {
  'without-sets': { kcal: '2300', from: 'today', bedtime: '22:30', chest: 8, applied: 2, declined: 1 },
  nothing: { kcal: '2400', from: 'before', bedtime: 'none', chest: 8, applied: 0, declined: 0 },
  safe: { kcal: '1938 or more', from: 'today', bedtime: 'none', chest: 8, applied: 1, declined: 0 },
};
const expected = EXPECTED[process.argv[2]];
if (!expected) throw new Error(`Say one of ${Object.keys(EXPECTED).join(', ')}.`);

const records = JSON.parse(readFileSync(0, 'utf8'));
const of = (kind) => records.filter((r) => r.kind === kind);
const one = (kind, id) => of(kind).find((r) => r.id === id)?.body;
const now = today();

const target = of('target')[0]?.body ?? {};
const bed = one('setting', 'sleep.bed.on')?.value === true ? one('setting', 'sleep.bed.at')?.value : null;
/** Sets on the bench in the next 7 days. A planned session may have its own number, else that of the saved workout counts. */
const chest = of('planned')
  .filter((r) => r.body.day >= key(now) && r.body.day < key(daysFrom(now, 7)) && r.body.routineId === UPPER.id)
  .map(({ body }) => body.sets?.[BENCH] ?? one('routine', UPPER.id).exercises.find((e) => e.key === BENCH).sets)
  .reduce((a, b) => a + b, 0);
/** The one of a week ago was there before. */
const changes = of('change').filter((r) => r.body.by === 'check-in' && r.id !== 'walk-first-check-in-food');
const count = (status) => changes.filter((r) => r.body.status === status).length;

const enough = expected.kcal === '1938 or more' && target.kcal >= 1938;
const got = {
  kcal: enough ? expected.kcal : String(target.kcal),
  from: target.from === key(now) ? 'today' : 'before',
  bedtime: bed ? `${Math.floor(bed / 60)}:${String(bed % 60).padStart(2, '0')}` : 'none',
  chest,
  applied: count('applied'),
  declined: count('declined'),
};
const wrong = Object.keys(expected).filter((k) => got[k] !== expected[k]);
if (wrong.length) {
  console.log(wrong.map((k) => `${k}: expected ${expected[k]}, and it is ${got[k]}`).join('. '));
  process.exit(1);
}
