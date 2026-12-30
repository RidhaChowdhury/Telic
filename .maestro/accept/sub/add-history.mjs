/**
 * What somebody made up has logged before a flow of the + sheet starts.
 *   node add-history.mjs <simulator> first-day   nothing was ever logged
 *   node add-history.mjs <simulator> usual       five foods, none of them today:
 *     Harbor oats    310 kcal   on 4 days near this hour. The only one that is usual now
 *     Willow soup    180 kcal   on 2 days near this hour, one short of usual
 *     Cedar toast    190 kcal   once
 *     Meadow fish    320 kcal   on 4 days, but 6 hours away from now
 *     Copper beans   260 kcal   20 days ago, so not among the recent foods
 * It is written into the closed app's log, as scripts/ci/say-yes.sh does, because no screen can log food on an earlier day
 * this fast. The shape is FoodEntry in src/contracts, the table is `records` in docs/contracts/db/phone.
 * It also puts the text back to its usual size, in case add-large.yml failed before it could.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const [phone, history] = process.argv.slice(2);
const run = (name, args, input) =>
  execFileSync(name, args, { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'inherit'] }).trim();
const stop = (why) => {
  console.error(`::error::${why}`);
  process.exit(1);
};
if (!['first-day', 'usual'].includes(history)) stop(`Say first-day or usual, not '${history}'.`);

let db = process.env.TELIC_DB; // to try this script without a simulator
if (!db) {
  run('xcrun', ['simctl', 'ui', phone, 'content_size', 'large']);
  try {
    run('xcrun', ['simctl', 'terminate', phone, 'com.telic.ios']);
  } catch {
    console.log('Telic was closed already.');
  }
  const data = run('xcrun', ['simctl', 'get_app_container', phone, 'com.telic.ios', 'data']);
  if (!/\/Containers\/Data\/Application\/./.test(data)) stop(`Not an app folder: ${data}`);
  db = join(data, 'Documents/SQLite/telic.db');
}
if (!existsSync(db)) stop(`Telic has no log yet: ${db}`);

const quote = (text) => `'${text.replace(/'/g, "''")}'`;
const now = Date.now();
let count = 0;
const eaten = (name, kcal, ago) => {
  count += 1;
  const when = new Date(now - ago);
  const day = [when.getFullYear(), when.getMonth() + 1, when.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const id = `made-up-food-${count}`;
  const perServing = { kcal, proteinG: 12, carbsG: 30, fatG: 6 };
  const key = `own:made-up-${name.toLowerCase().replace(' ', '-')}`;
  const item = { key, name, brand: null, servingLabel: '1 bowl', perServing, barcode: null };
  const body = { id, day, at: when.toISOString(), meal: 'snack', item, quantity: 1, source: 'own' };
  const values = ['food', id, day, body.at, JSON.stringify(body), body.at].map(quote).join(', ');
  return `INSERT INTO records (kind, id, day, at, body, edited_at) VALUES (${values});`;
};
const usual = () => [
  ...[1, 2, 3, 4].map((days) => eaten('Harbor oats', 310, days * DAY)),
  ...[2, 5].map((days) => eaten('Willow soup', 180, days * DAY)),
  eaten('Cedar toast', 190, 3 * DAY),
  ...[2, 3, 4, 5].map((days) => eaten('Meadow fish', 320, days * DAY + 6 * HOUR)),
  eaten('Copper beans', 260, 20 * DAY),
];

const gone = ['food', 'own_food', 'water', 'measure', ...(history === 'first-day' ? ['session', 'set', 'check'] : [])];
run(
  'sqlite3',
  ['-bail', '-cmd', '.timeout 10000', db],
  [
    'BEGIN IMMEDIATE;',
    `DELETE FROM records WHERE kind IN (${gone.map(quote).join(', ')});`,
    ...(history === 'usual' ? usual() : []),
    'COMMIT;',
  ].join('\n'),
);
console.log(`Telic now has this history: ${history}, ${count} foods.`);
